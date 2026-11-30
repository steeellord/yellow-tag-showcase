// Light / dark / system theme. The choice lives in localStorage; the
// inline script in app/layout.tsx applies it before first paint.
export type ThemePref = 'system' | 'light' | 'dark';

export function getThemePref(): ThemePref {
    try {
        const v = localStorage.getItem('yt-theme');
        return v === 'light' || v === 'dark' ? v : 'system';
    } catch {
        return 'system';
    }
}

export function applyTheme(pref: ThemePref) {
    const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    window.dispatchEvent(new Event('yt-theme-change'));
}

export function setThemePref(pref: ThemePref) {
    try {
        if (pref === 'system') localStorage.removeItem('yt-theme');
        else localStorage.setItem('yt-theme', pref);
    } catch {
        /* ignore */
    }
    applyTheme(pref);
}

export const THEME_SCRIPT = `(function(){try{document.documentElement.classList.add('js-reveal');var p=localStorage.getItem('yt-theme');var m=window.matchMedia('(prefers-color-scheme: dark)');var a=function(){var d=p==='dark'||(p!=='light'&&m.matches);document.documentElement.classList.toggle('dark',d);};a();m.addEventListener('change',function(){p=localStorage.getItem('yt-theme');a();});if(sessionStorage.getItem('yt-intro')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.setAttribute('data-intro','seen');}catch(e){}})();`;
