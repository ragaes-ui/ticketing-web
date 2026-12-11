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
            const savedTheme = localStorage.getItem('theme') || 'dark';

            document.documentElement.setAttribute('data-theme', savedTheme);
            document.documentElement.innerHTML = `
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Pemeliharaan Sistem | RCELLFEST</title>
                <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
                <style>
                    :root {
                        --bg-body: #ffffff;
                        --bg-surface: #f9fafb;
                        --text-main: #111827;
                        --text-secondary: #4b5563;
                        --text-muted: #6b7280;
                        --border-color: #e5e7eb;
                        --border-subtle: #f3f4f6;
                        --primary: #1d4ed8;
                        --primary-hover: #1e40af;
                        --pill-bg: #fffbeb;
                        --pill-border: #fde68a;
                        --pill-text: #b45309;
                        --btn-sec-bg: #ffffff;
                        --btn-sec-border: #d1d5db;
                        --btn-sec-text: #374151;
                    }

                    [data-theme="dark"] {
                        --bg-body: #09090b;
                        --bg-surface: #121215;
                        --text-main: #fafafa;
                        --text-secondary: #a1a1aa;
                        --text-muted: #71717a;
                        --border-color: #27272a;
                        --border-subtle: #18181b;
                        --primary: #3b82f6;
                        --primary-hover: #2563eb;
                        --pill-bg: rgba(245, 158, 11, 0.1);
                        --pill-border: rgba(245, 158, 11, 0.28);
                        --pill-text: #fbbf24;
                        --btn-sec-bg: #121215;
                        --btn-sec-border: #27272a;
                        --btn-sec-text: #e4e4e7;
                    }

                    * { box-sizing: border-box; margin: 0; padding: 0; }
                    html, body {
                        width: 100%;
                        min-height: 100vh;
                        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
                        background-color: var(--bg-body);
                        color: var(--text-main);
                        transition: background-color 0.25s ease, color 0.25s ease;
                        -webkit-font-smoothing: antialiased;
                    }

                    .page-shell {
                        min-height: 100vh;
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between;
                    }

                    /* HEADER */
                    .top-header {
                        width: 100%;
                        border-bottom: 1px solid var(--border-subtle);
                        padding: 16px 32px;
                    }
                    .header-inner {
                        max-width: 1180px;
                        margin: 0 auto;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 12px;
                    }
                    .brand {
                        display: inline-flex;
                        align-items: center;
                        gap: 10px;
                        font-weight: 800;
                        font-size: 1.18rem;
                        letter-spacing: -0.4px;
                        color: var(--text-main);
                        text-decoration: none;
                    }
                    .brand img {
                        width: 28px;
                        height: 28px;
                        object-fit: contain;
                    }
                    .brand span { color: var(--primary); }

                    .header-actions {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                    }

                    .btn-theme {
                        width: 36px;
                        height: 36px;
                        border-radius: 50%;
                        border: 1px solid var(--border-color);
                        background: var(--bg-surface);
                        color: var(--text-main);
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        cursor: pointer;
                        transition: background-color 0.15s ease, border-color 0.15s ease;
                    }
                    .btn-theme:hover {
                        border-color: var(--primary);
                    }
                    .btn-theme svg {
                        width: 16px;
                        height: 16px;
                    }

                    .status-pill {
                        display: inline-flex;
                        align-items: center;
                        gap: 8px;
                        background: var(--pill-bg);
                        border: 1px solid var(--pill-border);
                        color: var(--pill-text);
                        font-size: 0.74rem;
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

                    /* KONTEN UTAMA FULL SCREEN */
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
                        color: var(--primary);
                        margin-bottom: 12px;
                    }
                    h1 {
                        font-size: 2.7rem;
                        font-weight: 800;
                        line-height: 1.16;
                        letter-spacing: -1px;
                        color: var(--text-main);
                        margin-bottom: 16px;
                    }
                    .desc {
                        font-size: 1rem;
                        line-height: 1.7;
                        color: var(--text-secondary);
                        margin-bottom: 28px;
                        max-width: 500px;
                    }

                    .countdown-box {
                        display: inline-flex;
                        flex-direction: column;
                        background: var(--bg-surface);
                        border: 1px solid var(--border-color);
                        border-radius: 12px;
                        padding: 14px 20px;
                        margin-bottom: 28px;
                        min-width: 240px;
                    }
                    .countdown-label {
                        font-size: 0.72rem;
                        color: var(--text-muted);
                        text-transform: uppercase;
                        letter-spacing: 0.6px;
                        font-weight: 700;
                        margin-bottom: 4px;
                    }
                    .countdown-time {
                        font-size: 1.6rem;
                        font-weight: 800;
                        color: var(--primary);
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
                        background: var(--primary);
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
                    .btn-refresh:hover { background: var(--primary-hover); }
                    .btn-refresh:active { transform: scale(0.98); }
                    .btn-refresh svg { width: 17px; height: 17px; }

                    .btn-contact {
                        background: var(--btn-sec-bg);
                        color: var(--btn-sec-text);
                        border: 1px solid var(--btn-sec-border);
                        padding: 12px 22px;
                        border-radius: 10px;
                        font-size: 0.92rem;
                        font-weight: 600;
                        text-decoration: none;
                        transition: background-color 0.15s ease, border-color 0.15s ease;
                    }
                    .btn-contact:hover {
                        border-color: var(--primary);
                        color: var(--text-main);
                    }

                    /* KOLOM KANAN: GIF */
                    .visual-col {
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        animation: fadeUp 0.55s ease-out forwards;
                    }
                    .gif-frame {
                        width: 100%;
                        max-width: 540px;
                        border-radius: 20px;
                        transition: background-color 0.25s ease, padding 0.25s ease, box-shadow 0.25s ease;
                    }
                    [data-theme="dark"] .gif-frame {
                        background: #f4f4f5;
                        padding: 18px;
                        border: 1px solid #27272a;
                        box-shadow: 0 20px 44px rgba(0, 0, 0, 0.55);
                    }
                    .gif-frame img {
                        width: 100%;
                        height: auto;
                        display: block;
                        object-fit: contain;
                        border-radius: 12px;
                    }
                    [data-theme="dark"] .gif-frame img {
                        filter: brightness(0.95);
                    }

                    /* FOOTER */
                    .bottom-footer {
                        width: 100%;
                        border-top: 1px solid var(--border-subtle);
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
                        color: var(--text-muted);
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

                    @media (max-width: 900px) {
                        .top-header, .bottom-footer { padding: 14px 18px; }
                        .status-pill span:last-child { display: none; }
                        .main-stage {
                            grid-template-columns: 1fr;
                            padding: 24px 18px 36px;
                            gap: 24px;
                            text-align: center;
                        }
                        .visual-col { order: -1; }
                        .gif-frame { max-width: 340px; }
                        h1 { font-size: 1.85rem; }
                        .desc { margin: 0 auto 22px; font-size: 0.92rem; }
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
                            <div class="header-actions">
                                <button type="button" id="maintThemeBtn" class="btn-theme" title="Ganti Mode Gelap / Terang" aria-label="Ganti Tema"></button>
                                <div class="status-pill">
                                    <span class="pulse-dot"></span>
                                    <span>Pemeliharaan Rutin</span>
                                </div>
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
                            <div class="gif-frame">
                                <img src="${maintGifUrl}" alt="Ilustrasi Pemeliharaan Website">
                            </div>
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

            const sunSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
            const moonSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

            const themeBtn = document.getElementById('maintThemeBtn');
            const applyMaintTheme = (t) => {
                document.documentElement.setAttribute('data-theme', t);
                localStorage.setItem('theme', t);
                if (themeBtn) themeBtn.innerHTML = t === 'dark' ? sunSvg : moonSvg;
            };

            applyMaintTheme(savedTheme);
            if (themeBtn) {
                themeBtn.addEventListener('click', () => {
                    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
                    applyMaintTheme(next);
                });
            }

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
