(async function() {
    try {
        const res = await fetch('/api/maintenance');
        const data = await res.json();
        const isAdmin = localStorage.getItem('adminToken');
        if (data.isActive && !isAdmin) {
            document.documentElement.innerHTML = `
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Pemeliharaan Sistem | RCELLFEST</title>
                <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
                <style>
                    * { box-sizing: border-box; margin: 0; padding: 0; }
                    body { font-family: 'Plus Jakarta Sans', sans-serif; background-color: #09090b; color: #fafafa; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; overflow: hidden; position: relative; }
                    body::before { content: ''; position: absolute; inset: 0; background-image: radial-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px); background-size: 28px 28px; pointer-events: none; }
                    .maint-card { position: relative; z-index: 2; width: 100%; max-width: 460px; background: #121215; border: 1px solid #27272a; border-radius: 16px; padding: 40px 32px; text-align: center; box-shadow: 0 24px 48px rgba(0, 0, 0, 0.5); animation: fadeUp 0.5s ease-out forwards; }
                    .brand { font-weight: 800; font-size: 1.05rem; letter-spacing: -0.3px; color: #fafafa; margin-bottom: 24px; }
                    .brand span { color: #3b82f6; }
                    .gear-stage { position: relative; width: 104px; height: 86px; margin: 0 auto 24px; }
                    .gear-lg { position: absolute; top: 2px; left: 6px; width: 64px; height: 64px; color: #3b82f6; animation: spinCW 6s linear infinite; }
                    .gear-sm { position: absolute; bottom: 2px; right: 8px; width: 42px; height: 42px; color: #a1a1aa; animation: spinCCW 4s linear infinite; }
                    .status-pill { display: inline-flex; align-items: center; gap: 8px; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.25); color: #fbbf24; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; padding: 5px 12px; border-radius: 999px; margin-bottom: 16px; }
                    .pulse-dot { width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; animation: pulseGlow 1.6s infinite; }
                    h1 { font-size: 1.45rem; font-weight: 800; letter-spacing: -0.4px; margin-bottom: 10px; color: #ffffff; }
                    p { font-size: 0.9rem; line-height: 1.65; color: #a1a1aa; margin-bottom: 24px; }
                    .progress-track { width: 100%; height: 5px; background: #27272a; border-radius: 999px; overflow: hidden; margin-bottom: 26px; }
                    .progress-fill { width: 42%; height: 100%; background: linear-gradient(90deg, #1d4ed8, #60a5fa); border-radius: 999px; animation: slideBar 1.8s ease-in-out infinite; }
                    .btn-refresh { width: 100%; background: #ffffff; color: #09090b; border: none; padding: 12px 20px; border-radius: 10px; font-family: inherit; font-size: 0.88rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: opacity 0.2s ease, transform 0.15s ease; }
                    .btn-refresh:hover { opacity: 0.92; }
                    .btn-refresh:active { transform: scale(0.98); }
                    .btn-refresh svg { width: 16px; height: 16px; }
                    .foot-note { margin-top: 22px; font-size: 0.74rem; color: #71717a; }
                    @keyframes spinCW { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                    @keyframes spinCCW { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
                    @keyframes pulseGlow { 0% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.7); } 70% { box-shadow: 0 0 0 8px rgba(245, 158, 11, 0); } 100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); } }
                    @keyframes slideBar { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }
                    @keyframes fadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
                </style>
            </head>
            <body>
                <div class="maint-card">
                    <div class="brand">RCELLFEST <span>Tix</span></div>
                    <div class="gear-stage" aria-hidden="true">
                        <svg class="gear-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                        <svg class="gear-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                    </div>
                    <div class="status-pill"><span class="pulse-dot"></span><span>System Maintenance</span></div>
                    <h1>Sedang Dalam Pemeliharaan</h1>
                    <p>Kami sedang melakukan peningkatan sistem agar pengalaman pemesanan tiket lebih cepat dan stabil. Silakan kembali beberapa saat lagi.</p>
                    <div class="progress-track"><div class="progress-fill"></div></div>
                    <button onclick="location.reload()" class="btn-refresh">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        <span>Muat Ulang Halaman</span>
                    </button>
                    <div class="foot-note">&copy; 2025-2026 RCELLFEST ID</div>
                </div>
            </body>`;
        }
    } catch (err) {}
})();
