const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
    // Nama Event / Produk (Misal: Konser Noah / Netflix Premium)
    name: { 
        type: String, 
        required: true 
    },
    
    // Tanggal Event / Masa Aktif Akun
    date: { 
        type: Date, 
        required: true 
    },
    // 👇 TAMBAHKAN BARIS INI (Tanggal Selesai) 👇
    endDate: { 
        type: Date, 
        default: null 
    },
    // 👆 -------------------------------------- 👆
    // 🔥 TAMBAHAN BARU: JAM EVENT 🔥
    startTime: {
        type: String, // Tipe String untuk menyimpan format "HH:mm" (cth: "19:00")
        default: ""
    },
    endTime: {
        type: String, 
        default: ""
    },
    salesOpenDate: { 
        type: Date, 
        default: null 
    },
    salesEndDate: { type: Date, default: null }, //
    // -----------------------------
    
    // Harga (Rupiah)
    price: { 
        type: Number, 
        required: true 
    },
    // 👇 TAMBAHAN UNTUK PAJAK CUSTOM 👇
    taxRate: { 
        type: Number, 
        default: 0 
    },
    
    // Total Stok Awal
    totalCapacity: { 
        type: Number, 
        required: true 
    },
    
    // Sisa Stok (Akan berkurang otomatis saat dibeli)
    availableSeats: { 
        type: Number, 
        required: true 
    },
    
    // DESKRIPSI (FIELD KUNCI):
    // 1. Jika Konser: Isi info acara biasa.
    // 2. Jika Streaming: Isi EMAIL & PASSWORD (Server akan otomatis menyensor ini di halaman depan).
    description: { 
        type: String, 
        default: "" 
    },
    // 🔥 TAMBAHAN BARU: DATA RAHASIA (STREAMING) 🔥
    // Berisi Email & Password yang HANYA muncul setelah user bayar
    secretData: {
        type: String,
        default: ""
    },
    // Kategori: 'Konser', 'Olahraga', 'Workshop', 'Streaming'
    category: { 
        type: String, 
        default: 'General' 
    },
    organizer: {
        type: String,
        default: ""
    },
    // 👇 --- TAMBAHAN BARU: LOGO & MEDIA SOSIAL PENYELENGGARA (EO) --- 👇
    organizerLogo: {
        type: String,
        default: ""
    },
    whatsapp: {
        type: String,
        default: ""
    },
    instagram: {
        type: String,
        default: ""
    },
    tiktok: {
        type: String,
        default: ""
    },
    youtube: {
        type: String,
        default: ""
    },
    website: {
        type: String,
        default: ""
    },
    // 👆 ------------------------------------------------------------- 👆
    
    // Lokasi: Nama Gedung (Event) atau Platform (Streaming)
    location: { 
        type: String, 
        default: 'TBA' 
    }, 
    mapsUrl: {
        type: String,
        default: ""
    },// 👈 TAMBAHKAN BARIS INI
      // --- TAMBAHAN BARU ---
    image: { 
        type: String, 
        default: "" 
    },
    // 👇 --- TAMBAHAN BARU UNTUK POSTER LINE UP ARTIS --- 👇
    lineupImages: {
        type: [String], // Array karena posternya bisa lebih dari satu
        default: []
    },
    // 👆 ------------------------------------------------ 👆
    // 👇 --- TAMBAHAN BARU UNTUK TIPE TIKET (TIERING) --- 👇
    // Array ini akan menyimpan macam-macam jenis tiket di dalam 1 event
    tickets: [{
        tierName: { type: String, required: true },      // Contoh: "Presale 1", "VIP", atau "Sharing 1 Bulan"
        price: { type: Number, required: true },         // Harga spesifik untuk kategori ini
        totalSeats: { type: Number, required: true },    // Kuota khusus kategori ini
        availableSeats: { type: Number, required: true }, // Sisa tiket kategori ini
        minQty: { type: Number, default: 1 },
        salesOpenDate: { type: Date, default: null },
        salesEndDate: { type: Date, default: null },     // <--- TAMBAHKAN DI SINI
        isLocked: { type: Boolean, default: false }, // Penanda tiket digembok
        accessCode: { type: String, default: "" },    // Kode rahasianya
        description: { type: String, default: '' } // <-- TAMBAHKAN INI
    }],
    // ----------------------------------------------------
    isPinned: { type: Boolean, default: false },
    // 👇 --- TAMBAHAN UNTUK FITUR MULTI-TENANT (CREATOR / EO) --- 👇
    creatorId: { 
        type: String, 
        default: 'admin-pusat' // Jika admin utama yang buat, defaultnya ini
    },
    status: {
        type: String,
        default: 'active'
    },
    // 👆 -------------------------------------------------------- 👆
    // 👇 --- TAMBAHAN WAITING ROOM (ANTREAN 1 PINTU) --- 👇
    waitingRoomEnabled: {
        type: Boolean,
        default: false
    },
    waitingRoomMaxActive: {
        type: Number,
        default: 50
    },
    waitingRoomSessionMinutes: {
        type: Number,
        default: 5
    }
    // 👆 ------------------------------------------------ 👆
    // ---------------------------
    
}, { timestamps: true });

module.exports = mongoose.model('Event', eventSchema);
