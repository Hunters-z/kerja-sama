// Tema terang/gelap satu sumber: kunci lama zk_dark tetap dipakai supaya
// pilihan yang sudah tersimpan tidak hilang. Belum pernah memilih ->
// mengikuti sistem. Skrip anti-kilat di index.html membaca aturan yang sama
// sebelum React jalan, jadi halaman masuk/reset ikut gelap sejak frame pertama.
export function initialDark() {
  try {
    const saved = localStorage.getItem('zk_dark')
    if (saved === '1') return true
    if (saved === '0') return false
  } catch {}
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
}

export function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark)
  try { localStorage.setItem('zk_dark', dark ? '1' : '0') } catch {}
  window.dispatchEvent(new Event('zk-dark-changed'))
}
