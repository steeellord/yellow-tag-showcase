// A short burst of taxi-yellow confetti for the big moments: publishing a
// ride and getting approved. Canvas only, removed when done, and skipped
// entirely for people who prefer reduced motion.
export function confetti(origin?: { x: number; y: number }) {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:300';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        canvas.remove();
        return;
    }
    ctx.scale(dpr, dpr);
    const colors = ['#FFC800', '#FFD84D', '#141417', '#FFFFFF', '#FFB800', '#33C78C'];
    const ox = origin?.x ?? window.innerWidth / 2;
    const oy = origin?.y ?? window.innerHeight * 0.35;
    const parts = Array.from({ length: 140 }, () => {
        const a = Math.random() * Math.PI * 2;
        const v = 6 + Math.random() * 9;
        return {
            x: ox, y: oy,
            vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7,
            w: 6 + Math.random() * 6, h: 8 + Math.random() * 10,
            r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
            c: colors[(Math.random() * colors.length) | 0],
        };
    });
    const start = performance.now();
    const tick = (t: number) => {
        const age = t - start;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (const p of parts) {
            p.vy += 0.32;
            p.vx *= 0.985;
            p.x += p.vx;
            p.y += p.vy;
            p.r += p.vr;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - age / 1900);
            ctx.translate(p.x, p.y);
            ctx.rotate(p.r);
            ctx.fillStyle = p.c;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r)));
            ctx.restore();
        }
        if (age < 1900) requestAnimationFrame(tick);
        else canvas.remove();
    };
    requestAnimationFrame(tick);
}
