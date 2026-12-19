# Kerja Sama

Manajemen tim lapangan: tugas kanban, proyek, dokumen, voting, diskusi tim, dan laporan. React + Vite + Tailwind + shadcn/ui. Animasi memakai Motion (paket `framer-motion` yang sudah terpasang, tanpa paket tambahan): transisi halaman dan formulir cepat, angka statistik menghitung (progres tim/proyek dan hitungan tugas di dashboard, tugas, proyek, sidebar) beserta bilah progresnya, skeleton berkilau saat papan tim dimuat, dan kartu/baris tugas-proyek-dokumen muncul bergantian (stagger 45ms). Semua menghormati `prefers-reduced-motion`: angka langsung tampil final, kilau skeleton mati, dan gerak geser dimatikan. Mode default menyimpan data di browser (localStorage); Supabase opsional untuk sinkron lintas perangkat.

## Fitur
- Login/daftar username-password + **fingerprint WebAuthn** (verifikasi kredensial sungguhan; kredensial palsu ditolak)
- Sistem tim: ID Tim undangan, anggota baru berstatus pending sampai disetujui admin
- Tugas & Tenggat: 3 tampilan (Daftar Fokus per kelompok tenggat / Tabel / Kanban drag-and-drop), prioritas, proyek, sub-tugas dengan progres otomatis, sematkan (pin), tunda tenggat ke besok, drawer detail; tugas hanya bisa diubah/dihapus oleh pembuatnya atau admin tim (KS-3; tugas lama tanpa `createdBy` diisi otomatis dari PIC saat dimuat)
- Proyek & Progres: kartu proyek dengan persentase penyelesaian yang dihitung ulang dari tugas saat halaman dibuka; persen sidebar, dashboard, dan proyek memakai satu rumus yang sama (rata-rata progres tiap tugas, termasuk langkah di dalamnya) dan penjelasannya tampil di layar
- Dokumen: editor blok (judul, paragraf, daftar periksa, poin, sorotan, garis), 4 template (rapat, SOP, ringkasan proyek, daftar periksa harian); tombol Semua dokumen kembali ke daftar dokumen, ikon tiap dokumen mengikuti pilihan ikonnya
- Voting keputusan tim: buat voting, vote satu pilihan, kunci/buka keputusan (voting bisa dibuat dari dalam chat lewat Sisipkan Voting, tapi tampil dan dipilih di halaman Voting — tidak tertempel di dalam pesan chat)
- Diskusi tim: pesan, balas, sematkan pesan, **jadikan pesan → tugas** (aksi pesan muncul saat hover/fokus atau lewat tombol titik tiga, tidak permanen di tiap pesan), lampiran file ≤500KB, lencana belum terbaca di navigasi; pesan & voting hanya terlihat dalam tim sendiri (KS-3)
- Quick capture: bilah mengambang untuk catat tugas/pengingat instan (Enter)
- Pencarian cepat universal (Ctrl+K): halaman, tugas, dokumen
- Mode gelap hangat + sidebar bisa diperkecil + drawer dan navigasi bawah di mobile; halaman Pengaturan (`/pengaturan`) berisi profil akun, pilihan tema terang/gelap, dan jalan ke modul tim serta fingerprint
- Kalender grid bulanan mengikuti kalender nyata (perhitungan tanggal JavaScript: hari pertama dan jumlah hari tiap bulan termasuk Februari tahun kabisat, minggu mulai Senin; navigasi bulan + tombol Hari ini, hari ini dan akhir pekan ditandai) dengan tanda titik dan jumlah isi pada tanggal berisi tenggat tugas/pengingat, tenggat proyek, dan tenggat voting; ketuk tanggal untuk melihat isi hari itu, ketuk isi untuk membuka halamannya; ringkasan tenggat berkelompok tetap di bawah grid, snippets (catatan tempel salin cepat), riwayat aktivitas tim
- Laporan lapangan per tim (hanya tersimpan lokal — tidak disinkron ke Supabase)
- **Modul tim** (menu Fitur) — modul opsional aktif/nonaktif (pengaturan global per browser, **bukan per tim**; tidak tersinkron ke Supabase; modul yang dimatikan hanya hilang dari menu, masih bisa dibuka lewat URL langsung):
  - Pengumuman
  - Absen — verifikasi identitas saat masuk/pulang: fingerprint bila terdaftar, atau kata sandi (tanpa PIN, tanpa GPS); record menyimpan cara verifikasi + waktu; tersinkron online saat Supabase tersambung. Di mode Supabase, cara verifikasi yang tampil adalah **self-reported** (klaim dari perangkat pengguna, bukan bukti biometrik yang diverifikasi server — lihat `supabase.sql` §1.2b dan `AttendanceMod.jsx`).
  - Inventori
  - Pengeluaran
  - (Diskusi juga bisa dimatikan dari menu Fitur.)
- PWA nyata (manifest + service worker + ikon, bisa diinstal ke layar utama). Logo aplikasi adalah gambar jabat tangan (navy + emas): dipakai sebagai ikon PWA, logo sidebar, logo halaman login, dan favicon tab browser.
- **Ikon Lucide** satu set (lucide-react), tanpa emoji di antarmuka

UI: papan tugas mandor dan buku catatan lapangan — kertas putih hangat, tinta hitam, garis tabel hairline, tombol hitam, satu aksen oranye keselamatan tua untuk aksi utama dan tenggat hari ini/lewat. Huruf Figtree untuk antarmuka dan JetBrains Mono untuk angka serta cap status (stempel karet mono berbingkai tipis, hanya untuk status). Dashboard dibuka dengan papan "Fokus hari ini" dan panel login menampilkan pratinjau papan tugas contoh berlabel contoh. Tema mengikuti sistem pada kunjungan pertama, pilihan terang/gelap tersimpan di perangkat dan berlaku sejak halaman masuk (anti-kilat, tombol tema di halaman masuk, sidebar, dan Pengaturan). Logo jabat tangan dipertahankan sebagai ikon PWA, logo sidebar/login, dan favicon.

## Demo lokal
```bash
npm install && npm run dev
```
Akun demo (mode lokal saja — di mode Supabase tidak ada akun demo, daftar dulu): `admin/admin123` (admin) · `budi/budi123` (anggota). Tim Supabase baru mulai kosong — tidak ada seed dummy otomatis dan tidak ada tombol muat data demo; Dashboard menampilkan keadaan kosong sampai tugas pertama dibuat. Data dimuat paralel (satu gelombang permintaan), bukan berurutan. Artefak demo lama (tugas atas nama `u1`/`u2`, dokumen PIC "Admin Lapangan") diperbaiki otomatis di latar saat Dashboard dibuka. Seed demo T-DEMO di `supabase.sql` dihapus — bila database sudah menjalankan SQL lama, bersihkan dengan SQL di `SETUP.md` §1c.

## Deploy Vercel
1. Push ke GitHub → import di Vercel → Deploy (framework otomatis Vite)
2. `vercel.json` berisi header keamanan + `rewrites` SPA (`/(.*)` → `/index.html`): tanpa rewrites ini, deep link seperti `/login` atau `/reset-password` (termasuk link di email reset kata sandi) mengembalikan 404 di produksi — file statis di `public/` tetap didahulukan Vercel sebelum rewrite, jadi ikon/manifest tidak terpengaruh.
3. Sinkron lintas perangkat (Supabase):
   - Buat project gratis di supabase.com → Project Settings → API → salin Project URL + anon public key (jangan pakai service_role key).
   - SQL Editor → New query → tempel seluruh isi `supabase.sql` → Run (membuat 11 tabel — 10 tabel aplikasi + 1 tabel log `username_lookup_log` — + policy RLS + fungsi RPC). Bila tabel sudah dibuat dengan `supabase.sql` versi lama, jalankan migrasi di `SETUP.md` §1b (cabut policy lama, buat ulang policy §1.2, tambah kolom `email` + unique + index `lower(username)`, buat/refresh fungsi RPC §1.2d–§1.2e beserta grant-nya).
   - **Biarkan "Confirm email" AKTIF** (default di Authentication → Providers → Email). Login/daftar mode Supabase memakai email beneran: setelah daftar, klik link konfirmasi di inbox, lalu masuk dengan email atau username + kata sandi.
   - Isi `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` di `.env` (lokal) atau Environment Variables Vercel, lalu build/redeploy. Daftar akun pertama dari halaman Daftar (isi nama, username, email beneran, kata sandi).
   - **Site URL wajib alamat Kerja Sama sendiri:** Authentication → URL Configuration → Site URL isi alamat produksi Kerja Sama (mis. `https://kerja-sama.vercel.app`) dan Redirect URLs tambahkan alamat yang sama + `/**`. Pendaftaran dan kirim ulang konfirmasi meminta balik ke alamat situs yang sedang dibuka (`emailRedirectTo`); bila Site URL project Supabase mengarah ke aplikasi lain, link verifikasi email akan terbuka di aplikasi itu. Satu akun Supabase boleh punya banyak project — pakai project terpisah per aplikasi agar pengguna Auth dan data tidak tercampur.

## Status & batasan (jujur)
- **Mode default = satu browser.** Tanpa Supabase, data hanya hidup di localStorage browser itu — anggota tim lain tidak melihat data yang sama. **Mode lokal hanya demo/pengguna tunggal**: siapa pun yang memegang perangkat bisa mengubah data di browser itu — jangan dipakai untuk tim nyata di perangkat bersama; halaman Login menyatakan ini secara eksplisit.
- **Keamanan tugas dan diskusi:** chat & voting difilter per tim; tugas menyimpan `createdBy` dan hanya pembuat/admin yang bisa mengubah/menghapusnya di dalam fungsi (tugas lama tanpa `createdBy` diisi dari PIC saat dimuat); hapus tugas/kanal/dokumen/proyek memakai `confirm()` bawaan browser; pemberitahuan lain tampil sebagai toast di dalam aplikasi, bukan `alert()`. Peran/sesi mode lokal tetap tidak bisa diamankan (localStorage memang bisa ditulis siapa pun) — penanda demo di atas bukan klaim keamanan.
- **Supabase: registrasi + login terbukti live, belum terbukti ujung-ke-ujung.** Login/daftar lewat Supabase Auth (email atau username + kata sandi; username dipetakan ke email lewat RPC `lookup_email_by_username`, `supabase.sql` §1.2d, yang jatuh ke email akun Auth bila kolom `users.email` kosong; baris users dibuat saat login pertama setelah konfirmasi email lewat RPC `register_member` §1.2e). Semua tabel aplikasi punya policy RLS team-scoped yang mensyaratkan `status = 'active'`; tabel users/teams tidak punya policy tulis. Reset kata sandi dan kirim ulang email konfirmasi tersedia dari halaman masuk, dengan cooldown 60 detik per alamat dan pesan galat jujur (email belum terkonfirmasi, kredensial salah, rate limit dibedakan, bukan ditelan jadi satu pesan). **Batas email bawaan Supabase:** tanpa SMTP sendiri, Supabase hanya mengirim 2 email/jam untuk seluruh project (konfirmasi + kirim ulang + reset berbagi jatah) dan hanya ke anggota tim project — untuk pemakaian nyata pasang SMTP sendiri di Authentication → SMTP Settings, lalu naikkan batas di Authentication → Rate Limits. E2E penuh (semua tabel/RLS/absen lintas perangkat, lampiran file di Supabase asli) belum terbukti.
- **Absen:** di mode lokal verifikasi membaca database segar di perangkat yang sama, tidak ada sinkron antar-perangkat. Di mode Supabase, cara verifikasi yang tampil adalah self-reported (klaim dari perangkat pengguna, bukan bukti biometrik yang diverifikasi server).
- **Dependensi:** vite 6.4.6, @vitejs/plugin-react 4.7.0, react-router-dom 7.18.5, font lokal @fontsource-variable/figtree + @fontsource/jetbrains-mono (tanpa Google Fonts).
- **Google Workspace (Gmail/Kalender) belum terintegrasi.** Yang ada adalah kalender grid bulanan internal bertanda tenggat tugas/proyek/voting, bukan sinkron ke Google Calendar.
- **Tanpa notifikasi push/email.** Anggota tim tidak diberi tahu otomatis saat ada tugas baru — harus membuka aplikasi.
- **WebAuthn gagal di origin IP literal `127.0.0.1`** (perilaku Chrome) — jalan dari `localhost` atau domain.
- **Belum dites live:** lampiran file di Supabase asli (dataURL base64 bisa berat), drop kanban native di Chrome desktop/HP, tampilan hasil unslop di HP asli paduka.

MIT
