// Tiny synthesized UI sounds (same idea as the iOS app's bundled WAVs):
// a soft two-note chime for notifications and success, a low blip for
// errors. Web Audio only — nothing is downloaded. Muted with a setting.

let ctx: AudioContext | null = null;

export function soundsEnabled(): boolean {
    try {
        return localStorage.getItem('yt-sounds') !== 'off';
    } catch {
        return true;
    }
}

export function setSoundsEnabled(on: boolean) {
    try {
        localStorage.setItem('yt-sounds', on ? 'on' : 'off');
    } catch {
        /* ignore */
    }
}

function tone(freq: number, start: number, dur: number, gain = 0.08, type: OscillatorType = 'sine') {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime + start);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + start);
    o.stop(ctx.currentTime + start + dur + 0.05);
}

export function playSound(kind: 'notify' | 'success' | 'error' | 'tap' | 'publish') {
    if (typeof window === 'undefined' || !soundsEnabled()) return;
    try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx = ctx ?? new AC();
        if (ctx.state === 'suspended') void ctx.resume();
        switch (kind) {
            case 'notify':
                tone(1046.5, 0, 0.22, 0.06);
                tone(1568, 0.09, 0.32, 0.05);
                break;
            case 'success':
                tone(784, 0, 0.18, 0.06);
                tone(1175, 0.08, 0.28, 0.05);
                break;
            case 'publish':
                tone(659, 0, 0.16, 0.06);
                tone(988, 0.09, 0.18, 0.06);
                tone(1319, 0.18, 0.4, 0.05);
                break;
            case 'error':
                tone(220, 0, 0.18, 0.06, 'triangle');
                tone(175, 0.1, 0.24, 0.05, 'triangle');
                break;
            case 'tap':
                tone(1800, 0, 0.04, 0.02);
                break;
        }
    } catch {
        /* audio unavailable */
    }
}
