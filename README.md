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
  - Absen — verifikasi identitas saat masuk/pulang: fingerprint bila terdaftar, atau kata sandi (tanpa PIN, tanpa GPS); record menyimpan cara verifikasi + waktu; tersinkron online saat Supabase tersambung. Di mode Supabase, cara verifikasi yang tampil adalah **self-reported** (klaim dari perangkat pengguna, bukan bukti biometrik yang diverifikasi server — lihat `supabase.sql` §1.2b dan `AttendanceMod.jsx`).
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
Akun demo (mode lokal saja — di mode Supabase tidak ada akun demo, daftar dulu): `admin/admin123` (admin) · `budi/budi123` (anggota)

## Deploy Vercel
1. Push ke GitHub → import di Vercel → Deploy (framework otomatis Vite)
2. Sinkron lintas perangkat (Supabase):
   - Buat project gratis di supabase.com → Project Settings → API → salin Project URL + anon public key (jangan pakai service_role key).
   - SQL Editor → New query → tempel seluruh isi `supabase.sql` → Run (membuat 10 tabel + policy RLS + fungsi RPC). Bila tabel sudah dibuat dengan `supabase.sql` versi lama, jalankan migrasi di `SETUP.md` §1b (cabut policy lama, buat ulang policy §1.2, tambah kolom `email` + unique + index `lower(username)`, buat/refresh fungsi RPC §1.2d–§1.2e beserta grant-nya).
   - **Biarkan "Confirm email" AKTIF** (default di Authentication → Providers → Email). Login/daftar mode Supabase memakai email beneran: setelah daftar, klik link konfirmasi di inbox, lalu masuk dengan email atau username + kata sandi.
   - Isi `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` di `.env` (lokal) atau Environment Variables Vercel, lalu build/redeploy. Daftar akun pertama dari halaman Daftar (isi nama, username, email beneran, kata sandi).

## Status & batasan (jujur)
- **Mode default = satu browser.** Tanpa Supabase, data hanya hidup di localStorage browser itu — anggota tim lain tidak melihat data yang sama.
- **Supabase belum terbukti ujung-ke-ujung di Supabase asli.** Jalur kode sudah diperbaiki (tidak ada reload, seed sungguhan, policy RLS tulis, login lewat Supabase Auth) dan dites terhadap mock — termasuk Absen online: check-in dari satu perangkat terlihat di perangkat lain (tabel `attendance` + policy RLS mengikuti pola tasks). Perbaikan 2026-12-02 (temuan audit ARTEX task 2): semua 10 tabel kini punya policy RLS team-scoped untuk select/insert/update/delete — sebelumnya 6 tabel (projects, docs, snippets, messages, polls, activity) memakai `using (true)` / `with check (true)` di semua operasi. Perbaikan 2026-12-02 (temuan audit lokal H-1/H-2/M-1): SEMUA predikat RLS kini mensyaratkan `status = 'active'` (anggota pending tidak bisa baca/tulis lewat API langsung); tabel users/teams TIDAK PUNYA policy tulis — registrasi lewat RPC `register_member`, persetujuan/hapus anggota lewat RPC admin, simpan fingerprint lewat RPC `set_own_cred_id` (lihat `supabase.sql` §1.2b/§1.2e dan `FIX-REPORT-H1H2-M1.md`); pemetaan username→email dibatasi laju (max 10x/10 menit per username, 30x/10 menit per IP). Adopsi Supabase Auth 2026-12-02: login/daftar mode Supabase kini lewat Supabase Auth (login pakai email atau username + kata sandi — username dipetakan ke email lewat fungsi RPC SECURITY DEFINER `lookup_email_by_username` di `supabase.sql` §1.2d, tanpa membuka policy SELECT anonim; daftar minta nama, username, email, kata sandi; baris users dibuat saat login pertama setelah konfirmasi email), sehingga `auth.uid()` terisi dan policy RLS berfungsi — tapi tes live ke Supabase asli tetap belum dilakukan (butuh project + kredensial paduka). "Confirm email" tetap aktif: setelah daftar, klik link konfirmasi di inbox sebelum bisa masuk. Reset password via email BELUM ada UI-nya (follow-up, lihat `SUPABASE-AUTH-REPORT.md`).
- **Dependensi diperbarui 2026-12-02 (temuan audit ARTEX task 2):** vite 5.4.21 → 6.4.6, @vitejs/plugin-react 4.3.4 → 4.7.0, react-router-dom 6.28.0 → 6.30.6 (tetap major 6), esbuild ikut naik 0.21.5 → 0.25.12 lewat vite. Verifikasi CVE lewat OSV (npm audit tidak bisa jalan di lingkungan ini — endpoint audit registry diblokir): vite 5.4.21 punya 8 kerentanan, esbuild 0.21.5 punya 1 (GHSA-67mh-4wv8-2f99); di versi baru ketiganya 0 kerentanan. Detail lengkap di `FIX-REPORT-task2.md`.
- **Perbaikan audit KS-1, 2026-12-02 (lihat `FIX-REPORT-KS1.md` — JANGAN di-push sebelum audit ulang + izin):** react-router-dom naik mayor 6.30.6 → **7.18.5** (bukan 7.18.3 seperti rencana awal: OSV menemukan 3 advisory baru terbit 2026-12-01 yang masih mengenai 7.18.3 — GHSA-2rq8-3rm6-2w8f, GHSA-mjj8-rxh9-q8f5, GHSA-qhgm-jj2j-75wj — ketiganya baru tertutup di 7.18.4/7.18.5; ketiganya terkait SSR/data-router, aplikasi ini SPA declarative tanpa SSR, tapi versi yang dipakai tetap dinaikkan sampai OSV 0 advisory). Import tetap dari `react-router-dom` (v7 me-re-export semuanya); tidak ada perubahan perilaku rute — 14 rute dites ulang di preview lokal, build bersih. Absen kini diikat ke `auth.uid()` di policy RLS (`attendance` insert/update dan `messages` insert/update mensyaratkan `user_id = auth.uid()::text`), satu absen masuk per pengguna per hari (unique index hari UTC), id absen punya default server-side, dan kolom `method_in`/`method_out` dibatasi CHECK `fingerprint`/`password`. Login/register kini sign-out bila pembuatan profil gagal atau akun hasil register masih pending; verifikasi kata sandi absen mengambil email dari sesi hidup dan mencocokkan uid sesi. Header keamanan (CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy) ditambah di `vercel.json` — hanya berlaku di deployment Vercel, belum terverifikasi di produksi (deployment Vercel project ini masih gagal provisioning). Perbaikan kecil lain: index tabel `username_lookup_log`, tim yatim dihapus bila race username kalah saat register, recheck admin di `admin_update_member`/`admin_remove_member` (TOCTOU), `REVOKE EXECUTE FROM PUBLIC` di 4 RPC authenticated-only, ID tim server-side 12 hex (48 bit), lampiran chat hanya tipe yang diizinkan (HTML/SVG ditolak), hapus kanal hanya admin + konfirmasi, penutupan voting dicek `byId` pemilik/admin (bukan display name), tombol Regenerate ID dihapus, fallback demo admin di `getCurrentUser()` diganti null. SQL di `supabase.sql` hanya direview baris per baris — TIDAK dieksekusi ke Postgres/Supabase asli (tidak ada kredensial di lingkungan ini); validasi live tetap tugas pertama setelah setup Supabase.
- **Verifikasi absen memakai salinan data saat login (mode lokal).** Hash kata sandi + credId fingerprint disalin ke browser saat login; bila kata sandi/credId diubah dari perangkat lain, salinan itu baru diperbarui saat login berikutnya. Di mode Supabase, verifikasi kata sandi absen dilakukan dengan masuk ulang lewat Supabase Auth (tidak ada hash tersimpan).
- **Google Workspace (Gmail/Kalender) belum terintegrasi.** Kalender yang ada adalah kalender tenggat internal (tugas per tanggal), bukan sinkron ke Google Calendar.
- **Tanpa notifikasi push/email.** Anggota tim tidak diberi tahu otomatis saat ada tugas baru — harus membuka aplikasi.
- **WebAuthn gagal di origin IP literal `127.0.0.1`** (perilaku Chrome) — jalan dari `localhost` atau domain.
- **Sudah dites live (headless):** drag-and-drop kanban (handler drop + status tersimpan — drop native di Chrome desktop belum diuji langsung), lampiran chat ≤500KB (nama + ukuran tampil), dark mode, tampilan HP 390px, build vite 6 + preview halaman utama (HTTP 200, 2026-12-02). Smoke test KS-1 2026-12-02 (Chromium headless via CDP, `smoke-ks1.cjs`): login admin/budi, ke-14 rute, absen masuk via kata sandi, buat + kunci voting, gate hapus kanal admin/member, register tim baru — 27/27 lolos, 0 exception JS / 0 console.error aplikasi (satu-satunya log error: Google Fonts diblokir proxy sandbox, sudah ada sebelum perbaikan ini).
- **Belum dites live:** lampiran file di Supabase asli (dataURL base64 bisa berat), drop kanban native di Chrome desktop/HP.

MIT
