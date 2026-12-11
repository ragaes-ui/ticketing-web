(async function() {
    try {
        const res = await fetch('/api/maintenance');
        const data = await res.json();
        const isAdmin = localStorage.getItem('adminToken');

        // Path sesuai nama file di folder public/ (spasi di-encode jadi %20)
        const maintGifUrl = '/Maintenance%20web.gif';

        if (data.isActive && !isAdmin) {
            const hasEndTime = Boolean(data.endTime);
            const endTimeMs = hasEndTime ? new Date(data.endTime).getTime() : null;

            document.documentElement.innerHTML = `
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Pemeliharaan Sistem | RCELLFEST</title>
                <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
                <style>
                    * { box-sizing: border-box; margin: 0; padding: 0; }
                    body {
                        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
                        background-color: #09090b;
                        color: #fafafa;
                        min-height: 100vh;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 20px;
                        overflow: hidden;
                        position: relative;
                    }
                    body::before {
                        content: '';
                        position: absolute;
                        inset: 0;
                        background-image: radial-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px);
                        background-size: 28px 28px;
                        pointer-events: none;
                    }
                    .maint-card {
                        position: relative;
                        z-index: 2;
                        width: 100%;
                        max-width: 460px;
                        background: #121215;
                        border: 1px solid #27272a;
                        border-radius: 16px;
                        padding: 36px 28px;
                        text-align: center;
                        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.5);
                        animation: fadeUp 0.5s ease-out forwards;
                    }
                    .brand {
                        font-weight: 800;
                        font-size: 1.05rem;
                        letter-spacing: -0.3px;
                        color: #fafafa;
                        margin-bottom: 20px;
                    }
                    .brand span { color: #3b82f6; }

                    /* Wadah putih agar GIF menyatu rapi */
                    .gif-wrapper {
                        width: 100%;
                        max-width: 280px;
                        margin: 0 auto 22px;
                        padding: 12px;
                        border-radius: 14px;
                        background: #ffffff;
                        overflow: hidden;
                        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.25);
                    }
                    .gif-wrapper img {
                        width: 100%;
                        height: auto;
                        display: block;
                        object-fit: contain;
                    }

                    .status-pill {
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        background: rgba(245, 158, 11, 0.1);
                        border: 1px solid rgba(245, 158, 11, 0.25);
                        color: #fbbf24;
                        font-size: 0.74rem;
                        font-weight: 700;
                        letter-spacing: 0.4px;
                        text-transform: uppercase;
                        padding: 5px 12px;
                        border-radius: 999px;
                        margin-bottom: 14px;
                    }
                    .pulse-dot {
                        width: 8px;
                        height: 8px;
                        border-radius: 50%;
                        background: #f59e0b;
                        animation: pulseGlow 1.6s infinite;
                    }

                    h1 {
                        font-size: 1.4rem;
                        font-weight: 800;
                        letter-spacing: -0.4px;
                        margin-bottom: 10px;
                        color: #ffffff;
                    }
                    p {
                        font-size: 0.88rem;
                        line-height: 1.65;
                        color: #a1a1aa;
                        margin-bottom: 22px;
                    }

                    .countdown-box {
                        background: #18181b;
                        border: 1px solid #27272a;
                        border-radius: 10px;
                        padding: 12px 16px;
                        margin-bottom: 20px;
                    }
                    .countdown-label {
                        font-size: 0.72rem;
                        color: #a1a1aa;
                        text-transform: uppercase;
                        letter-spacing: 0.6px;
                        font-weight: 600;
                        margin-bottom: 4px;
                    }
                    .countdown-time {
                        font-size: 1.3rem;
                        font-weight: 800;
                        color: #60a5fa;
                        font-family: monospace;
                        letter-spacing: 1.5px;
                    }

                    .btn-refresh {
                        width: 100%;
                        background: #ffffff;
                        color: #09090b;
                        border: none;
                        padding: 12px 20px;
                        border-radius: 10px;
                        font-family: inherit;
                        font-size: 0.88rem;
                        font-weight: 700;
                        cursor: pointer;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        gap: 8px;
                        transition: opacity 0.2s ease, transform 0.15s ease;
                    }
                    .btn-refresh:hover { opacity: 0.92; }
                    .btn-refresh:active { transform: scale(0.98); }
                    .btn-refresh svg { width: 16px; height: 16px; }
                    .foot-note { margin-top: 20px; font-size: 0.74rem; color: #71717a; }

                    @keyframes pulseGlow {
                        0% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.7); }
                        70% { box-shadow: 0 0 0 8px rgba(245, 158, 11, 0); }
                        100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
                    }
                    @keyframes fadeUp {
                        from { opacity: 0; transform: translateY(14px); }
                        to { opacity: 1; transform: translateY(0); }
                    }
                </style>
            </head>
            <body>
                <div class="maint-card">
                    <div class="brand">RCELLFEST <span>Tix</span></div>

                    <div class="gif-wrapper">
                        <img src="${maintGifUrl}" alt="Sedang Dalam Pemeliharaan">
                    </div>

                    <div class="status-pill">
                        <span class="pulse-dot"></span>
                        <span>System Maintenance</span>
                    </div>

                    <h1>Sedang Dalam Pemeliharaan</h1>
                    <p>Kami sedang melakukan peningkatan sistem agar pengalaman pemesanan tiket lebih cepat dan stabil. Silakan kembali beberapa saat lagi.</p>

                    ${hasEndTime ? `
                        <div class="countdown-box">
                            <div class="countdown-label">Estimasi Selesai Dalam</div>
                            <div class="countdown-time" id="maintCountdown">Menghitung...</div>
                        </div>
                    ` : ''}

                    <button onclick="location.reload()" class="btn-refresh">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="23 4 23 10 17 10"></polyline>
                            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                        </svg>
                        <span>Muat Ulang Halaman</span>
                    </button>

                    <div class="foot-note">&copy; 2025-2026 RCELLFEST ID</div>
                </div>
            </body>`;

            if (endTimeMs) {
                const timer = setInterval(() => {
                    const diff = endTimeMs - Date.now();
                    const el = document.getElementById('maintCountdown');
                    if (diff <= 0) {
                        clearInterval(timer);
                        if (el) el.innerText = '00:00:00';
                        location.reload();
                        return;
                    }
                    const h = Math.floor(diff / 3600000);
                    const m = Math.floor((diff % 3600000) / 60000);
                    const s = Math.floor((diff % 60000) / 1000);
                    if (el) el.innerText = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
                }, 1000);
            }
        }
    } catch (err) {}
})();
