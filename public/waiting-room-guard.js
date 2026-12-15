window.checkWaitingRoomAccess = async function(eventId) {
    if (!eventId) return true;
    const storageKey = `rc_queue_${eventId}`;
    const savedToken = localStorage.getItem(storageKey) || '';

    try {
        const res = await fetch('/api/queue/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId, queueToken: savedToken })
        });
        const data = await res.json();

        if (!data.success || !data.enabled) return true;

        if (data.status !== 'active') {
            if (data.status === 'expired') {
                localStorage.removeItem(storageKey);
                localStorage.removeItem(`${storageKey}_exp`);
            }
            const params = new URLSearchParams(window.location.search);
            params.set('id', eventId);
            window.location.replace(`/waiting-room?${params.toString()}`);
            return false;
        }

        localStorage.setItem(storageKey, data.queueToken);
        localStorage.setItem(`${storageKey}_exp`, data.expiresAt || '');

        if (data.expiresAt) {
            renderQueueSessionBar(eventId, data.queueToken, new Date(data.expiresAt).getTime());
        }
        return true;
    } catch (err) {
        return true;
    }
};

function renderQueueSessionBar(eventId, queueToken, expiresAtMs) {
    if (document.getElementById('rcQueueTimerBar')) return;

    const bar = document.createElement('div');
    bar.id = 'rcQueueTimerBar';
    bar.style.cssText = `
        position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
        z-index: 99990; background: #111827; color: #fafafa;
        border: 1px solid rgba(59, 130, 246, 0.45); border-radius: 999px;
        padding: 8px 18px; font-size: 0.82rem; font-weight: 600;
        display: flex; align-items: center; gap: 10px;
        box-shadow: 0 10px 25px rgba(0,0,0,0.45); white-space: nowrap;
    `;
    bar.innerHTML = `
        <span style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span>
        <span>Sisa waktu belanja:</span>
        <b id="rcQueueTimerVal" style="color:#60a5fa;font-family:monospace;font-size:0.9rem;">--:--</b>
    `;
    document.body.appendChild(bar);

    // Heartbeat: lapor aktif ke server tiap 10 detik selama halaman masih dibuka
    const heartbeat = setInterval(() => {
        fetch('/api/queue/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId, queueToken })
        }).catch(() => {});
    }, 10000);

    const timer = setInterval(() => {
        const diff = expiresAtMs - Date.now();
        const valEl = document.getElementById('rcQueueTimerVal');
        if (diff <= 0) {
            clearInterval(timer);
            clearInterval(heartbeat);
            localStorage.removeItem(`rc_queue_${eventId}`);
            localStorage.removeItem(`rc_queue_${eventId}_exp`);
            window.location.replace(`/waiting-room?id=${eventId}`);
            return;
        }
        const m = Math.floor(diff / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        if (valEl) valEl.innerText = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }, 1000);
}
