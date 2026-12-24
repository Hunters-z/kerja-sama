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

// Ganti tema dengan lingkaran yang menyebar dari tengah tombol yang diklik
// (bagian motion premium: ease-out yang sama dengan token animasi.jsx;
// 600ms karena lingkarannya menyapu layar penuh, bukan transisi kecil)
// (View Transitions API: snapshot tema baru di-clip circle yang membesar
// sampai menutup sudut terjauh layar). onApply = pembaruan state React
// pemanggil, dijalankan di dalam callback transisi supaya ikon tombol ikut
// berubah di snapshot baru, bukan sebelum lingkaran mulai.
// Tanpa animasi (langsung applyTheme seperti biasa) bila: pengguna memilih
// reduced-motion, browser tidak mendukung startViewTransition, tidak ada
// tombol asal, atau tema yang diminta sama dengan tema sekarang.
export function applyThemeCircular(dark, event, onApply) {
  const apply = () => { if (onApply) onApply(); applyTheme(dark) }
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  let reduced = false
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch {}
  if (!rect || reduced || typeof document.startViewTransition !== 'function'
      || document.documentElement.classList.contains('dark') === dark) {
    apply()
    return
  }
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )
  const root = document.documentElement
  root.classList.add('zk-reveal-tema')
  try {
    const transition = document.startViewTransition(apply)
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 600, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      )
    }).catch(() => {})
    const selesai = () => root.classList.remove('zk-reveal-tema')
    transition.finished.then(selesai, selesai)
  } catch {
    root.classList.remove('zk-reveal-tema')
    apply()
  }
}
