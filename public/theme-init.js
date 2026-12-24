// Anti-kilat tema: terapkan gelap sebelum render pertama (aturan sama
// dengan src/lib/theme.js — pilihan tersimpan zk_dark, else ikut sistem).
// File eksternal, bukan inline: CSP produksi script-src 'self' memblokir
// script inline di index.html.
try{var t=localStorage.getItem('zk_dark');if(t==='1'||(t===null&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}
