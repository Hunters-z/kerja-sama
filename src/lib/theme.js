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
  const berubah = document.documentElement.classList.contains('dark') !== dark
  document.documentElement.classList.toggle('dark', dark)
  try { localStorage.setItem('zk_dark', dark ? '1' : '0') } catch {}
  // Hanya kabari pendengar bila tema sungguh berganti: effect Shell
  // memanggil applyTheme lagi sesudah state berubah di dalam circular
  // reveal, dan event kedua itu hanya memicu render ulang di tengah
  // animasi tanpa mengubah apa pun.
  if (berubah) window.dispatchEvent(new Event('zk-dark-changed'))
}

// Circular reveal yang sedang berjalan (bila ada), supaya klik ganda cepat
// melewati lingkaran lama dengan bersih alih-alih dua transisi berebut
// kelas zk-reveal-tema (yang lama selesai duluan lalu mencabut kelasnya
// saat lingkaran baru masih jalan -> cross-fade bawaan ikut muncul).
let revealAktif = null

// Ganti tema dengan lingkaran yang menyebar dari tengah tombol yang diklik
// (View Transitions API: snapshot tema baru di-clip circle yang membesar
// sampai menutup sudut terjauh layar). onApply = pembaruan state React
// pemanggil, dijalankan di dalam callback transisi supaya ikon tombol ikut
// berubah di snapshot baru, bukan sebelum lingkaran mulai.
// Tanpa animasi (langsung applyTheme seperti biasa) bila: pengguna memilih
// reduced-motion, browser tidak mendukung startViewTransition, tidak ada
// tombol asal, atau tema yang diminta sama dengan tema sekarang.
//
// Halus 60fps mobile (25 Des 2026, koreksi paduka: yang kurang mulus
// hanya mobile, rasa desktop jangan diubah):
// - Layar <1024px (HP/tablet, layout drawer): 520ms easeOutCubic
//   cubic-bezier(0.33,1,0.68,1). Kurva lama terlalu menumpuk di awal
//   (radius meloncat separuh layar dalam ~60ms lalu merayap 300ms
//   terakhir), jadi tepi lingkaran terasa menyentak lalu tersendat di
//   GPU HP yang meng-clip dua snapshot layar penuh; easeOutCubic
//   menyebar kecepatan tepi lebih rata dan sapuan selesai lebih cepat.
// - Desktop >=1024px tetap persis rasa lama: 600ms token premium
//   cubic-bezier(0.22,1,0.36,1). Perbaikan di bawah (clip awal,
//   transisi warna mati, klik ganda) tidak mengubah rasa, hanya
//   menghilangkan kilat/loncatan/repaint, jadi berlaku semua layar.
// - Titik asal ditulis ke variabel CSS sebelum transisi mulai dan
//   snapshot baru mulai dari clip-path circle(0) di CSS, jadi frame
//   pertama yang terlukis sudah ter-clip — tidak ada kilat satu frame
//   tema baru penuh sebelum WAAPI sempat memasang clip.
// - Selama reveal, transisi warna seluruh halaman dimatikan lewat kelas
//   zk-reveal-tema (index.css): tanpa itu puluhan elemen transition-colors
//   200ms (navigasi sidebar, tombol, baris tabel, sel kalender) mulai
//   bertransisi warna saat kelas .dark berganti — snapshot baru menangkap
//   warna awal transisinya (tema lama) sehingga elemen itu tidak berubah
//   di dalam lingkaran lalu meloncat di akhir, dan DOM hidup di bawah
//   snapshot ikut repaint warna + header backdrop-blur tiap frame.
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
  // +2px: sudut terjauh tertutup penuh, tanpa sisa sliver tema lama di
  // frame terakhir karena pembulatan radius.
  const radius = Math.ceil(Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )) + 2
  const root = document.documentElement
  if (revealAktif) { try { revealAktif.skipTransition() } catch {} }
  root.style.setProperty('--zk-reveal-x', `${x}px`)
  root.style.setProperty('--zk-reveal-y', `${y}px`)
  root.classList.add('zk-reveal-tema')
  try {
    const transition = document.startViewTransition(apply)
    revealAktif = transition
    const mobile = window.innerWidth < 1024
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: mobile ? 520 : 600,
          easing: mobile ? 'cubic-bezier(0.33, 1, 0.68, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    }).catch(() => {})
    const selesai = () => {
      // Hanya reveal terakhir yang membersihkan: reveal lama yang
      // dilewati klik berikutnya tidak boleh mencabut kelas/variabel
      // milik reveal yang sedang jalan.
      if (revealAktif !== transition) return
      revealAktif = null
      root.classList.remove('zk-reveal-tema')
      root.style.removeProperty('--zk-reveal-x')
      root.style.removeProperty('--zk-reveal-y')
    }
    transition.finished.then(selesai, selesai)
  } catch {
    revealAktif = null
    root.classList.remove('zk-reveal-tema')
    root.style.removeProperty('--zk-reveal-x')
    root.style.removeProperty('--zk-reveal-y')
    apply()
  }
}
