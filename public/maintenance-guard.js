(async function() {
    try {
        const res = await fetch('/api/maintenance');
        const data = await res.json();
        const isAdmin = localStorage.getItem('adminToken');

        // Path sesuai nama file di folder public/
        const maintGifUrl = '/maintenance-web.gif';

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
                    html, body {
                        width: 100%;
                        min-height: 100vh;
                        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
                        background-color: #ffffff;
                        color: #111827;
                        -webkit-font-smoothing: antialiased;
                    }

                    .page-shell {
                        min-height: 100vh;
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between;
                    }

                    /* HEADER FULL WIDTH */
                    .top-header {
                        width: 100%;
                        border-bottom: 1px solid #f3f4f6;
                        padding: 18px 32px;
                    }
                    .header-inner {
                        max-width: 1180px;
                        margin: 0 auto;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                    }
                    .brand {
                        display: inline-flex;
                        align-items: center;
                        gap: 10px;
                        font-weight: 800;
                        font-size: 1.2rem;
                        letter-spacing: -0.4px;
                        color: #111827;
                        text-decoration: none;
                    }
                    .brand img {
                        width: 30px;
                        height: 30px;
                        object-fit: contain;
                    }
                    .brand span { color: #1d4ed8; }

                    .status-pill {
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        background: #fffbeb;
                        border: 1px solid #fde68a;
                        color: #b45309;
                        font-size: 0.76rem;
                        font-weight: 700;
                        letter-spacing: 0.3px;
                        padding: 6px 14px;
                        border-radius: 999px;
                    }
                    .pulse-dot {
                        width: 8px;
                        height: 8px;
                        border-radius: 50%;
                        background: #f59e0b;
                        animation: pulseGlow 1.6s infinite;
                    }

                    /* KONTEN UTAMA FULL SCREEN (2 KOLOM DI DESKTOP) */
                    .main-stage {
                        flex: 1;
                        width: 100%;
                        max-width: 1180px;
                        margin: 0 auto;
                        padding: 48px 32px;
                        display: grid;
                        grid-template-columns: 1fr 1.15fr;
                        align-items: center;
                        gap: 48px;
                    }

                    .text-col {
                        animation: fadeUp 0.45s ease-out forwards;
                    }
                    .eyebrow {
                        display: inline-block;
                        font-size: 0.78rem;
                        font-weight: 700;
                        text-transform: uppercase;
                        letter-spacing: 1px;
                        color: #1d4ed8;
                        margin-bottom: 12px;
                    }
                    h1 {
                        font-size: 2.75rem;
                        font-weight: 800;
                        line-height: 1.16;
                        letter-spacing: -1px;
                        color: #111827;
                        margin-bottom: 16px;
                    }
                    .desc {
                        font-size: 1.02rem;
                        line-height: 1.7;
                        color: #4b5563;
                        margin-bottom: 28px;
                        max-width: 500px;
                    }

                    /* COUNTDOWN JIKA DIJADWALKAN */
                    .countdown-box {
                        display: inline-flex;
                        flex-direction: column;
                        background: #f9fafb;
                        border: 1px solid #e5e7eb;
                        border-radius: 12px;
                        padding: 14px 20px;
                        margin-bottom: 28px;
                        min-width: 240px;
                    }
                    .countdown-label {
                        font-size: 0.72rem;
                        color: #6b7280;
                        text-transform: uppercase;
                        letter-spacing: 0.6px;
                        font-weight: 700;
                        margin-bottom: 4px;
                    }
                    .countdown-time {
                        font-size: 1.6rem;
                        font-weight: 800;
                        color: #1d4ed8;
                        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                        letter-spacing: 1.5px;
                    }

                    .action-group {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: center;
                        gap: 12px;
                    }
                    .btn-refresh {
                        background: #1d4ed8;
                        color: #ffffff;
                        border: none;
                        padding: 13px 26px;
                        border-radius: 10px;
                        font-family: inherit;
                        font-size: 0.92rem;
                        font-weight: 600;
                        cursor: pointer;
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        transition: background-color 0.15s ease, transform 0.15s ease;
                    }
                    .btn-refresh:hover { background: #1e40af; }
                    .btn-refresh:active { transform: scale(0.98); }
                    .btn-refresh svg { width: 17px; height: 17px; }

                    .btn-contact {
                        background: #ffffff;
                        color: #374151;
                        border: 1px solid #d1d5db;
                        padding: 12px 22px;
                        border-radius: 10px;
                        font-size: 0.92rem;
                        font-weight: 600;
                        text-decoration: none;
                        transition: background-color 0.15s ease, border-color 0.15s ease;
                    }
                    .btn-contact:hover {
                        background: #f9fafb;
                        border-color: #9ca3af;
                        color: #111827;
                    }

                    /* KOLOM KANAN: GIF BESAR MENYATU TANPA KOTAK */
                    .visual-col {
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        animation: fadeUp 0.55s ease-out forwards;
                    }
                    .visual-col img {
                        width: 100%;
                        max-width: 560px;
                        height: auto;
                        display: block;
                        object-fit: contain;
                    }

                    /* FOOTER FULL WIDTH */
                    .bottom-footer {
                        width: 100%;
                        border-top: 1px solid #f3f4f6;
                        padding: 18px 32px;
                    }
                    .footer-inner {
                        max-width: 1180px;
                        margin: 0 auto;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 10px;
                        font-size: 0.8rem;
                        color: #6b7280;
                    }

                    @keyframes pulseGlow {
                        0% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.7); }
                        70% { box-shadow: 0 0 0 8px rgba(245, 158, 11, 0); }
                        100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
                    }
                    @keyframes fadeUp {
                        from { opacity: 0; transform: translateY(12px); }
                        to { opacity: 1; transform: translateY(0); }
                    }

                    /* RESPONSIVE MOBILE & TABLET */
                    @media (max-width: 900px) {
                        .top-header, .bottom-footer { padding: 16px 20px; }
                        .main-stage {
                            grid-template-columns: 1fr;
                            padding: 28px 20px 40px;
                            gap: 28px;
                            text-align: center;
                        }
                        .visual-col { order: -1; }
                        .visual-col img { max-width: 360px; }
                        h1 { font-size: 1.9rem; }
                        .desc { margin: 0 auto 24px; font-size: 0.94rem; }
                        .action-group { justify-content: center; }
                        .btn-refresh, .btn-contact { width: 100%; justify-content: center; }
                        .footer-inner { justify-content: center; text-align: center; }
                    }
                </style>
            </head>
            <body>
                <div class="page-shell">
                    <header class="top-header">
                        <div class="header-inner">
                            <div class="brand">
                                <img src="https://cdn.phototourl.com/member/2026-11-01-05bda4e2-c68d-493e-ba4c-e689b9408d60.png" alt="Logo RCELLFEST">
                                <div>RCELLFEST <span>Tix</span></div>
                            </div>
                            <div class="status-pill">
                                <span class="pulse-dot"></span>
                                <span>Pemeliharaan Rutin</span>
                            </div>
                        </div>
                    </header>

                    <main class="main-stage">
                        <div class="text-col">
                            <span class="eyebrow">System Maintenance</span>
                            <h1>Website Sedang Dalam Pemeliharaan</h1>
                            <p class="desc">
                                Tim kami sedang melakukan pembaruan dan optimasi server agar proses pemesanan tiket tetap cepat, aman, dan stabil. Silakan kembali beberapa saat lagi.
                            </p>

                            ${hasEndTime ? `
                                <div class="countdown-box">
                                    <div class="countdown-label">Estimasi Selesai Dalam</div>
                                    <div class="countdown-time" id="maintCountdown">Menghitung...</div>
                                </div>
                            ` : ''}

                            <div class="action-group">
                                <button onclick="location.reload()" class="btn-refresh">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                        <polyline points="23 4 23 10 17 10"></polyline>
                                        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                                    </svg>
                                    <span>Muat Ulang Halaman</span>
                                </button>
                                <a href="https://www.instagram.com/ragaes_15" target="_blank" class="btn-contact">
                                    Info Terbaru di Instagram
                                </a>
                            </div>
                        </div>

                        <div class="visual-col">
                            <img src="${maintGifUrl}" alt="Ilustrasi Pemeliharaan Website">
                        </div>
                    </main>

                    <footer class="bottom-footer">
                        <div class="footer-inner">
                            <span>&copy; 2025-2026 RCELLFEST ID. All rights reserved.</span>
                            <span>CV. RCELL NEW ERA</span>
                        </div>
                    </footer>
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
