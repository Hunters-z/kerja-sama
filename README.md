# Kerja Sama

Manajemen tim lapangan: tugas kanban, proyek, dokumen, voting, chat tim, dan laporan — dibangun ulang dengan React + Vite + Tailwind + shadcn/ui. Mode default menyimpan data di browser (localStorage); Supabase opsional untuk sinkron lintas perangkat.

## Fitur
- 🔐 Login/daftar username-password + **fingerprint WebAuthn** (verifikasi kredensial sungguhan; kredensial palsu ditolak)
- 👥 Sistem tim: ID Tim undangan, anggota baru berstatus pending sampai disetujui admin
- ✅ Tugas & Tenggat: 3 tampilan (Daftar Fokus per kelompok tenggat / Tabel / Kanban drag-and-drop), prioritas, proyek, sub-tugas dengan progres otomatis, sematkan (pin), tunda tenggat (+1 hari), drawer detail
- 📁 Proyek & Progres: kartu proyek dengan persentase penyelesaian dihitung real-time
- 📄 Dokumen: block editor ala Notion (judul, paragraf, checklist, poin, sorotan, garis), 4 template (rapat, SOP, brief proyek, checklist harian)
- 🗳️ Voting keputusan tim: buat voting, vote satu pilihan, kunci/buka keputusan
- 💬 Diskusi tim: pesan, balas (reply), sematkan pesan, **jadikan pesan → tugas**, lampiran file ≤500KB, voting di chat, unread badge
- ⚡ Quick capture: bilah mengambang untuk catat tugas/pengingat instan (Enter)
- 🔎 Pencarian cepat universal (Ctrl+K): halaman, tugas, dokumen
- 🌗 Dark mode + sidebar collapsible + mobile drawer & bottom nav
- 🧰 Kalender tenggat, snippets (catatan tempel salin cepat), riwayat aktivitas tim
- 📝 Laporan lapangan per tim
- 🧩 **Toko Fitur** — modul opsional aktif/nonaktif per tim:
  - Pengumuman
  - Absen — verifikasi identitas saat masuk/pulang: fingerprint bila terdaftar, atau kata sandi (tanpa PIN, tanpa GPS); record menyimpan cara verifikasi + waktu; tersinkron online saat Supabase tersambung
  - Inventori
  - Pengeluaran
- 📱 PWA nyata (manifest + service worker + ikon, bisa diinstal ke layar utama)
- 🎨 **UI shadcn/ui dark premium** (FinPoint: hitam #111, kartu #1A1D24, radius 20px, oranye #F97316)
- 🔷 **Ikon minimalis Lucide** (0 emoji di `src/`)

UI: gaya editorial monokrom (Inter + JetBrains Mono, zinc/hairline, aksen indigo) sesuai mockup "Kerja Sama — Universal".

## Demo lokal
```bash
npm install && npm run dev
```
Akun demo: `admin/admin123` (admin) · `budi/budi123` (anggota)

## Deploy Vercel
1. Push ke GitHub → import di Vercel → Deploy (framework otomatis Vite)
2. Sinkron lintas perangkat (Supabase): isi `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (lihat .env.example)

## Status & batasan (jujur)
- **Mode default = satu browser.** Tanpa Supabase, data hanya hidup di localStorage browser itu — anggota tim lain tidak melihat data yang sama.
- **Supabase belum terbukti ujung-ke-ujung di Supabase asli.** Jalur kode sudah diperbaiki (tidak ada reload, seed sungguhan, policy RLS tulis, login banding hash) dan dites terhadap mock — termasuk Absen online: check-in dari satu perangkat terlihat di perangkat lain (tabel `attendance` + policy RLS mengikuti pola tasks). Tapi policy RLS masih memakai `auth.uid()`, jadi tanpa adopsi Supabase Auth (atau policy berbasis tim) anon key tetap diblokir. Mengisi URL + key saja belum cukup untuk multi-user asli.
- **Verifikasi absen memakai salinan data saat login.** Hash kata sandi + credId fingerprint disalin ke browser saat login; bila kata sandi/credId diubah dari perangkat lain, salinan itu baru diperbarui saat login berikutnya.
- **Google Workspace (Gmail/Kalender) belum terintegrasi.** Kalender yang ada adalah kalender tenggat internal (tugas per tanggal), bukan sinkron ke Google Calendar.
- **Tanpa notifikasi push/email.** Anggota tim tidak diberi tahu otomatis saat ada tugas baru — harus membuka aplikasi.
- **WebAuthn gagal di origin IP literal `127.0.0.1`** (perilaku Chrome) — jalan dari `localhost` atau domain.
- **Sudah dites live (headless):** drag-and-drop kanban (handler drop + status tersimpan — drop native di Chrome desktop belum diuji langsung), lampiran chat ≤500KB (nama + ukuran tampil), dark mode, tampilan HP 390px.
- **Belum dites live:** lampiran file di Supabase asli (dataURL base64 bisa berat), drop kanban native di Chrome desktop/HP.

MIT
