# DESIGN — Kerja Sama

Konsep: papan tugas mandor / buku catatan lapangan. Kertas putih hangat,
tinta hitam, garis tabel hairline, satu aksen oranye keselamatan tua
(#C2410C terang, oranye terang di gelap) hanya untuk aksi utama dan
tenggat hari ini/lewat. Warna mengikuti tema project sendiri.

- Tipografi: Figtree (display + antarmuka), JetBrains Mono untuk angka
  tabular dan cap status stempel karet (mono kecil berbingkai tipis,
  hanya status — bukan pill).
- Signature: cap status stempel + papan "Fokus hari ini" di dashboard;
  panel login desktop pratinjau papan kosong (tanpa data contoh), login
  mobile poster ringkas (cap + headline) di atas latar polos bersih tanpa grid kotak.
- Tema: terang/gelap satu sumber (`src/lib/theme.js`, kunci `zk_dark`),
  kunjungan pertama mengikuti sistem, anti-kilat `public/theme-init.js`
  sebelum render pertama (file eksternal agar lolos CSP `script-src 'self'`)
  — halaman masuk dan reset ikut gelap.
  Toggle di halaman masuk, sidebar, dan Pengaturan.
- Motion: fade-rise halaman 240ms, angka menghitung, skeleton shimmer;
  mati saat `prefers-reduced-motion`.
- Skor internal awwwards (QA saja, bukan klaim menang): 70,7 sebelum
  pass semua halaman 19 Des 2026; sesudahnya dicatat di laporan audit.
