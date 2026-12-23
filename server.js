const path = require('path');
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const midtransClient = require('midtrans-client');
const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');
const multer = require('multer');

// --- MODEL DATABASE ---
const User = require('./models/users'); 
const Order = require('./models/order'); 
const Event = require('./models/event');
const Config = require('./models/config');

// --- MODEL: RIWAYAT LOGIN ---
const historySchema = new mongoose.Schema({
    userId: String,
    device: String,
    ip: String,
    timestamp: { type: Date, default: Date.now }
});
const LoginHistory = mongoose.models.LoginHistory || mongoose.model('LoginHistory', historySchema);

// --- MODEL BARU: RIWAYAT TOP UP SALDO ---
const topupSchema = new mongoose.Schema({
    userId: String,
    orderId: String,
    amount: Number,
    status: { type: String, default: 'pending' },
    timestamp: { type: Date, default: Date.now }
});
const Topup = mongoose.models.Topup || mongoose.model('Topup', topupSchema);

// --- MODEL BARU: KODE PROMO ---
const promoSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, uppercase: true }, 
    type: { type: String, enum: ['nominal', 'persen'], default: 'nominal' },
    maxDiscount: { type: Number, default: null },
    discount: { type: Number, required: true }, 
    quota: { type: Number, default: 100 }, 
    expiresAt: { type: Date, required: true },
    eventId: { type: String, default: 'ALL' },
    eventName: { type: String, default: 'SEMUA EVENT' },
    tierName: { type: String, default: 'ALL' },
    validFrom: { type: String, default: null },
    validUntil: { type: String, default: null },
    startTime: { type: String, default: null }, 
    endTime: { type: String, default: null }
});
const Promo = mongoose.models.Promo || mongoose.model('Promo', promoSchema);

// --- MODEL BARU: PENAMPUNG KODE OTP ---
const otpSchema = new mongoose.Schema({
    email: { type: String, required: true },
    otp: { type: String, required: true },
    expiresAt: { type: Date, required: true }
});
const Otp = mongoose.models.Otp || mongoose.model('Otp', otpSchema);

// --- MODEL BARU: RIWAYAT TRANSFER TIKET ---
const transferSchema = new mongoose.Schema({
    senderId: String,
    senderEmail: String,
    receiverEmail: String,
    ticketCode: String,
    eventName: String,
    timestamp: { type: Date, default: Date.now }
});
const TransferHistory = mongoose.models.TransferHistory || mongoose.model('TransferHistory', transferSchema);

// --- MODEL BARU: RUNDOWN EVENT ---
const rundownSchema = new mongoose.Schema({
    slug: { type: String, required: true, unique: true, lowercase: true },
    eventName: { type: String, required: true },
    eventDate: { type: String, default: '' },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    creatorId: { type: String, default: 'admin-pusat' },
    schedules: [{
        date: String,
        time: String,
        title: String,
        stage: String,
        description: String,
        image: { type: String, default: '' }
    }],
    updatedAt: { type: Date, default: Date.now }
});
const Rundown = mongoose.models.Rundown || mongoose.model('Rundown', rundownSchema);

// --- MODEL BARU: URL SHORTENER ---
const shortLinkSchema = new mongoose.Schema({
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    targetUrl: { type: String, required: true, trim: true },
    title: { type: String, default: '' },
    creatorId: { type: String, default: 'admin-pusat' },
    clicks: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now }
});
const ShortLink = mongoose.models.ShortLink || mongoose.model('ShortLink', shortLinkSchema);

// --- MODEL: WAITING ROOM / ANTREAN VIRTUAL ---
const queueSchema = new mongoose.Schema({
    eventId: { type: String, required: true, index: true },
    queueToken: { type: String, required: true, unique: true },
    status: { type: String, enum: ['waiting', 'active'], default: 'waiting' },
    joinedAt: { type: Date, default: Date.now },
    activatedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    lastPingAt: { type: Date, default: Date.now }
});
queueSchema.index({ joinedAt: 1 }, { expireAfterSeconds: 86400 }); // Auto-hapus setelah 24 jam
const QueueEntry = mongoose.models.QueueEntry || mongoose.model('QueueEntry', queueSchema);

async function syncEventQueue(event) {
    const now = new Date();
    const eventId = event._id.toString();

    // 1. Keluarkan sesi 'active' yang waktunya habis ATAU sudah tutup tab > 30 detik
    const activeGhostLimit = new Date(now.getTime() - 30000);
    await QueueEntry.deleteMany({
        eventId,
        status: 'active',
        $or: [
            { expiresAt: { $lte: now } },
            { lastPingAt: { $lte: activeGhostLimit } }
        ]
    });

    // 2. Keluarkan pengunjung 'waiting' yang menutup tab lebih dari 45 detik
    const ghostLimit = new Date(now.getTime() - 45000);
    await QueueEntry.deleteMany({ eventId, status: 'waiting', lastPingAt: { $lte: ghostLimit } });

    // 3. Jika belum masuk jam buka tiket (Pre-Queue), tahan dulu semua antrean
    if (event.salesOpenDate && now < new Date(event.salesOpenDate)) return;

    // 4. Promosikan antrean terdepan sesuai slot kosong
    const maxActive = event.waitingRoomMaxActive || 50;
    const sessionMins = event.waitingRoomSessionMinutes || 5;
    const activeCount = await QueueEntry.countDocuments({ eventId, status: 'active' });
    const openSlots = maxActive - activeCount;

    if (openSlots > 0) {
        const nextUsers = await QueueEntry.find({ eventId, status: 'waiting' })
            .sort({ joinedAt: 1 })
            .limit(openSlots);

        const expiry = new Date(now.getTime() + sessionMins * 60 * 1000);
        for (const u of nextUsers) {
            u.status = 'active';
            u.activatedAt = now;
            u.expiresAt = expiry;
            u.lastPingAt = now;
            await u.save();
        }
    }
}

const app = express();
app.set('trust proxy', true);
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ limit: '20mb', extended: true }));

// Setup Supabase & Multer
const supabaseUrl = process.env.SUPABASE_URL || ''; 
const supabaseKey = process.env.SUPABASE_KEY || '';
const supabase = createClient(supabaseUrl, supabaseKey);

const upload = multer({ storage: multer.memoryStorage() });

// ==========================================
// POLISI LALU LINTAS SUBDOMAIN (RCM & RUNDOWN)
// ==========================================
app.use((req, res, next) => {
    const host = req.get('host'); 
    
    if (host && host.includes('rcm.rcellfest.my.id')) {
        if (req.path === '/') {
            return res.sendFile(path.join(process.cwd(), 'public', 'creator-auth.html')); 
        }
        if (req.path === '/dashboard') {
            return res.sendFile(path.join(process.cwd(), 'public', 'creator-dashboard.html'));
        }
    }

    if (host && host.includes('rundown.rcellfest.my.id')) {
        if (!req.path.startsWith('/api') && !req.path.includes('.')) {
            return res.sendFile(path.join(process.cwd(), 'public', 'rundown.html'));
        }
    } 
    next();
});

// ==========================================
// 🛠️ KONEKSI DATABASE (Global Cache Anti-Zombie Vercel)
// ==========================================
let cached = global.mongoose;
if (!cached) { cached = global.mongoose = { conn: null, promise: null }; }

async function connectDB() {
    if (cached.conn && mongoose.connection.readyState === 1) {
        return cached.conn;
    }
    if (mongoose.connection.readyState !== 1) {
        cached.conn = null;
        cached.promise = null;
    }

    if (!cached.promise) {
        const opts = { 
            bufferCommands: false, 
            serverSelectionTimeoutMS: 10000,
            socketTimeoutMS: 45000,
            maxPoolSize: 10,
            minPoolSize: 1,
            family: 4
        };
        const MONGO_URI = "mongodb+srv://konser_db:raga151204@cluster0.rutgg.mongodb.net/konser_db?retryWrites=true&w=majority";
        
        cached.promise = mongoose.connect(MONGO_URI, opts).then((m) => {
            console.log('✅ DATABASE TERHUBUNG!');
            return m;
        });
    }
    
    try { 
        cached.conn = await cached.promise; 
    } catch (e) { 
        cached.promise = null; 
        throw e; 
    }
    return cached.conn;
}

// ==========================================
// 🛡️ KONFIGURASI KEYCLOAK SSO (TANPA CONNECT-MONGO)
// ==========================================
const session = require('express-session');
const Keycloak = require('keycloak-connect');

const memoryStore = new session.MemoryStore();

app.use(session({
    secret: 'rcellfest-rahasia-super-aman', 
    resave: false,
    saveUninitialized: false,
    store: memoryStore
}));

const keycloakConfig = {
    "realm": "auth-rcellpublic", 
    "auth-server-url": "https://lemur-7.cloud-iam.com/auth/", 
    "ssl-required": "external",
    "resource": "rcellfest-app", 
    "credentials": {
        "secret": "91Q168SjaK78v6PPs0kcFLKnynhmyNb0" 
    },
    "confidential-port": 0
};

const keycloak = new Keycloak({ store: memoryStore }, keycloakConfig);
app.use(keycloak.middleware());

// ==========================================
// 🔒 RUTE TERKUNCI OLEH KEYCLOAK
// ==========================================
app.get(['/admin', '/admin.html'], keycloak.protect(), (req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'admin.html'));
});

app.get(['/kiosk', '/kiosk.html'], (req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'kiosk.html'));
});

app.get('/logout', (req, res) => {
    if (req.session) {
        req.session.destroy((err) => {
            if (err) console.error("Gagal menghapus session:", err);
            const logoutUrl = keycloak.logoutUrl('https://rcellfest.vercel.app/index.html');
            res.redirect(logoutUrl); 
        });
    } else {
        res.redirect('/index.html');
    }
});

// Folder public (di bawah pelindung admin)
app.use(express.static(path.join(process.cwd(), 'public'), {
    extensions: ['html']
}));

// Middleware koneksi DB hanya untuk rute /api (kecuali /api/ping)
app.use(async (req, res, next) => {
    if (req.path === '/api/ping' || !req.path.startsWith('/api')) return next();
    try { 
        await connectDB(); 
        next(); 
    } catch (error) { 
        res.status(500).json({ error: "Database Connection Failed", detail: error.message }); 
    }
});

// ==========================================
// KONFIGURASI MIDTRANS
// ==========================================
let snap = new midtransClient.Snap({
    isProduction : false, 
    serverKey : 'SB-Mid-server-bJeyNsEecyuBT4Lm6KC55-zg' 
});

// ==========================================
// KONFIGURASI EMAIL & FUNGSI KIRIM TIKET
// ==========================================
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
});

const sendTicketEmail = async (customerEmail, ticketData) => {
    const eventImage = ticketData.eventImage || 'https://i.ibb.co/W4LQdgGQ/IMG-1283.png';

    let eventDateStr = ticketData.eventDate || "Tanggal TBA";
    if (ticketData.eventDateRaw) {
        const dStart = new Date(ticketData.eventDateRaw);
        const startStr = dStart.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        eventDateStr = startStr;

        const tierLower = (ticketData.tierName || '').toLowerCase();
        const multiDayMatch = tierLower.match(/([0-9]+)\s*day/);
        const specificDayMatch = tierLower.match(/day\s*([0-9]+)/);
        
        if (multiDayMatch) {
            const totalDays = parseInt(multiDayMatch[1]);
            if (totalDays > 1) {
                const dEnd = new Date(dStart);
                dEnd.setDate(dEnd.getDate() + (totalDays - 1));
                const endStr = dEnd.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
                eventDateStr = `${startStr} s/d ${endStr}`;
            }
        } else if (specificDayMatch) {
            const dayNumber = parseInt(specificDayMatch[1]);
            if (dayNumber > 1) {
                const dSpecific = new Date(dStart);
                dSpecific.setDate(dSpecific.getDate() + (dayNumber - 1));
                eventDateStr = dSpecific.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
            }
        }
    }

    let birthDateFormatted = "-";
    if (ticketData.birthDate) {
        const dBirth = new Date(ticketData.birthDate);
        birthDateFormatted = !isNaN(dBirth)
            ? dBirth.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
            : ticketData.birthDate;
    }

    const codesList = ticketData.ticketCodes && ticketData.ticketCodes.length > 0
        ? ticketData.ticketCodes
        : (ticketData.ticketCode ? [ticketData.ticketCode] : []);
    const totalQty = ticketData.qty || codesList.length || 1;

    let qrCodesHTML = '';
    codesList.forEach((kode, index) => {
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${kode}`;
        qrCodesHTML += `
            <div style="margin: 15px 10px; padding: 20px; border: 2px dashed #0049CC; display: inline-block; border-radius: 10px; text-align: center; background: #f8f9fa;">
                <p style="margin: 0 0 10px 0; font-size: 12px; font-weight: bold; color: #0049CC;">TIKET ${index + 1} DARI ${totalQty}</p>
                <img src="${qrUrl}" alt="QR Code" style="width: 150px; height: 150px; display: block; margin: 0 auto;">
                <h3 style="margin-top: 15px; color: #333; letter-spacing: 2px; font-family: monospace;">${kode}</h3>
            </div>
        `;
    });

    let secretDataBlock = '';
    let receiptBlock = '';
    if (ticketData.totalPaid !== undefined) {
        let taxRow = ticketData.tax > 0 ? `<p style="margin: 5px 0; color: #dc3545;">Pajak Event: Rp ${ticketData.tax.toLocaleString('id-ID')}</p>` : '';
        let discountRow = ticketData.discount > 0 ? `<p style="margin: 5px 0; color: #28a745;">Diskon Promo: - Rp ${ticketData.discount.toLocaleString('id-ID')}</p>` : '';
        receiptBlock = `
            <div style="background: #f8f9fa; border: 1px dashed #ccc; padding: 15px; margin: 20px 0; text-align: left; border-radius: 8px;">
                <h4 style="margin-top: 0; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 5px;">Rincian Pembayaran</h4>
                <p style="margin: 5px 0;">Harga Tiket (${totalQty}x): Rp ${ticketData.subTotal.toLocaleString('id-ID')}</p>
                ${discountRow}
                ${taxRow}
                <hr style="border: 0; border-top: 1px dashed #ddd; margin: 10px 0;">
                <p style="margin: 5px 0; font-size: 16px; font-weight: bold; color: #0049CC;">Total Bayar: Rp ${ticketData.totalPaid.toLocaleString('id-ID')}</p>
            </div>
        `;
    }

    if (ticketData.secretData) {
        secretDataBlock = `
            <div style="margin: 20px 0; padding: 15px; background: #fff3cd; border: 1px solid #ffe69c; border-left: 5px solid #ffc107; border-radius: 8px; text-align: left;">
                <p style="margin: 0 0 5px 0; font-size: 11px; font-weight: bold; color: #664d03; letter-spacing: 0.5px;">🔒 DATA RAHASIA / CREDENTIALS:</p>
                <p style="margin: 0; font-size: 14px; font-family: monospace; color: #000; white-space: pre-wrap; line-height: 1.4;"><b>${ticketData.secretData}</b></p>
            </div>
        `;
    }

    const mailOptions = {
        from: '"No-Reply - RCELLFEST Official" <' + process.env.EMAIL_USER + '>',
        to: customerEmail,
        subject: `E-Tiket RCELLFEST: ${ticketData.eventName} (${totalQty} Tiket)`,
        html: `
            <div style="font-family: 'Poppins', Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 15px; overflow: hidden; box-shadow: 0 4px 10px rgba(0,0,0,0.1);">
                <div style="background: linear-gradient(135deg, #0049CC, #007bff); padding: 20px; text-align: center; color: white;">
                    <h2 style="margin: 0; letter-spacing: 2px;">RCELLFEST E-TICKET</h2>
                </div>

                <div style="width: 100%; background-color: #0f172a;">
                    <img src="${eventImage}" alt="${ticketData.eventName}" style="width: 100%; max-height: 240px; object-fit: cover; display: block; border: 0;">
                </div>

                <div style="padding: 30px; background: #fff; text-align: center;">
                    <p style="text-align: left;">Halo <b>${ticketData.customerName}</b>, pembayaran kamu telah berhasil!</p>
                    <p style="text-align: left;">Berikut adalah <b>${totalQty} tiket</b> resmi kamu untuk masuk ke area event:</p>
                    
                    <div style="text-align: center;">
                        ${qrCodesHTML}
                    </div>

                    ${secretDataBlock} ${receiptBlock} 
                    
                    <div style="background: #f8f9fa; border-left: 4px solid #0049CC; padding: 15px; margin: 20px 0; text-align: left;">
                        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: bold; color: #0049CC; text-transform: uppercase;">👤 DATA PEMEGANG TIKET</p>
                        <p style="margin: 4px 0;"><b>Nama Lengkap:</b> ${ticketData.customerName || '-'}</p>
                        <p style="margin: 4px 0;"><b>NIK:</b> ${ticketData.nik || '-'}</p>
                        <p style="margin: 4px 0;"><b>Tanggal Lahir:</b> ${birthDateFormatted}</p>
                        <p style="margin: 4px 0;"><b>Jenis Kelamin:</b> ${ticketData.gender || '-'}</p>
                        
                        <hr style="border: 0; border-top: 1px dashed #ddd; margin: 12px 0;">
                        
                        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: bold; color: #0049CC; text-transform: uppercase;">🎟️ DETAIL EVENT</p>
                        <p style="margin: 4px 0;"><b>Event:</b> ${ticketData.eventName}</p>
                        <p style="margin: 4px 0;"><b>Penyelenggara:</b> ${ticketData.organizer || 'RCELLFEST'}</p>
                        <p style="margin: 4px 0;"><b>Tipe:</b> ${ticketData.tierName}</p>
                        <p style="margin: 4px 0;"><b>Lokasi:</b> ${ticketData.location}</p>
                        <p style="margin: 4px 0;"><b>Waktu:</b> ${ticketData.eventTime || 'TBA'}</p>
                    </div>
                    
                    <div style="background-color: #e8f5e9; border: 1px dashed #28a745; padding: 15px; border-radius: 8px; margin: 0 0 20px 0; text-align: center;">
                        <p style="margin: 0; font-size: 12px; color: #155724; font-weight: bold; text-transform: uppercase;">🗓️ MASA BERLAKU TIKET</p>
                        <p style="margin: 5px 0 0 0; font-size: 16px; color: #155724; font-weight: bold;">${eventDateStr}</p>
                    </div>
                    
                    <p style="font-size: 11px; color: #999; margin-top: 20px;">*Tunjukkan semua QR Code ini beserta kartu identitas (KTP/Kartu Pelajar) kepada petugas di pintu masuk (gate).</p>
                </div>
                <div style="background: #eee; padding: 15px; text-align: center; font-size: 11px; color: #777;">
                    &copy; ${new Date().getFullYear()} RCELLTECH ID. Digital Payment & Ticketing Solution.
                </div>
            </div>`
    };

    try {
        await transporter.sendMail(mailOptions);
    } catch (err) {
        console.error("Gagal kirim tiket:", err);
    }
};

// 📧 FUNGSI KIRIM NOTIFIKASI LOGIN
const sendLoginEmail = async (userEmail, userName) => {
    const loginTime = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });

    const mailOptions = {
        from: '"No-Reply - RCELLFEST Security" <' + process.env.EMAIL_USER + '>',
        to: userEmail,
        subject: 'Peringatan Keamanan: Login Baru Terdeteksi',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">
                <div style="background-color: #dc3545; padding: 15px; text-align: center; color: white;">
                    <h2 style="margin: 0;">Notifikasi Login</h2>
                </div>
                <div style="padding: 20px; color: #333;">
                    <p>Halo <b>${userName}</b>,</p>
                    <p>Kami mendeteksi adanya aktivitas login ke akun RCELLFEST Anda pada:</p>
                    <div style="background-color: #f8f9fa; padding: 15px; border-left: 4px solid #dc3545; margin: 15px 0;">
                        <p style="margin: 5px 0;"><b>Waktu:</b> ${loginTime} WIB</p>
                    </div>
                    <p>Jika ini adalah Anda, abaikan email ini. Namun jika Anda merasa tidak melakukan login, segera ganti password Anda.</p>
                </div>
            </div>`
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log("Email notif login terkirim ke:", userEmail);
    } catch (err) {
        console.error("Gagal kirim notif login:", err);
    }
};

// ==========================================
// --- ROUTES API ---
// ==========================================
// 🚀 PUBLIC API UNTUK PIHAK KETIGA (WEB LAIN)
// ==========================================
const cekApiKeyPublic = (req, res, next) => {
    const apiKeyClient = req.headers['x-api-key'];
    const apiKeyServer = process.env.API_KEY_RCELLFEST;

    if (!apiKeyClient || apiKeyClient !== apiKeyServer) {
        return res.status(401).json({ 
            success: false, 
            message: "Akses Ditolak! API Key tidak valid atau tidak disertakan." 
        });
    }
    next();
};

app.get('/api/v1/public/events/:id', cekApiKeyPublic, async (req, res) => {
    try {
        const eventId = req.params.id;
        
        if (!mongoose.Types.ObjectId.isValid(eventId)) {
            return res.status(400).json({ success: false, message: "ID Event tidak valid!" });
        }

        const event = await Event.findById(eventId);
        if (!event) {
            return res.status(404).json({ success: false, message: "Event tidak ditemukan!" });
        }

        const safeEventData = {
            id: event._id,
            eventName: event.name,
            category: event.category,
            organizer: event.organizer,
            date: event.date,
            endDate: event.endDate || null,
            time: `${event.startTime} - ${event.endTime}`,
            location: event.location,
            mapsUrl: event.mapsUrl,
            description: event.description,
            price: event.price,
            availableTickets: event.availableSeats,
            image: event.image || "",
            lineupImages: event.lineupImages || [],
            tickets: event.tickets.map(t => ({
                tierName: t.tierName,
                price: t.price,
                availableSeats: t.availableSeats,
                minQty: t.minQty || 1,
                isLocked: !!t.accessCode,
                description: t.description || ''
            }))
        };

        res.json({ success: true, data: safeEventData });
    } catch (err) {
        res.status(500).json({ success: false, message: "Server Error", error: err.message });
    }
});

// API KHUSUS CEK PING SERVER
app.get('/api/ping', (req, res) => {
    res.status(200).send('pong');
});

// 👇 SATPAM ANTI-PASTE DI BROWSER / INCOGNITO 👇
const proteksiApiInternal = (req, res, next) => {
    const fetchMode = req.headers['sec-fetch-mode'];
    const referer = req.headers['referer'] || '';

    if (fetchMode === 'navigate' || req.headers['sec-fetch-dest'] === 'document') {
        return res.status(403).json({ 
            error: "Akses Ditolak!", 
            message: "Endpoint ini tidak bisa dibuka langsung melalui browser." 
        });
    }

    if (!referer) {
        return res.status(403).json({ 
            error: "Akses Ilegal!", 
            message: "Permintaan harus berasal dari dalam sistem RCELLFEST." 
        });
    }

    next();
};

app.get('/api/image-base64', async (req, res) => {
    try {
        const imageUrl = req.query.url;
        if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
            return res.status(400).json({ error: 'URL gambar tidak valid' });
        }

        const response = await fetch(imageUrl);
        if (!response.ok) throw new Error('Gagal mengambil gambar');

        const contentType = response.headers.get('content-type') || 'image/jpeg';
        const arrayBuffer = await response.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString('base64');

        res.json({ base64: `data:${contentType};base64,${base64}` });
    } catch (err) {
        res.status(500).json({ error: 'Gagal konversi gambar' });
    }
});
async function autoMarkEventEnded(ev) {
    if (!ev || ev.availableSeats === -1 || ev.availableSeats === -2) return ev;

    const baseDate = ev.endDate || ev.date;
    if (!baseDate) return ev;

    const dateStr = new Date(baseDate).toISOString().split('T')[0]; // YYYY-MM-DD
    const timeStr = (ev.endTime && /^\d{2}:\d{2}$/.test(ev.endTime)) ? ev.endTime : '23:59';
    const endDateTime = new Date(`${dateStr}T${timeStr}:00+07:00`);

    if (new Date() > endDateTime) {
        ev.availableSeats = -1;
        ev.status = 'ended';
        await Event.findByIdAndUpdate(ev._id, {
            $set: { availableSeats: -1, status: 'ended' }
        });
    }
    return ev;
}
// --- API BACA SEMUA EVENT ---
app.get('/api/events', proteksiApiInternal, async (req, res) => {
    try { 
        const events = await Event.find(); 
        for (const ev of events) {
            await autoMarkEventEnded(ev);
        }
        const publicEvents = events.map(ev => {
            const eventObj = ev.toObject();
            delete eventObj.secretData;
            // ... sisa kode kamu tetap sama

            if (eventObj.category === 'Streaming') {
                eventObj.description = "🔒 Detail akun (Email/Pass) akan muncul otomatis di menu Tiket Saya setelah pembayaran sukses.";
            }
            
            if (eventObj.tickets && eventObj.tickets.length > 0) {
                eventObj.tickets = eventObj.tickets.map(t => ({
                    ...t,
                    isLocked: !!t.accessCode,
                    accessCode: t.accessCode ? '***TERKUNCI***' : ''
                }));
            }
            return eventObj;
        });
        res.json(publicEvents); 
    } 
    catch (err) { res.status(500).json({ error: err.message }); }
});
// 👇 TEMPEL DI SINI (di atas app.listen & di atas app.get('*')) 👇
app.get('/api/resolve-url', async (req, res) => {
    const { url } = req.query;
    if (!url || !/^https?:\/\//i.test(url)) {
        return res.status(400).json({ error: 'URL tidak valid' });
    }

    try {
        const response = await fetch(url, {
            method: 'HEAD',
            redirect: 'follow'
        });

        if (!response.ok) {
            const getRes = await fetch(url, {
                method: 'GET',
                redirect: 'follow'
            });
            return res.json({ finalUrl: getRes.url });
        }

        return res.json({ finalUrl: response.url });
    } catch (err) {
        return res.status(500).json({ error: 'Gagal membuka shortlink' });
    }
});
// --- API BACA 1 EVENT DETAIL ---
app.get('/api/events/:id', proteksiApiInternal, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).json({ message: "ID Event tidak valid" });
        }
        const event = await Event.findById(req.params.id);
        if (!event) return res.status(404).json({ message: "Event tidak ditemukan" });
        await autoMarkEventEnded(event); // ✅ PINDAHKAN KE SINI
        
        const eventObj = event.toObject();
        delete eventObj.secretData;

        if (eventObj.category === 'Streaming') {
            eventObj.description = "🔒 Detail akun (Email/Pass) akan muncul otomatis di menu Tiket Saya setelah pembayaran sukses.";
        }
        
        if (eventObj.tickets && eventObj.tickets.length > 0) {
            eventObj.tickets = eventObj.tickets.map(t => ({
                ...t,
                isLocked: !!t.accessCode,
                accessCode: t.accessCode ? '***TERKUNCI***' : ''
            }));
        }
        res.json(eventObj);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/events', async (req, res) => {
    try {
        const { 
            name, organizer, organizerLogo, whatsapp, instagram, tiktok, youtube, website,
            date, endDate, startTime, endTime, price, capacity, description, category, 
            location, mapsUrl, tickets, secretData, salesOpenDate, lineupImages, taxRate, creatorId, image 
        } = req.body;
        
        const newEvent = new Event({
            name, 
            organizer, 
            organizerLogo: organizerLogo || "",
            whatsapp: whatsapp || "",
            instagram: instagram || "",
            tiktok: tiktok || "",
            youtube: youtube || "",
            website: website || "",
            date, 
            endDate: endDate || null,
            startTime: startTime || "", 
            endTime: endTime || "",     
            price, 
            totalCapacity: capacity, 
            availableSeats: capacity,
            description: description || "", 
            category: category || "General", 
            location: location || "TBA", 
            mapsUrl: mapsUrl || "", 
            secretData: secretData || "", 
            salesOpenDate: salesOpenDate || null,
            tickets: tickets || [],
            lineupImages: lineupImages || [],
            taxRate: taxRate || 0,
            creatorId: creatorId || "admin-pusat",
            image: image || "",
            waitingRoomEnabled: Boolean(req.body.waitingRoomEnabled),
            waitingRoomMaxActive: parseInt(req.body.waitingRoomMaxActive) || 50,
            waitingRoomSessionMinutes: parseInt(req.body.waitingRoomSessionMinutes) || 5
        });
        
        await newEvent.save();
        res.json(newEvent);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// 📸 API UPLOAD GAMBAR KE SUPABASE
// ==========================================
app.post('/api/upload-image', async (req, res) => {
    try {
        const { imageBase64, fileName, mimeType } = req.body;
        
        if (!imageBase64) return res.status(400).json({ success: false, message: 'Gambar belum dipilih atau terputus!' });

        const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, 'base64');

        const fileExtension = fileName.split('.').pop() || 'jpg';
        const newFileName = `event-${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExtension}`;

        const { data, error } = await supabase
            .storage
            .from('rcell-images')
            .upload(newFileName, buffer, {
                contentType: mimeType,
                upsert: false 
            });

        if (error) throw error;

        const { data: publicUrlData } = supabase
            .storage
            .from('rcell-images')
            .getPublicUrl(newFileName);

        res.json({ 
            success: true, 
            message: 'Upload berhasil!',
            imageUrl: publicUrlData.publicUrl 
        });

    } catch (err) {
        console.error('Error upload Supabase:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
// 🗑️ API HAPUS GAMBAR / LOGO DARI SUPABASE
// ==========================================
app.post('/api/delete-image', async (req, res) => {
    try {
        const { imageUrl, eventId } = req.body;

        if (!imageUrl) {
            return res.status(400).json({ success: false, message: 'URL gambar kosong.' });
        }

        if (imageUrl.includes('supabase.co')) {
            const fileName = imageUrl.split('?')[0].split('/').pop();
            const { error } = await supabase.storage
                .from('rcell-images')
                .remove([fileName]);

            if (error) {
                console.error('Gagal menghapus file di Supabase:', error);
                return res.status(500).json({ success: false, message: 'Gagal hapus file di Supabase: ' + error.message });
            }
        }

        if (eventId && mongoose.Types.ObjectId.isValid(eventId)) {
            await Event.findByIdAndUpdate(eventId, { $set: { organizerLogo: "" } });
        }

        res.json({ success: true, message: 'Logo berhasil dihapus dari Supabase!' });
    } catch (err) {
        console.error('Error delete-image:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

app.put('/api/events/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: "ID Konser gak valid" });
        
        const oldEvent = await Event.findById(req.params.id);

        if (oldEvent && oldEvent.organizerLogo && oldEvent.organizerLogo.includes('supabase.co') && req.body.organizerLogo && req.body.organizerLogo !== oldEvent.organizerLogo) {
            const oldLogoFile = oldEvent.organizerLogo.split('?')[0].split('/').pop();
            await supabase.storage.from('rcell-images').remove([oldLogoFile]);
        }

        if (req.body.tickets && oldEvent && oldEvent.tickets) {
            req.body.tickets = req.body.tickets.map((newTicket) => {
                const oldTicket = oldEvent.tickets.find(t => t.tierName === newTicket.tierName);
                if (newTicket.accessCode === '***TERKUNCI***' && oldTicket) {
                    newTicket.accessCode = oldTicket.accessCode;
                }
                return newTicket;
            });
        }

        const updatedEvent = await Event.findByIdAndUpdate(req.params.id, req.body, { new: true }); 
        res.json({ message: "Sukses update!", data: updatedEvent });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.delete('/api/events/:id', async (req, res) => {
    try { 
        const event = await Event.findById(req.params.id);
        if (!event) return res.status(404).json({ message: "Event tidak ditemukan!" });
        

        let urlsToDelete = [];
        if (event.image && event.image.includes('supabase.co')) {
            urlsToDelete.push(event.image);
        }
        if (event.organizerLogo && event.organizerLogo.includes('supabase.co')) {
            urlsToDelete.push(event.organizerLogo);
        }
        if (event.lineupImages && event.lineupImages.length > 0) {
            event.lineupImages.forEach(url => {
                if (url && url.includes('supabase.co')) urlsToDelete.push(url);
            });
        }

        if (urlsToDelete.length > 0) {
            const fileNames = urlsToDelete.map(url => url.split('?')[0].split('/').pop());
            const { error } = await supabase.storage.from('rcell-images').remove(fileNames);
            if (error) console.error("Gagal menghapus gambar di Supabase:", error);
        }

        await Event.findByIdAndDelete(req.params.id); 
        res.json({ message: "Event beserta gambar-gambarnya berhasil dibersihkan!" }); 
    } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 🔥 API KHUSUS CREATOR / ORGANIZER 🔥
// ==========================================
app.post('/api/creator/register', async (req, res) => {
    try {
        const { organizerName, email, phone, password, role, recaptchaToken } = req.body;
        
        if (!recaptchaToken) return res.status(400).json({ success: false, message: "Verifikasi keamanan (Turnstile) belum selesai!" });
        
        const CLOUDFLARE_SECRET_KEY = "0x4AAAAAAEvyKgbdx_OsoemObWsg22C9l1E"; 
        const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
        
        const cfRes = await fetch(verifyUrl, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `secret=${CLOUDFLARE_SECRET_KEY}&response=${recaptchaToken}`
        });
        const cfData = await cfRes.json();
        
        if (!cfData.success) return res.status(400).json({ success: false, message: "Sistem mendeteksi aktivitas bot/mencurigakan!" });

        const cekEmail = await User.findOne({ email });
        if(cekEmail) return res.status(400).json({ success: false, message: "Email sudah terdaftar!" });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newOrganizer = new User({ 
            username: organizerName, fullName: organizerName, email: email, 
            password: hashedPassword, role: "organizer", phone: phone, saldo: 0 
        });
        await newOrganizer.save();
        res.json({ success: true, message: "Akun Organizer berhasil dibuat!" });
    } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

app.post('/api/creator/login', async (req, res) => {
    try {
        const { email, password, recaptchaToken } = req.body;

        if (!recaptchaToken) return res.status(400).json({ success: false, message: "Verifikasi keamanan (Turnstile) belum selesai!" });
        
        const CLOUDFLARE_SECRET_KEY = "0x4AAAAAAEvyKgbdx_OsoemObWsg22C9l1E"; 
        const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
        
        const cfRes = await fetch(verifyUrl, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `secret=${CLOUDFLARE_SECRET_KEY}&response=${recaptchaToken}`
        });
        const cfData = await cfRes.json();
        
        if (!cfData.success) return res.status(400).json({ success: false, message: "Sistem mendeteksi aktivitas bot/mencurigakan!" });

        const user = await User.findOne({ email });
        if (!user) return res.status(400).json({ success: false, message: "Akun tidak ditemukan!" });

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ success: false, message: "Password salah!" });

        if (user.role !== "organizer") return res.status(403).json({ success: false, message: "Akun ini bukan akun Kreator/EO!" });

        res.json({ success: true, token: "token-eo-" + user._id, data: { id: user._id, organizerName: user.fullName || user.username, email: user.email, role: user.role } });
    } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// ==========================================
// 📊 API LAPORAN & GRAFIK KHUSUS KREATOR/EO
// ==========================================
app.post('/api/creator/reports', async (req, res) => {
    try {
        const { creatorId } = req.body;
        
        const myEvents = await Event.find({ creatorId: creatorId });
        const myEventIds = myEvents.map(e => e._id.toString());

        const myOrders = await Order.find({ 
            eventId: { $in: myEventIds }, 
            status: { $in: ['valid', 'used'] } 
        }).sort({ _id: -1 }).populate('eventId');

        let totalPendapatan = 0;
        let totalTiket = 0;
        
        myOrders.forEach(order => {
            totalPendapatan += (order.price || 0); 
            totalTiket += (order.quantity || 1);
        });

        const transaksiTerbaru = myOrders.slice(0, 10).map(order => ({
            date: order.createdAt || order._id.getTimestamp(),
            customerName: order.customerName || '-',
            eventName: order.eventId ? order.eventId.name : 'Tiket Event',
            price: order.price || 0,
            paymentMethod: order.paymentMethod || 'MIDTRANS'
        }));

        const chartData = {};
        const hariIni = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(hariIni);
            d.setDate(d.getDate() - i);
            const tglString = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
            chartData[tglString] = 0; 
        }

        myOrders.forEach(order => {
            const orderDate = new Date(order.createdAt || order._id.getTimestamp());
            const tglString = orderDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
            if (chartData[tglString] !== undefined) {
                chartData[tglString] += (order.price || 0);
            }
        });

        res.json({
            success: true,
            totalPendapatan,
            totalTiket,
            totalEvent: myEvents.length,
            transaksiTerbaru,
            chartLabels: Object.keys(chartData), 
            chartValues: Object.values(chartData) 
        });

    } catch (error) {
        console.error("Gagal memuat laporan kreator:", error);
        res.status(500).json({ success: false, message: "Gagal mengambil data laporan." });
    }
});

// ==========================================
// 🎟️ API DATA PEMBELI KHUSUS EO
// ==========================================
app.post('/api/creator/buyers', async (req, res) => {
    try {
        const { creatorId } = req.body;
        
        const myEvents = await Event.find({ creatorId: creatorId });
        const myEventIds = myEvents.map(e => e._id.toString());

        const myOrders = await Order.find({ 
            eventId: { $in: myEventIds }, 
            status: { $in: ['valid', 'used'] } 
        }).sort({ _id: -1 }).populate('eventId');

        const dataPembeli = myOrders.map(order => ({
            date: order.createdAt || order._id.getTimestamp(),
            customerName: order.customerName || '-',
            phone: order.phone || '-',
            birthDate: order.birthDate || '-',
            gender: order.gender || '-',
            eventName: order.eventId ? order.eventId.name : 'Tiket Event',
            ticketCode: order.ticketCode || '-',
            tierName: order.tierName || 'GENERAL',
            price: order.price || 0,
            paymentMethod: order.paymentMethod || 'MIDTRANS',
            location: order.eventId ? order.eventId.location : 'Lokasi TBA'
        }));

        res.json({ success: true, data: dataPembeli });

    } catch (error) {
        console.error("Gagal memuat data pembeli EO:", error);
        res.status(500).json({ success: false, message: "Gagal mengambil data pembeli." });
    }
});

// ==========================================
// 📧 1. API KIRIM OTP PENDAFTARAN
// ==========================================
app.post('/api/send-otp', proteksiApiInternal, async (req, res) => {
    try {
        const { email, username } = req.body;
        if (!email) return res.status(400).json({ success: false, message: "Email wajib diisi!" });

        const cekUser = await User.findOne({ 
            $or: [
                { email: new RegExp('^' + email + '$', 'i') },
                { username: new RegExp('^' + (username || '') + '$', 'i') }
            ] 
        });
        
        if (cekUser) {
            return res.status(400).json({ 
                success: false, 
                message: "Email atau Username sudah terdaftar! Silakan gunakan yang lain." 
            });
        }

        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

        await Otp.deleteMany({ email: email.toLowerCase() });
        await Otp.create({ email: email.toLowerCase(), otp: otpCode, expiresAt });

        const mailOptions = {
            from: '"RCELLFEST Security" <' + process.env.EMAIL_USER + '>',
            to: email,
            subject: `${otpCode} adalah Kode Verifikasi RCELLFEST Anda`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                    <div style="background: linear-gradient(135deg, #0049CC, #2563eb); padding: 20px; text-align: center; color: white;">
                        <h2 style="margin: 0; letter-spacing: 1px;">VERIFIKASI EMAIL</h2>
                    </div>
                    <div style="padding: 25px; text-align: center; color: #1e293b;">
                        <p style="margin-top: 0;">Halo Calon Member <b>RCELLFEST</b>,</p>
                        <p>Masukkan 6 angka kode OTP di bawah ini untuk menyelesaikan pendaftaran akun Anda:</p>
                        <div style="margin: 25px auto; padding: 15px; background: #f1f5f9; border: 2px dashed #2563eb; border-radius: 10px; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #0049CC; width: fit-content;">
                            ${otpCode}
                        </div>
                        <p style="font-size: 12px; color: #64748b;">*Kode ini hanya berlaku selama <b>5 menit</b>. Jangan berikan kode ini kepada siapa pun.</p>
                    </div>
                </div>
            `
        };

        await transporter.sendMail(mailOptions);
        res.json({ success: true, message: "Kode OTP berhasil dikirim ke email!" });

    } catch (error) {
        console.error("Gagal kirim OTP:", error);
        res.status(500).json({ success: false, message: "Gagal mengirim email OTP." });
    }
});

// ==========================================
// 🔐 2. API REGISTER (WAJIB LOLOS OTP + EMAIL SAMBUTAN)
// ==========================================
app.post('/api/register', proteksiApiInternal, async (req, res) => {
    try {
        const { username, email, password, role, fullName, phone, otp } = req.body;

        if (!otp) {
            return res.status(400).json({ success: false, message: "Kode OTP wajib dimasukkan!" });
        }

        const validOtp = await Otp.findOne({ 
            email: email.toLowerCase(), 
            otp: otp.trim() 
        });

        if (!validOtp) {
            return res.status(400).json({ success: false, message: "Kode OTP salah!" });
        }

        if (new Date() > validOtp.expiresAt) {
            await Otp.deleteOne({ _id: validOtp._id });
            return res.status(400).json({ success: false, message: "Kode OTP sudah kadaluarsa! Silakan minta ulang." });
        }

        const cekEmail = await User.findOne({ email: new RegExp('^' + email + '$', 'i') });
        if (cekEmail) return res.status(400).json({ success: false, message: "Email sudah terdaftar!" });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ 
            username, 
            email: email.toLowerCase(), 
            password: hashedPassword, 
            role: role || 'user', 
            fullName, 
            phone, 
            saldo: 0 
        });
        await newUser.save();

        await Otp.deleteOne({ _id: validOtp._id });

        const sapaanNama = fullName || username;
        const welcomeMailOptions = {
            from: '"No-Reply - RCELLFEST Official" <' + process.env.EMAIL_USER + '>',
            to: email,
            subject: '🎉 Selamat Datang di RCELLFEST! Akun Kamu Sudah Aktif',
            html: `
                <div style="font-family: 'Poppins', Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 15px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
                    <div style="background: linear-gradient(135deg, #0049CC, #2563eb); padding: 30px 20px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px; letter-spacing: 1.5px;">SELAMAT DATANG DI RCELLFEST!</h1>
                        <p style="margin: 8px 0 0 0; opacity: 0.9; font-size: 14px;">Platform Tiket Event & Hiburan Digital</p>
                    </div>
                    <div style="padding: 30px; background: #ffffff; color: #1e293b; line-height: 1.6;">
                        <p style="margin-top: 0; font-size: 16px;">Halo <b>${sapaanNama}</b> 👋,</p>
                        <p>Terima kasih telah bergabung! Email kamu telah berhasil diverifikasi dan akun <b>RCELLFEST</b> kamu kini sudah aktif sepenuhnya.</p>
                        
                        <div style="background: #f8fafc; border-left: 4px solid #2563eb; padding: 15px; margin: 20px 0; border-radius: 0 8px 8px 0;">
                            <p style="margin: 4px 0; font-size: 14px;"><b>Username:</b> ${username}</p>
                            <p style="margin: 4px 0; font-size: 14px;"><b>Email Terdaftar:</b> ${email.toLowerCase()}</p>
                            <p style="margin: 4px 0; font-size: 14px;"><b>Status Akun:</b> <span style="color: #16a34a; font-weight: bold;">Terverifikasi ✅</span></p>
                        </div>

                        <div style="background: #fffbeb; border: 1px solid #fde68a; padding: 15px; border-radius: 8px; margin: 20px 0; font-size: 13px; color: #92400e;">
                            <b>💡 Tips Keamanan:</b> Jangan lupa untuk mengatur <b>6 angka PIN Keamanan</b> di menu Profil setelah login. PIN ini digunakan untuk mengamankan transaksi Saldo RCPAY, Transfer Tiket ke teman, dan pemulihan kata sandi.
                        </div>

                        <div style="text-align: center; margin: 30px 0 10px 0;">
                            <a href="https://rcellfest.my.id/user-login.html" style="background: #2563eb; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">Mulai Jelajahi Event 🚀</a>
                        </div>
                    </div>
                    <div style="background: #f1f5f9; padding: 15px; text-align: center; font-size: 11px; color: #64748b;">
                        &copy; ${new Date().getFullYear()} RCELLTECH ID. Digital Payment & Ticketing Solution.
                    </div>
                </div>
            `
        };

        try {
            await transporter.sendMail(welcomeMailOptions);
        } catch (mailErr) {
            console.error("Gagal kirim email sambutan:", mailErr);
        }

        res.json({ success: true, message: "Registrasi Berhasil!" });
    } catch (error) { 
        res.status(500).json({ success: false, message: error.message }); 
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { identifier, password, recaptchaToken } = req.body;

        if (!recaptchaToken) {
             return res.status(400).json({ success: false, message: "Akses ditolak. Token reCAPTCHA kosong!" });
        }

        const GOOGLE_SECRET_KEY = "6LdjRpcsAAAAAHjifU---iWnguHtyRnUHRynO__3"; 
        const verifyUrl = `https://www.google.com/recaptcha/api/siteverify?secret=${GOOGLE_SECRET_KEY}&response=${recaptchaToken}`;
        
        const googleRes = await fetch(verifyUrl, { method: 'POST' });
        const googleData = await googleRes.json();
        
        if (!googleData.success) {
             return res.status(400).json({ success: false, message: "Verifikasi gagal! Sistem mendeteksi aktivitas robot." });
        }
        
        const user = await User.findOne({ $or: [{ username: identifier }, { email: identifier }] });
        if (!user) return res.status(400).json({ success: false, message: "Akun tidak ditemukan" });
        
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ success: false, message: "Password salah" });

        await LoginHistory.create({
            userId: user._id,
            device: req.headers['user-agent'] || "Unknown Device",
            ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress
        });

        await sendLoginEmail(user.email, user.fullName || user.username);
  
        res.json({ 
            success: true, 
            token: "token-rahasia-" + user._id, 
            user: { 
                id: user._id, username: user.username, email: user.email, 
                role: user.role, fullName: user.fullName, phone: user.phone, 
                saldo: user.saldo || 0, hasPin: !!user.pin,
                avatar: user.avatar || ""
            } 
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/reset-password', async (req, res) => {
    try {
        const { username, pin, newPassword } = req.body;
        
        const user = await User.findOne({ 
            $or: [
                { username: new RegExp('^' + username + '$', 'i') },
                { email: new RegExp('^' + username + '$', 'i') }
            ]
        });

        if (!user) return res.status(404).json({ success: false, message: "Username atau Email tidak ditemukan." });

        if (!user.pin) return res.status(400).json({ success: false, message: "Akun ini belum mengatur PIN. Silakan hubungi Admin untuk reset manual." });

        const isPinMatch = await bcrypt.compare(pin, user.pin);
        if (!isPinMatch) return res.status(400).json({ success: false, message: "PIN Keamanan salah! Akses ditolak." });

        user.password = await bcrypt.hash(newPassword, 10);
        await user.save();
        res.json({ success: true, message: "Password berhasil direset." });
    } catch (error) { 
        res.status(500).json({ success: false, message: "Terjadi kesalahan pada server." }); 
    }
});

app.post('/api/history', async (req, res) => {
    try {
        const { userId } = req.body;
        const logs = await LoginHistory.find({ userId }).sort({ timestamp: -1 }).limit(10);
        res.json(logs);
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/my-tickets', async (req, res) => {
    try { const tickets = await Order.find({ email: req.body.email, status: { $in: ['valid', 'used'] } }).populate('eventId'); res.json(tickets); } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 🎟️ API DETAIL 1 TIKET (Dengan Proteksi Kepemilikan)
// ==========================================
app.post('/api/ticket-detail', proteksiApiInternal, async (req, res) => {
    try {
        const { ticketCode, userEmail } = req.body;

        if (!ticketCode) {
            return res.status(400).json({ success: false, message: "Kode tiket wajib disertakan!" });
        }

        const ticket = await Order.findOne({ ticketCode: ticketCode.toUpperCase() }).populate('eventId');
        
        if (!ticket) {
            return res.status(404).json({ success: false, message: "Tiket tidak ditemukan di sistem." });
        }

        if (userEmail && ticket.email.toLowerCase() !== userEmail.toLowerCase()) {
            return res.status(403).json({ 
                success: false, 
                message: "Akses Ditolak! Tiket ini milik akun lain dan tidak dapat dibuka." 
            });
        }

        res.json({ success: true, ticket });
    } catch (error) {
        console.error("Error get ticket detail:", error);
        res.status(500).json({ success: false, message: "Terjadi kesalahan pada server." });
    }
});

app.post('/api/tickets/transfer', async (req, res) => {
    try {
        const { ticket_code, receiver_email, userId, pin } = req.body;

        if (!userId || !pin) return res.status(400).json({ message: "Sistem menolak: PIN Keamanan tidak disertakan!" });
        const sender = await User.findById(userId);
        if (!sender || !sender.pin) return res.status(400).json({ message: "Akun kamu belum mengatur PIN. Silakan atur PIN di menu profile dulu!" });
        
        const isPinMatch = await bcrypt.compare(pin, sender.pin);
        if (!isPinMatch) return res.status(400).json({ message: "PIN Keamanan Salah! Transfer digagalkan." });

        const receiver = await User.findOne({ email: new RegExp('^' + receiver_email + '$', 'i') });
        if (!receiver) return res.status(404).json({ message: "Email penerima tidak terdaftar di sistem!" });

        const ticket = await Order.findOne({ ticketCode: ticket_code.toUpperCase() }).populate('eventId');
        if (!ticket) return res.status(404).json({ message: "Tiket tidak ditemukan." });
        if (ticket.status !== 'valid') return res.status(400).json({ message: "Gagal: Tiket sudah terpakai atau hangus." });
        if (ticket.email.toLowerCase() === receiver_email.toLowerCase()) return res.status(400).json({ message: "Nggak bisa transfer ke email sendiri dong!" });

        const emailPengirimAsli = ticket.email; 

        await Order.updateOne(
            { _id: ticket._id },
            { $set: { email: receiver.email, customerName: receiver.fullName || receiver.username } }
        );

        await TransferHistory.create({
            senderId: sender._id, 
            senderEmail: emailPengirimAsli, 
            receiverEmail: receiver.email,
            ticketCode: ticket.ticketCode,
            eventName: ticket.eventId ? ticket.eventId.name : "Tiket RCELLFEST"
        });

        res.json({ success: true, message: "Tiket berhasil dipindah tangan!", receiver: receiver.fullName || receiver.username });
    } catch (error) { res.status(500).json({ message: "Sistem Error: " + error.message }); }
});

app.post('/api/balance-history', async (req, res) => {
    try {
        const { userId } = req.body;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: "User not found" });

        const topups = await Topup.find({ userId: userId, status: 'success' });
        const historyTopup = topups.map(t => ({
            type: 'in', 
            title: 'Top Up Saldo', 
            amount: t.amount, 
            date: t.timestamp || t._id.getTimestamp(), 
            id: t.orderId
        }));

        const orders = await Order.find({ 
            email: new RegExp('^' + user.email + '$', 'i'), 
            $or: [{ paymentMethod: { $regex: /saldo/i } }, { orderIdMidtrans: { $regex: /SALDO/i } }]
        }).populate('eventId');
        
        const historyOrder = orders.map(o => ({
            type: 'out', 
            title: `Beli: ${o.eventId ? o.eventId.name : 'Tiket Event'}`, 
            amount: o.price || 0, 
            date: o.createdAt || o._id.getTimestamp(), 
            id: o.ticketCode
        }));

        const transfers = await TransferHistory.find({ senderEmail: user.email });
        const historyTransfer = transfers.map(tr => ({
            type: 'transfer_out', 
            title: `Kirim Tiket: ${tr.eventName}`, 
            amount: 0,
            date: tr.timestamp || tr._id.getTimestamp(), 
            id: tr.ticketCode, 
            info: `Ke: ${tr.receiverEmail}`
        }));

        const fullHistory = [...historyTopup, ...historyOrder, ...historyTransfer].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        res.json(fullHistory);
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.get('/api/user/profile/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: "User tidak ditemukan" });
        res.json({ 
            id: user._id, 
            username: user.username, 
            email: user.email, 
            fullName: user.fullName, 
            saldo: user.saldo || 0, 
            hasPin: !!user.pin, 
            role: user.role,
            avatar: user.avatar || ""
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

app.post('/api/topup', async (req, res) => {
    try {
        const { userId, email, name, amount } = req.body;
        const orderId = `TOPUP-${Date.now()}`;
        
        let parameter = {
            transaction_details: { order_id: orderId, gross_amount: amount },
            customer_details: { first_name: name, email: email },
            item_details: [{ id: "TOPUP-SALDO", price: amount, quantity: 1, name: "Top Up Saldo RCELLFEST" }]
        };
        
        const transaction = await snap.createTransaction(parameter);
        await Topup.create({ userId, orderId, amount, status: 'pending' });
        res.json({ token: transaction.token, orderId });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/user/set-pin', async (req, res) => {
    try {
        const { userId, oldPin, newPin, pin } = req.body;
        const finalPin = newPin || pin;

        if (!finalPin || finalPin.length !== 6) return res.status(400).json({ message: "PIN baru harus 6 angka bulat!" });
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: "User tidak ditemukan" });

        if (user.pin) {
            if (!oldPin) return res.status(400).json({ message: "Harap masukkan PIN Lama." });
            const isMatch = await bcrypt.compare(oldPin, user.pin);
            if (!isMatch) return res.status(400).json({ message: "PIN Lama salah!" });
        }

        user.pin = await bcrypt.hash(finalPin, 10);
        await user.save();
        res.json({ success: true, message: "PIN berhasil disimpan!" });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 🔒 API CEK KODE TIKET RAHASIA DARI DEPAN
// ==========================================
app.post('/api/check-tier-code', async (req, res) => {
    try {
        const { eventId, tierName, accessCode } = req.body;
        const event = await Event.findById(eventId);
        if (!event) return res.json({ valid: false, message: 'Event tidak ditemukan' });

        const tierData = event.tickets.find(t => t.tierName === tierName);
        if (tierData && tierData.accessCode) {
            const inputCode = (accessCode || '').trim().toUpperCase();
            const validCodes = tierData.accessCode.split(',').map(c => c.trim().toUpperCase());
            
            if (validCodes.includes(inputCode)) {
                return res.json({ valid: true });
            }
        }
        res.json({ valid: false, message: 'Kode rahasia salah!' });
    } catch (error) {
        res.status(500).json({ valid: false, message: 'Server error' });
    }
});

// 1. Bayar Pakai Saldo
app.post('/api/buy-ticket', async (req, res) => {
    try {
        const { recaptchaToken, userId, eventId, pin, promoCode, buyerData, pajak = 0, diskon = 0, tickets } = req.body; 
        
        if (!recaptchaToken) return res.status(400).json({ success: false, message: "Akses ditolak. Token reCAPTCHA kosong!" });

        const CLOUDFLARE_SECRET_KEY = "0x4AAAAAAEvyKgbdx_OsoemObWsg22C9l1E"; 
        const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
        const cfRes = await fetch(verifyUrl, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `secret=${CLOUDFLARE_SECRET_KEY}&response=${recaptchaToken}`
        });
        const cfData = await cfRes.json();
        if (!cfData.success) return res.status(400).json({ success: false, message: "Verifikasi Robot gagal! Sistem menolak transaksi." });
        
        const userCheck = await User.findById(userId);
        if (!userCheck) return res.status(404).json({ success: false, message: "User tidak ditemukan" });
        if (!userCheck.pin) return res.status(400).json({ success: false, message: "Belum set PIN." });
        const isPinMatch = await bcrypt.compare(pin, userCheck.pin);
        if (!isPinMatch) return res.status(400).json({ success: false, message: "PIN Saldo salah!" });

        const event = await Event.findById(eventId);
        if (!event) return res.status(404).json({ success: false, message: "Event tidak ditemukan" });
        // ✅ OPSIONAL: Proteksi anti-checkout jika event sudah berakhir
await autoMarkEventEnded(event);
if (event.availableSeats === -1 || event.status === 'ended') {
    return res.status(400).json({ success: false, message: "Event sudah berakhir!" });
}
        // Proteksi Waiting Room (Anti-Bypass)
        if (event.waitingRoomEnabled) {
            const qToken = req.body.queueToken;
            const activeQ = qToken ? await QueueEntry.findOne({
                eventId: event._id.toString(),
                queueToken: qToken,
                status: 'active',
                expiresAt: { $gt: new Date() }
            }) : null;
            if (!activeQ) {
                return res.status(403).json({
                    success: false,
                    message: 'Sesi antrean tidak valid atau waktu belanja sudah habis. Silakan masuk antrean kembali.'
                });
            }
        }

        let subTotal = 0;
        let totalQuantity = 0;

const nowCheck = new Date();
        for (const t of tickets) {
            subTotal += (t.price * t.qty);
            totalQuantity += t.qty;

            if (event.tickets && event.tickets.length > 0) {
                const dbTier = event.tickets.find(dt => dt.tierName === t.tierName);
                if (dbTier && dbTier.salesOpenDate && nowCheck < new Date(dbTier.salesOpenDate)) {
                    return res.status(400).json({ success: false, message: `Penjualan tiket ${t.tierName} belum dibuka!` });
                }
                if (dbTier && dbTier.salesEndDate && nowCheck > new Date(dbTier.salesEndDate)) {
                    return res.status(400).json({ success: false, message: `Penjualan tiket ${t.tierName} sudah berakhir!` });
                }
                if (dbTier && dbTier.accessCode) {
                    const inputCode = (t.accessCode || '').trim().toUpperCase();
                    const validCodes = dbTier.accessCode.split(',').map(c => c.trim().toUpperCase());
                    if (!validCodes.includes(inputCode)) {
                        return res.status(403).json({ success: false, message: `Akses Ditolak: Kode rahasia untuk ${t.tierName} salah!` });
                    }
                }
                if (dbTier && dbTier.availableSeats < t.qty) {
                    return res.status(400).json({ success: false, message: `Stok tiket ${t.tierName} tidak mencukupi!` });
                }
            }
        }

        let discountAmount = 0;
        if (promoCode) {
            const promo = await Promo.findOne({ code: promoCode.toUpperCase() });
            if (promo && promo.quota > 0 && new Date() < promo.expiresAt) {
                if (promo.type === 'persen') {
                    discountAmount = (subTotal * promo.discount) / 100;
                    if (promo.maxDiscount && discountAmount > promo.maxDiscount) {
                        discountAmount = promo.maxDiscount;
                    }
                } else {
                    discountAmount = promo.discount;
                }

                promo.quota -= 1;
                await promo.save();
            }
        }

        let finalPrice = (subTotal - discountAmount) + parseInt(pajak);
        if (finalPrice < 0) finalPrice = 0;
        
        const user = await User.findOneAndUpdate(
            { _id: userId, saldo: { $gte: finalPrice } },
            { $inc: { saldo: -finalPrice } },
            { new: true }
        );
        if (!user) return res.status(400).json({ success: false, message: "Saldo tidak cukup!" });

        let kumpulanKodeTiket = [];
        const orderIdRandom = `SALDO-PAY-${Date.now()}`;

        for (const t of tickets) {
            for (let i = 0; i < t.qty; i++) {
                const randomStr = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
                const kodeUnik = `TIKET-${randomStr.toUpperCase()}`; 
                kumpulanKodeTiket.push(kodeUnik); 

                const newOrder = new Order({
                    ticketCode: kodeUnik,
                    eventId: eventId,
                    price: t.price,
                    tierName: t.tierName || 'General',
                    quantity: 1,
                    customerName: buyerData ? buyerData.name : (user.fullName || user.username),
                    email: buyerData ? buyerData.email : user.email,
                    phone: buyerData ? buyerData.phone : user.phone,
                    nik: buyerData ? (buyerData.nik || "") : "",
                    birthDate: buyerData ? (buyerData.birthDate || "") : "",
                    gender: buyerData ? (buyerData.gender || "") : "",
                    status: 'valid',
                    paymentMethod: 'SALDO', 
                    orderIdMidtrans: orderIdRandom 
                });
                await newOrder.save();
            }
            
            event.availableSeats -= t.qty; 
            const tierIndex = event.tickets.findIndex(dt => dt.tierName === t.tierName);
            if (tierIndex !== -1) {
                event.tickets[tierIndex].availableSeats -= t.qty; 
            }
        }
        await event.save();

        await sendTicketEmail(buyerData ? buyerData.email : user.email, {
            customerName: buyerData ? buyerData.name : (user.fullName || user.username),
            nik: buyerData ? buyerData.nik : "",
            birthDate: buyerData ? buyerData.birthDate : "",
            gender: buyerData ? buyerData.gender : "",
            eventName: event.name,
            eventImage: event.image,
            organizer: event.organizer, 
            tierName: tickets.map(t => `${t.tierName} (${t.qty}x)`).join(', '),
            location: event.location || 'TBA',
            eventDate: event.date ? new Date(event.date).toLocaleDateString('id-ID') : 'TBA',
            eventDateRaw: event.date,          
            eventEndDateRaw: event.endDate,    
            eventTime: (event.startTime && event.endTime) ? `${event.startTime} - ${event.endTime} WIB` : (event.startTime || 'TBA'), 
            ticketCodes: kumpulanKodeTiket,
            secretData: event.secretData,
            qty: totalQuantity,
            subTotal: subTotal, 
            discount: discountAmount,
            tax: parseInt(pajak) || 0,
            totalPaid: finalPrice
        });

        // Bebaskan slot Waiting Room agar antrean berikutnya langsung masuk
        if (req.body.queueToken) {
            await QueueEntry.deleteOne({ eventId: event._id.toString(), queueToken: req.body.queueToken });
            await syncEventQueue(event);
        }

        res.json({ success: true, message: "Pembelian berhasil!", ticketCode: kumpulanKodeTiket[0], sisaSaldo: user.saldo });
    } catch (error) { res.status(500).json({ success: false, message: error.message }); }
});

// ==========================================
// 🔍 API RADAR: CEK STATUS MIDTRANS OTOMATIS
// ==========================================
app.get('/api/check-midtrans/:orderId', async (req, res) => {
    try {
        const statusResponse = await snap.transaction.status(req.params.orderId);
        res.json(statusResponse);
    } catch (error) {
        res.status(404).json({ error: "Transaksi belum dibayar atau tidak ditemukan" });
    }
});

// 2. Minta Token Midtrans (Jangan simpan Order dulu)
app.post('/api/payment-token', async (req, res) => {
    try {
        const { recaptchaToken, eventId, tickets, customerName, customerEmail, customerPhone, pajak = 0, diskon = 0 } = req.body; 
        
        if (!recaptchaToken) return res.status(400).json({ success: false, message: "Akses ditolak. Token reCAPTCHA kosong!" });

        const CLOUDFLARE_SECRET_KEY = "0x4AAAAAAEvyKgbdx_OsoemObWsg22C9l1E"; 
        const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
        const cfRes = await fetch(verifyUrl, { 
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `secret=${CLOUDFLARE_SECRET_KEY}&response=${recaptchaToken}`
        });
        const cfData = await cfRes.json();
        if (!cfData.success) return res.status(400).json({ success: false, message: "Verifikasi Robot gagal! Sistem menolak transaksi." });
        
        const event = await Event.findById(eventId);
        if (!event) return res.status(404).json({ message: 'Event tidak ditemukan' });
        // ✅ OPSIONAL: Proteksi anti-checkout jika event sudah berakhir
await autoMarkEventEnded(event);
if (event.availableSeats === -1 || event.status === 'ended') {
    return res.status(400).json({ message: "Event sudah berakhir!" });
}
        // Proteksi Waiting Room (Anti-Bypass)
        if (event.waitingRoomEnabled) {
            const qToken = req.body.queueToken;
            const activeQ = qToken ? await QueueEntry.findOne({
                eventId: event._id.toString(),
                queueToken: qToken,
                status: 'active',
                expiresAt: { $gt: new Date() }
            }) : null;
            if (!activeQ) {
                return res.status(403).json({
                    success: false,
                    message: 'Sesi antrean tidak valid atau waktu belanja sudah habis. Silakan masuk antrean kembali.'
                });
            }
        }

        let subTotal = 0;
        let item_details = [];

const nowCheck = new Date();
        for (const t of tickets) {
            if (event.tickets && event.tickets.length > 0) {
                const dbTier = event.tickets.find(dt => dt.tierName === t.tierName);
                if (dbTier && dbTier.salesOpenDate && nowCheck < new Date(dbTier.salesOpenDate)) {
                    return res.status(400).json({ message: `Penjualan tiket ${t.tierName} belum dibuka!` });
                }
                if (dbTier && dbTier.salesEndDate && nowCheck > new Date(dbTier.salesEndDate)) {
                    return res.status(400).json({ message: `Penjualan tiket ${t.tierName} sudah berakhir!` });
                }
                if (dbTier && dbTier.accessCode) {
                    const inputCode = (t.accessCode || '').trim().toUpperCase();
                    const validCodes = dbTier.accessCode.split(',').map(c => c.trim().toUpperCase());
                    if (!validCodes.includes(inputCode)) {
                        return res.status(403).json({ message: `Akses Ditolak: Kode rahasia untuk ${t.tierName} salah!` });
                    }
                }
                // 👇 Taruh di sini (di luar blok accessCode)
                if (dbTier && dbTier.availableSeats < t.qty) {
                    return res.status(400).json({ message: `Stok tiket ${t.tierName} tidak mencukupi!` });
                    }
            }

            subTotal += (t.price * t.qty);
            item_details.push({ 
                id: `TIK-${t.tierName.substring(0, 15)}`, 
                price: t.price, 
                quantity: t.qty, 
                name: `${event.name.substring(0, 20)} - ${t.tierName}`.substring(0, 50) 
            });
        }

        const numPajak = parseInt(pajak) || 0;
        const numDiskon = parseInt(diskon) || 0;

        if (numPajak > 0) {
            item_details.push({ id: "TAX-CUSTOM", price: numPajak, quantity: 1, name: "Pajak Event" });
        }
        if (numDiskon > 0) {
            item_details.push({ id: "DISCOUNT-PROMO", price: -numDiskon, quantity: 1, name: "Diskon Promo" });
        }

        let gross_amount = subTotal + numPajak - numDiskon;
        if (gross_amount <= 0) return res.status(400).json({ message: 'Total harga tidak valid' });

        const orderId = `TICKET-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        let parameter = {
            transaction_details: { order_id: orderId, gross_amount: gross_amount },
            customer_details: { first_name: customerName, email: customerEmail, phone: customerPhone || "0800000000" },
            item_details: item_details
        };

        const token = await snap.createTransactionToken(parameter);
        res.json({ token, orderId });
    } catch (error) { 
        console.error("🚨 ERROR MIDTRANS:", error.message); 
        res.status(500).json({ message: 'Gagal membuat token pembayaran', detail: error.message }); 
    }
});

// 3. Simpan Tiket ke DB Jika Midtrans Berhasil (VALID)
app.post('/api/midtrans-success', async (req, res) => {
    try {
        const { eventId, customerName, customerEmail, orderId, buyerData, subTotal = 0, diskon = 0, pajak = 0, tickets } = req.body;
        
        const event = await Event.findById(eventId);
        if(!event) return res.status(404).json({ success: false, message: "Event tidak ditemukan" });

        let kumpulanKodeTiket = [];
        let totalQuantity = 0;

        for (const t of tickets) {
            totalQuantity += t.qty;

            for (let i = 0; i < t.qty; i++) {
                const randomStr = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
                const kodeUnik = `TIKET-${randomStr.toUpperCase()}`; 
                kumpulanKodeTiket.push(kodeUnik); 

                const newOrder = new Order({
                    ticketCode: kodeUnik,
                    eventId: eventId,
                    price: t.price, 
                    tierName: t.tierName || 'General',
                    quantity: 1, 
                    customerName: customerName,
                    email: customerEmail,
                    phone: buyerData ? buyerData.phone : undefined,
                    nik: buyerData ? (buyerData.nik || "") : "",
                    birthDate: buyerData ? (buyerData.birthDate || "") : "",
                    gender: buyerData ? (buyerData.gender || "") : "",
                    status: 'valid',
                    paymentMethod: 'MIDTRANS', 
                    orderIdMidtrans: orderId
                });
                await newOrder.save();
            }

            event.availableSeats -= t.qty; 
            const tierIndex = event.tickets.findIndex(dt => dt.tierName === t.tierName);
            if (tierIndex !== -1) {
                event.tickets[tierIndex].availableSeats -= t.qty; 
            }
        }
        await event.save();

        let totalPaid = (parseInt(subTotal) - parseInt(diskon)) + parseInt(pajak);

        await sendTicketEmail(customerEmail, {
            customerName: customerName,
            nik: buyerData ? buyerData.nik : "",
            birthDate: buyerData ? buyerData.birthDate : "",
            gender: buyerData ? buyerData.gender : "",
            eventName: event.name,
            eventImage: event.image,
            organizer: event.organizer, 
            tierName: tickets.map(t => `${t.tierName} (${t.qty}x)`).join(', '),
            location: event.location || 'TBA',
            eventDate: event.date ? new Date(event.date).toLocaleDateString('id-ID') : 'TBA',
            eventDateRaw: event.date,          
            eventEndDateRaw: event.endDate,    
            eventTime: (event.startTime && event.endTime) ? `${event.startTime} - ${event.endTime} WIB` : (event.startTime || 'TBA'), 
            ticketCodes: kumpulanKodeTiket, 
            secretData: event.secretData,
            qty: totalQuantity,
            subTotal: parseInt(subTotal) || 0, 
            discount: parseInt(diskon) || 0, 
            tax: parseInt(pajak) || 0,
            totalPaid: totalPaid 
        });

        // Bebaskan slot Waiting Room agar antrean berikutnya langsung masuk
        if (req.body.queueToken) {
            await QueueEntry.deleteOne({ eventId: event._id.toString(), queueToken: req.body.queueToken });
            await syncEventQueue(event);
        }

        res.json({ success: true, ticketCode: kumpulanKodeTiket[0] });
    } catch (error) { 
        res.status(500).json({ success: false, message: error.message }); 
    }
});

// ==========================================
// 🔔 WEBHOOK MIDTRANS 
// ==========================================
app.post('/api/payment-notification', async (req, res) => {
    try {
        const statusResponse = await snap.transaction.notification(req.body);
        let orderId = statusResponse.order_id;
        let transactionStatus = statusResponse.transaction_status;
        let fraudStatus = statusResponse.fraud_status;

        if (statusResponse.custom_field1 === "UPGRADE") {
            if (transactionStatus == 'capture' || transactionStatus == 'settlement'){
                const ticketId = statusResponse.custom_field2;
                const newTierName = statusResponse.custom_field3;

                const ticket = await Order.findById(ticketId);
                if(ticket) {
                    const event = await Event.findById(ticket.eventId);
                    const qty = ticket.quantity || 1; 
                    
                    const tierLama = event.tickets.find(t => t.tierName === ticket.tierName);
                    if (tierLama) tierLama.availableSeats += qty; 

                    const tierBaru = event.tickets.find(t => t.tierName === newTierName);
                    if (tierBaru) tierBaru.availableSeats -= qty; 

                    await event.save();

                    ticket.tierName = newTierName;
                    ticket.price = tierBaru.price * qty; 
                    await ticket.save();

                    await sendTicketEmail(ticket.email, {
                        customerName: ticket.customerName,
                        nik: ticket.nik || "",
                        birthDate: ticket.birthDate || "",
                        gender: ticket.gender || "",
                        eventName: event.name + " (UPGRADED)",
                        eventImage: event.image,
                        tierName: newTierName,
                        location: event.location || 'TBA',
                        eventDate: event.date ? new Date(event.date).toLocaleDateString('id-ID') : 'TBA',
                        eventDateRaw: event.date,
                        eventEndDateRaw: event.endDate,
                        ticketCode: ticket.ticketCode,
                        secretData: event.secretData
                    });
                }
            }
            return res.status(200).send('OK');
        }

        if (orderId.startsWith('TOPUP-')) {
            const topup = await Topup.findOne({ orderId: orderId });
            if (!topup) return res.status(404).json({ message: "Data Top Up tidak ditemukan" });

            if (transactionStatus == 'capture' || transactionStatus == 'settlement'){
                if (fraudStatus == 'accept' || !fraudStatus) {
                    if (topup.status !== 'success') {
                        topup.status = 'success'; await topup.save();
                        await User.findByIdAndUpdate(topup.userId, { $inc: { saldo: topup.amount } });
                    }
                }
            } else if (transactionStatus == 'cancel' || transactionStatus == 'deny' || transactionStatus == 'expire'){
                topup.status = 'failed'; await topup.save();
            }
        } 
        else {
            const order = await Order.findOne({ orderIdMidtrans: orderId });
            if (order) {
                if (transactionStatus == 'capture' || transactionStatus == 'settlement'){
                    if (fraudStatus == 'challenge') {
                        order.status = 'pending'; await order.save();
                    } else {
                        if(order.status !== 'valid') { order.status = 'valid'; await order.save(); }
                    }
                } 
                else if (transactionStatus == 'cancel' || transactionStatus == 'deny' || transactionStatus == 'expire'){
                    await Order.findOneAndDelete({ orderIdMidtrans: orderId });
                } 
            }
        }
        res.status(200).send('OK');
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/validate', async (req, res) => {
    try {
        const { ticketCode, eventId } = req.body;
        if (!ticketCode) return res.status(400).json({ valid: false, message: "KODE KOSONG", detail: "Harap masukkan kode tiket." });

        const ticket = await Order.findOne({ ticketCode: ticketCode.toUpperCase() }).populate('eventId');
        if (!ticket) return res.json({ valid: false, message: "TIKET TIDAK DITEMUKAN", detail: "Kode tiket tidak terdaftar di sistem kami." });
        
        if (eventId && ticket.eventId && ticket.eventId._id.toString() !== eventId) {
            return res.json({ 
                valid: false, 
                message: "SALAH EVENT / GATE", 
                detail: `Tiket ini untuk event: ${ticket.eventId.name}, bukan untuk event di gate ini!` 
            });
        }

        const now = new Date();
        const resetTime = new Date(now.getTime() - (5 * 60 * 60 * 1000));
        const todayStr = resetTime.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); 

        const tierNameLower = (ticket.tierName || '').toLowerCase();
        const specificDayMatch = tierNameLower.match(/day\s*([0-9]+)/);
        const multiDayMatch = tierNameLower.match(/([0-9]+)\s*day/); 

        if (ticket.eventId && ticket.eventId.date) {
            let allowedDateObj = new Date(ticket.eventId.date);
            let isDayX = false;
            let dayNum = 1;

            if (specificDayMatch) {
                dayNum = parseInt(specificDayMatch[1]);
                if (dayNum > 1) {
                    allowedDateObj.setDate(allowedDateObj.getDate() + (dayNum - 1));
                    isDayX = true;
                }
            }

            const allowedDateStr = allowedDateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

            if (todayStr < allowedDateStr) {
                return res.json({ 
                    valid: false, 
                    message: "BELUM WAKTUNYA", 
                    detail: `Sabar ya! Tiket kamu ini khusus untuk tanggal ${allowedDateObj.toLocaleDateString('id-ID')}. Belum bisa dipakai masuk hari ini.` 
                });
            }

            if (isDayX && todayStr > allowedDateStr) {
                return res.json({ 
                    valid: false, 
                    message: "KADALUARSA", 
                    detail: `Jadwal tiket Day ${dayNum} (${allowedDateObj.toLocaleDateString('id-ID')}) sudah terlewat.` 
                });
            }
        }

        const earlyTimeMatch = tierNameLower.match(/\(max\s*([0-2]?[0-9])[:.]([0-5][0-9])\)/i);
        if (earlyTimeMatch) {
            const maxHour = parseInt(earlyTimeMatch[1]);
            const maxMinute = parseInt(earlyTimeMatch[2]);

            const wibNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
            const currentTotalMinutes = (wibNow.getHours() * 60) + wibNow.getMinutes();
            const maxTotalMinutes = (maxHour * 60) + maxMinute;

            if (currentTotalMinutes > maxTotalMinutes) {
                const jamBatas = `${String(maxHour).padStart(2, '0')}:${String(maxMinute).padStart(2, '0')}`;
                return res.json({
                    valid: false,
                    message: "BATAS WAKTU LEWAT!",
                    detail: `Tiket "${ticket.tierName}" hanya berlaku untuk masuk sebelum pukul ${jamBatas} WIB.`
                });
            }
        }

        if (multiDayMatch) {
            const maxDays = parseInt(multiDayMatch[1]);
            
            if (!ticket.scanHistory) ticket.scanHistory = [];

            if (ticket.scanHistory.includes(todayStr)) {
                return res.json({ valid: false, message: "SUDAH CHECK-IN", detail: `Tiket ${ticket.tierName} ini sudah kamu pakai untuk hari ini. Silakan kembali besok!` });
            }

            if (ticket.status === 'used' || ticket.scanHistory.length >= maxDays) {
                return res.json({ valid: false, message: "TIKET HANGUS", detail: `Jatah ${maxDays} Hari untuk tiket ini sudah terpakai habis.` });
            }

            ticket.scanHistory.push(todayStr);

            if (ticket.scanHistory.length >= maxDays) {
                ticket.status = 'used';
            }
            await ticket.save();

            return res.json({ 
                valid: true, 
                data: { 
                    event: ticket.eventId ? ticket.eventId.name : "RCELLFEST", 
                    name: ticket.customerName,
                    info: `Berhasil Masuk! (Sisa Jatah: ${maxDays - ticket.scanHistory.length} Hari)`
                } 
            });
        } 
        else {
            if (ticket.status === 'used') {
                return res.json({ valid: false, message: "TIKET SUDAH DIPAKAI", detail: "Tiket ini sudah pernah di-scan sebelumnya. Akses ditolak!" });
            }
            
            ticket.status = 'used';
            if (!ticket.scanHistory) ticket.scanHistory = [];
            ticket.scanHistory.push(todayStr);
            await ticket.save();

            return res.json({ 
                valid: true, 
                data: { event: ticket.eventId ? ticket.eventId.name : "RCELLFEST", name: ticket.customerName } 
            });
        }

    } catch (error) { 
        res.status(500).json({ valid: false, message: "Sistem Error", detail: "Gagal memproses data." }); 
    }
});

app.post('/api/verify-ticket', async (req, res) => {
    try {
        const { ticketCode } = req.body;
        const ticket = await Order.findOne({ ticketCode: ticketCode.toUpperCase() }).populate('eventId');
        
        if (!ticket) return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan atau KODE PALSU!' });
        
        res.json({
            success: true,
            ticket: {
                code: ticket.ticketCode,
                customerName: ticket.customerName,
                eventName: ticket.eventId ? ticket.eventId.name : 'Event telah dihapus',
                tierName: ticket.tierName || 'General',
                quantity: ticket.quantity || 1,
                paymentMethod: ticket.paymentMethod,
                status: ticket.status,
                buyDate: ticket.createdAt
            }
        });
    } catch (error) { res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' }); }
});

app.post('/api/use-ticket', async (req, res) => {
    try {
        const { ticketCode } = req.body;
        const ticket = await Order.findOne({ ticketCode: ticketCode.toUpperCase() });
        
        if (!ticket) return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan!' });
        if (ticket.status === 'used') return res.status(400).json({ success: false, message: 'Tiket ini SUDAH DIPAKAI sebelumnya!' });

        ticket.status = 'used'; 
        await ticket.save();
        res.json({ success: true, message: 'Berhasil Check-In! Tiket hangus.' });
    } catch (error) { res.status(500).json({ success: false, message: 'Terjadi kesalahan.' }); }
});

// ==========================================
// 🔄 API KHUSUS UPGRADE TIKET (UPDATE QTY)
// ==========================================
app.post('/api/upgrade-ticket', async (req, res) => {
    try {
        const { ticketId, newTierName, userId } = req.body;

        const ticketLama = await Order.findById(ticketId);
        if (!ticketLama) return res.status(404).json({ message: 'Tiket tidak ditemukan' });

        const event = await Event.findById(ticketLama.eventId);
        if (!event) return res.status(404).json({ message: 'Event tidak ditemukan' });

        const tierBaru = event.tickets.find(t => t.tierName === newTierName);
        if (!tierBaru) return res.status(400).json({ message: 'Tier tujuan tidak valid' });

        const qty = ticketLama.quantity || 1;
        const unitPriceLama = Math.round(ticketLama.price / qty);

        if (tierBaru.availableSeats < qty) return res.status(400).json({ message: 'Stok tiket tujuan tidak cukup' });
        if (tierBaru.price <= unitPriceLama) return res.status(400).json({ message: 'Upgrade hanya ke tiket yang harganya lebih tinggi' });

        const selisihHarga = (tierBaru.price - unitPriceLama) * qty;
        const orderId = `UPG-${ticketId.substring(ticketId.length - 6)}-${Date.now()}`;

        const parameter = {
            transaction_details: { order_id: orderId, gross_amount: selisihHarga },
            customer_details: { first_name: ticketLama.customerName, email: ticketLama.email },
            custom_field1: "UPGRADE",
            custom_field2: ticketId,       
            custom_field3: newTierName     
        };

        const snapToken = await snap.createTransactionToken(parameter);
        res.json({ token: snapToken, orderId: orderId, selisihHarga });
    } catch (error) { res.status(500).json({ message: 'Kesalahan server saat upgrade' }); }
});

app.put('/api/user/update-name', async (req, res) => {
    try {
        const user = await User.findById(req.body.userId);
        user.username = req.body.newName; if(user.fullName) user.fullName = req.body.newName;
        await user.save(); res.json({ success: true });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

app.put('/api/user/change-password', async (req, res) => {
    try {
        const { userId, oldPassword, newPassword } = req.body;
        const user = await User.findById(userId);
        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) return res.status(400).json({ message: "Password lama salah!" });
        user.password = await bcrypt.hash(newPassword, 10); await user.save();
        res.json({ success: true });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// 🔥 ENDPOINT UPDATE AVATAR USER (AUTO-CLEAN SUPABASE) 🔥
// ==========================================
app.put('/api/user/update-avatar', proteksiApiInternal, async (req, res) => {
    try {
        const { userId, avatar } = req.body;

        if (!userId || !avatar) {
            return res.status(400).json({ success: false, message: "User ID dan Avatar URL wajib dikirim!" });
        }

        const oldUser = await User.findById(userId);
        if (!oldUser) {
            return res.status(404).json({ success: false, message: "User tidak ditemukan." });
        }

        if (oldUser.avatar && oldUser.avatar.includes('supabase.co')) {
            const oldFileName = oldUser.avatar.split('?')[0].split('/').pop();
            await supabase.storage.from('rcell-images').remove([oldFileName]);
        }

        oldUser.avatar = avatar;
        await oldUser.save();

        res.json({ success: true, message: "Foto profil berhasil diperbarui!", data: oldUser });

    } catch (error) {
        console.error("Error update avatar:", error);
        res.status(500).json({ success: false, message: "Terjadi kesalahan di server." });
    }
});

app.get('/api/maintenance', async (req, res) => {
    try {
        let config = await Config.findOne({ key: 'maintenance' });
        if (!config) { config = new Config({ key: 'maintenance', isActive: false }); await config.save(); }
        res.json(config);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/maintenance', async (req, res) => {
    try {
        let config = await Config.findOne({ key: 'maintenance' });
        if (!config) config = new Config({ key: 'maintenance', isActive: req.body.isActive }); else config.isActive = req.body.isActive;
        await config.save();
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- 1. CEK KODE PROMO SAAT CHECKOUT ---
app.post('/api/check-promo', async (req, res) => {
    try {
        const { code, eventId, tickets } = req.body; 
        const promo = await Promo.findOne({ code: code.toUpperCase() });

        if (!promo) return res.status(400).json({ valid: false, message: "Kode promo tidak valid atau tidak ditemukan." });
        if (promo.quota <= 0) return res.status(400).json({ valid: false, message: "Kuota promo sudah habis." });
        if (promo.eventId !== 'ALL' && promo.eventId !== eventId) return res.status(400).json({ valid: false, message: "Promo tidak berlaku untuk event ini." });

        if (promo.tierName !== 'ALL') {
            const isTierExist = tickets && tickets.some(t => t.tierName === promo.tierName);
            if (!isTierExist) return res.status(400).json({ valid: false, message: "Promo tidak berlaku untuk tipe tiket yang kamu pilih." });
        }

        const now = new Date();
        const wibTime = new Date(now.getTime() + (7 * 60 * 60 * 1000)); 
        const hariIni = wibTime.toISOString().split('T')[0]; 
        const jamIni = wibTime.toISOString().split('T')[1].substring(0, 5); 

        if (promo.validFrom && hariIni < promo.validFrom) return res.status(400).json({ valid: false, message: `Promo baru bisa digunakan pada tanggal ${promo.validFrom}.` });
        if (promo.validUntil && hariIni > promo.validUntil) return res.status(400).json({ valid: false, message: "Masa aktif promo sudah lewat/kadaluarsa." });
        if (promo.startTime && jamIni < promo.startTime) return res.status(400).json({ valid: false, message: `Promo baru aktif pukul ${promo.startTime} WIB.` });
        if (promo.endTime && jamIni > promo.endTime) return res.status(400).json({ valid: false, message: `Waktu promo telah berakhir pada pukul ${promo.endTime} WIB.` });
        
        let subTotal = 0;
        if (tickets && tickets.length > 0) {
            tickets.forEach(t => subTotal += (t.price * t.qty));
        }

        let potonganRupiah = 0;
        if (promo.type === 'persen') {
            potonganRupiah = (subTotal * promo.discount) / 100;
            if (promo.maxDiscount && potonganRupiah > promo.maxDiscount) {
                potonganRupiah = promo.maxDiscount;
            }
        } else {
            potonganRupiah = promo.discount;
        }

        res.json({ 
            valid: true, 
            discount: potonganRupiah,
            message: "Promo berhasil diterapkan!" 
        });

    } catch (error) {
        console.error("Error Cek Promo:", error);
        res.status(500).json({ valid: false, message: "Terjadi kesalahan server saat mengecek promo." });
    }
});

// --- 2. AMBIL DAFTAR PROMO UNTUK ADMIN ---
app.get('/api/promos', proteksiApiInternal, async (req, res) => {
    try { 
        const promos = await Promo.find().sort({ _id: -1 }); 
        res.json(promos); 
    } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

// --- 3. SIMPAN PROMO BARU ---
app.post('/api/promos', proteksiApiInternal, async (req, res) => {
    try {
        const { code, type, discount, maxDiscount, quota, eventId, eventName, tierName, validFrom, validUntil, startTime, endTime } = req.body;
        
        if (!validUntil) {
            return res.status(400).json({ 
                success: false, 
                message: "Gagal: Tanggal berakhir belum terkirim dari Form HTML!" 
            });
        }

        const expiresAt = new Date(validUntil + "T23:59:59");

        const newPromo = new Promo({ 
            code: code, 
            type: type || 'nominal',
            discount: discount, 
            maxDiscount: maxDiscount || null,
            quota: quota, 
            expiresAt: expiresAt, 
            eventId: eventId,      
            eventName: eventName,
            tierName: tierName || 'ALL',
            validFrom: validFrom,
            validUntil: validUntil,
            startTime: startTime || null,
            endTime: endTime || null
        });

        await newPromo.save();
        res.json({ success: true, message: 'Promo berhasil dibuat' });
    } catch (error) {
        console.error("Error Simpan Promo:", error.message);
        res.status(500).json({ success: false, message: error.message });
    }
});

// --- 4. HAPUS PROMO ---
app.delete('/api/promos/:id', proteksiApiInternal, async (req, res) => {
    try { 
        await Promo.findByIdAndDelete(req.params.id); 
        res.json({ success: true, message: "Promo dihapus!" }); 
    } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

// ==========================================
// ⏳ API MANAJEMEN RUNDOWN EVENT
// ==========================================
app.get('/api/rundown/:slug', proteksiApiInternal, async (req, res) => {
    try {
        const slug = req.params.slug.toLowerCase();
        const data = await Rundown.findOne({ slug });
        if (!data) return res.status(404).json({ success: false, message: "Rundown event tidak ditemukan!" });
        res.json({ success: true, data });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/api/rundowns', proteksiApiInternal, async (req, res) => {
    try {
        const filter = req.query.creatorId ? { creatorId: req.query.creatorId } : {};
        const list = await Rundown.find(filter).sort({ updatedAt: -1 });
        res.json({ success: true, data: list });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/api/rundowns', proteksiApiInternal, async (req, res) => {
    try {
        const { slug, eventName, eventDate, startDate, endDate, schedules, creatorId } = req.body;
        const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');

        const existing = await Rundown.findOne({ slug: cleanSlug });
        if (existing && creatorId && existing.creatorId !== creatorId && existing.creatorId !== 'admin-pusat') {
            return res.status(400).json({ success: false, message: "Nama link (slug) ini sudah dipakai event lain. Gunakan nama unik!" });
        }

        const updateData = { 
            slug: cleanSlug, 
            eventName, 
            eventDate, 
            startDate: startDate || '', 
            endDate: endDate || '', 
            schedules, 
            updatedAt: Date.now() 
        };
        if (creatorId) updateData.creatorId = creatorId;

        const updated = await Rundown.findOneAndUpdate(
            { slug: cleanSlug },
            updateData,
            { upsert: true, new: true }
        );
        res.json({ success: true, message: "Rundown berhasil disimpan!", data: updated });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/api/rundowns/:id', proteksiApiInternal, async (req, res) => {
    try {
        const rd = await Rundown.findById(req.params.id);
        if (rd && rd.schedules && rd.schedules.length > 0) {
            const filesToRemove = rd.schedules
                .filter(s => s.image && s.image.includes('supabase.co'))
                .map(s => s.image.split('?')[0].split('/').pop());
            
            if (filesToRemove.length > 0) {
                await supabase.storage.from('rcell-images').remove(filesToRemove);
            }
        }
        await Rundown.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Rundown beserta foto artis berhasil dihapus!" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
// 🔗 URL SHORTENER (REDIRECT & API CRUD)
// ==========================================
app.get('/s/:slug', async (req, res) => {
    try {
        await connectDB();
        const slug = req.params.slug.toLowerCase().trim();
        const link = await ShortLink.findOneAndUpdate(
            { slug },
            { $inc: { clicks: 1 } },
            { new: true }
        );

        if (!link) {
            return res.status(404).sendFile(path.join(process.cwd(), 'public', '404.html'));
        }
        return res.redirect(302, link.targetUrl);
    } catch (err) {
        console.error('Shortlink redirect error:', err);
        return res.redirect('/');
    }
});

app.get('/api/shortlinks', proteksiApiInternal, async (req, res) => {
    try {
        const filter = req.query.creatorId ? { creatorId: req.query.creatorId } : {};
        const list = await ShortLink.find(filter).sort({ createdAt: -1 });
        res.json({ success: true, data: list });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/api/shortlinks', proteksiApiInternal, async (req, res) => {
    try {
        let { slug, targetUrl, title, creatorId } = req.body;

        if (!targetUrl || !/^https?:\/\//i.test(targetUrl.trim())) {
            return res.status(400).json({ success: false, message: 'URL tujuan wajib diawali http:// atau https://' });
        }

        if (!slug || !slug.trim()) {
            slug = Math.random().toString(36).substring(2, 8);
        }

        const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-');
        if (!cleanSlug) {
            return res.status(400).json({ success: false, message: 'Nama link singkat tidak valid.' });
        }

        const exist = await ShortLink.findOne({ slug: cleanSlug });
        if (exist) {
            return res.status(400).json({ success: false, message: 'Nama link singkat sudah dipakai, gunakan nama lain.' });
        }

        const created = await ShortLink.create({
            slug: cleanSlug,
            targetUrl: targetUrl.trim(),
            title: (title || '').trim(),
            creatorId: creatorId || 'admin-pusat'
        });

        res.json({ success: true, message: 'Link singkat berhasil dibuat!', data: created });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/api/shortlinks/:id', proteksiApiInternal, async (req, res) => {
    try {
        await ShortLink.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Link singkat dihapus!' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
// ⏳ API WAITING ROOM (1 PINTU PER EVENT)
// ==========================================
app.post('/api/queue/join', async (req, res) => {
    try {
        const { eventId, queueToken } = req.body;
        if (!mongoose.Types.ObjectId.isValid(eventId)) {
            return res.status(400).json({ success: false, message: 'ID Event tidak valid.' });
        }

        const event = await Event.findById(eventId);
        if (!event) return res.status(404).json({ success: false, message: 'Event tidak ditemukan.' });

        if (!event.waitingRoomEnabled) {
            return res.json({ success: true, enabled: false, status: 'active' });
        }

        let entry = queueToken ? await QueueEntry.findOne({ eventId, queueToken }) : null;

        if (!entry) {
            const newToken = `Q-${Date.now()}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
            entry = await QueueEntry.create({
                eventId,
                queueToken: newToken,
                status: 'waiting',
                lastPingAt: new Date()
            });
        } else {
            entry.lastPingAt = new Date();
            await entry.save();
        }

        await syncEventQueue(event);
        entry = await QueueEntry.findById(entry._id);

        if (!entry) {
            return res.json({ success: true, enabled: true, status: 'expired' });
        }

        let position = 0;
        let totalWaiting = 0;
        if (entry.status === 'waiting') {
            position = await QueueEntry.countDocuments({
                eventId,
                status: 'waiting',
                joinedAt: { $lte: entry.joinedAt }
            });
            totalWaiting = await QueueEntry.countDocuments({ eventId, status: 'waiting' });
        }

        res.json({
            success: true,
            enabled: true,
            queueToken: entry.queueToken,
            status: entry.status,
            position,
            totalWaiting,
            expiresAt: entry.expiresAt,
            salesOpenDate: event.salesOpenDate || null,
            eventName: event.name,
            eventImage: event.image || ''
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/api/queue/complete', async (req, res) => {
    try {
        const { eventId, queueToken } = req.body;
        if (eventId && queueToken) {
            await QueueEntry.deleteOne({ eventId, queueToken });
            const event = await Event.findById(eventId);
            if (event) await syncEventQueue(event);
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false });
    }
});

app.post('/api/chat', async (req, res) => {
    try {
        const { message } = req.body;
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) return res.json({ reply: "Kunci AI belum ada di Vercel! 🔑" });

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: `Kamu adalah RCELL-Bot, asisten website tiket RCELLFEST. Jawab dengan sangat ramah, gaul, singkat, dan gunakan emoji. Pertanyaan user: ${message}` }] }]
            })
        });

        const data = await response.json();
        if (data.candidates && data.candidates[0].content) {
            res.json({ reply: data.candidates[0].content.parts[0].text });
        } else {
            res.json({ reply: "Duh, masih ada yang nyangkut kak: " + (data.error ? data.error.message : "Respon kosong.") });
        }
    } catch (error) { res.json({ reply: "Sinyal putus kak! 📶" }); }
});

// ==========================================
// 🛡️ API LAPORAN (Dilindungi Keycloak)
// ==========================================
app.get('/api/admin/reports', async (req, res) => {
    try {
        const totalUser = await User.countDocuments();
        const { start, end, limit } = req.query;
        const maxRows = parseInt(limit) || 10;

        const semuaOrders = await Order.find({ status: { $in: ['valid', 'used'] } }).sort({ _id: -1 }).populate('eventId');
        let orderTersaring = semuaOrders;
        
        if (start && end) {
            const startDate = new Date(start).getTime();
            const endDate = new Date(end);
            endDate.setHours(23, 59, 59, 999); 
            const endwaktu = endDate.getTime();
            orderTersaring = semuaOrders.filter(order => {
                const waktuAsli = order.createdAt ? new Date(order.createdAt).getTime() : order._id.getTimestamp().getTime();
                return waktuAsli >= startDate && waktuAsli <= endwaktu;
            });
        }

        let totalPendapatan = 0;
        let totalTiket = 0;
        orderTersaring.forEach(order => {
            totalPendapatan += (order.price || 0); 
            totalTiket += (order.quantity || 1);
        });

        const transaksiTerbaru = orderTersaring.slice(0, maxRows).map(order => {
            let namaEvent = "Event RCELLFEST";
            if (order.eventId && order.eventId.name) namaEvent = order.eventId.name;
            else if (order.eventName) namaEvent = order.eventName;

            let metodeAsli = 'MIDTRANS';
            if (order.paymentMethod) {
                metodeAsli = order.paymentMethod.toUpperCase();
            } else if (order.orderIdMidtrans && order.orderIdMidtrans.includes('SALDO')) {
                metodeAsli = 'SALDO';
            }

            return {
                date: order.createdAt || order.date || order._id.getTimestamp(),
                ticketCode: order.ticketCode || '-',
                customerName: order.customerName || '-',
                eventName: namaEvent,
                paymentMethod: metodeAsli, 
                price: order.price || 0,
                tierName: order.tierName || 'GENERAL',
                location: order.eventId ? order.eventId.location : 'Lokasi TBA'
            };
        });

        const chartData = {};
        const hariIni = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(hariIni);
            d.setDate(d.getDate() - i);
            const tglString = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
            chartData[tglString] = 0; 
        }

        semuaOrders.forEach(order => {
            const waktuAsli = order.createdAt || order.date || order._id.getTimestamp();
            const orderDate = new Date(waktuAsli);
            const tglString = orderDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
            if (chartData[tglString] !== undefined) {
                chartData[tglString] += (order.price || 0);
            }
        });

        res.json({
            success: true,
            totalPendapatan, totalTiket, totalUser, transaksiTerbaru,
            chartLabels: Object.keys(chartData), 
            chartValues: Object.values(chartData) 
        });

    } catch (error) { res.status(500).json({ success: false, message: "Gagal mengambil data laporan backend." }); }
});

// ==========================================
// 🛡️ API DATA USERS (Dilindungi Keycloak)
// ==========================================
app.get('/api/admin/users', async (req, res) => {
    try {
        const users = await User.find({}, '-password').sort({ _id: -1 });
        res.json({ success: true, data: users });
    } catch (error) { res.status(500).json({ success: false, message: "Gagal mengambil data user." }); }
});

app.put('/api/admin/users/:id/role', async (req, res) => {
    try {
        const { role } = req.body;
        await User.findByIdAndUpdate(req.params.id, { role: role });
        res.json({ success: true, message: 'Jabatan berhasil diupdate' });
    } catch (error) { 
        res.status(500).json({ success: false, message: error.message }); 
    }
});

// ROUTE HANDLER TERAKHIR
app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not Found' });
    res.sendFile(path.join(process.cwd(), 'public', 'index.html'));
});

app.use((req, res) => {
    res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});

module.exports = app;

if (process.env.NODE_ENV !== 'production') {
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => console.log(`🚀 Server jalan di port ${PORT}`));
}
