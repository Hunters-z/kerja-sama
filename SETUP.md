# Panduan Integrasi Supabase & Deploy ke Vercel

## 1. Setup Supabase Database
1. Buka [supabase.com/dashboard](https://supabase.com/dashboard) → New Project (pilih region `ap-southeast-1`).
2. Klik **SQL Editor** (atau buka dashboard → Database → New Query).
3. Copy isi file `supabase.sql` di repo ini, paste, lalu Run (membuat 10 tabel + policy RLS + fungsi RPC). Bila tabel sudah dibuat dengan `supabase.sql` versi lama, jalankan migrasi di §1b di bawah (jangan jalankan seluruh file dari awal — `create table` akan gagal karena tabel sudah ada).
4. **Biarkan "Confirm email" AKTIF** (default di Authentication → Providers → Email). Setelah daftar, klik link konfirmasi di inbox, lalu masuk dengan email atau username + kata sandi.
5. **Email konfirmasi tidak datang?** Cek folder spam/promosi dulu. Layanan email bawaan Supabase hanya mengirim 2 email/jam untuk seluruh project dan hanya ke alamat anggota tim project; satu alamat juga hanya boleh meminta email yang sama sekali per 60 detik. Untuk pemakaian nyata pasang SMTP sendiri di Authentication → SMTP Settings, lalu naikkan batas kirim di Authentication → Rate Limits.
6. **Atur URL di Authentication → URL Configuration**: Site URL = `https://kerja-sama.vercel.app`, lalu tambahkan ke Redirect URLs: `https://kerja-sama.vercel.app/**`. Tanpa ini, link konfirmasi dan link reset kata sandi (tujuan `/reset-password`) malah mengarah ke localhost.

## 1b. Migrasi — database sudah dibuat dengan supabase.sql versi lama

Jalankan blok-blok di bawah ini **berurutan** di SQL Editor (satu Run per blok, atau sekaligus). Selama migrasi berjalan, akses tulis ke users/teams sempat ditolak RLS sampai policy baru dibuat — itu normal.

```sql
-- 1. Cabut SEMUA policy lama di 10 tabel (agar bisa dibuat ulang dari §1.2 terbaru):
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public'
           and tablename in ('teams','users','tasks','projects','docs','snippets','messages','polls','activity','attendance')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;
```

```sql
-- 2. Buat ulang SEMUA policy dari supabase.sql §1.2 terbaru (copy-paste
--    seluruh blok policy select + tulis dari file — 34 policy, semuanya
--    mensyaratkan status = 'active', dan TIDAK ADA lagi policy tulis
--    untuk tabel users/teams).
```

```sql
-- 3. Kolom email + unique + index username (gagal bila sudah ada email
--    duplikat / username yang hanya beda kapitalisasi — bersihkan dulu):
alter table users add column if not exists email text;
alter table users add constraint users_email_unique unique (email);
create unique index if not exists users_username_lower_idx on users (lower(username));
```

```sql
-- 4. Fungsi RPC baru + tabel log: copy-paste blok username_lookup_log +
--    lookup_email_by_username (§1.2d) + register_member +
--    admin_update_member + admin_remove_member + set_own_cred_id (§1.2e)
--    beserta grant execute-nya dari supabase.sql, lalu Run.
--    (Fungsi lookup_email_by_username yang lama TERTIMPA oleh definisi baru
--    karena memakai CREATE OR REPLACE.)
```

```sql
-- 5. Migrasi KS-1 (2026-12-02, perbaikan audit KS-1 — jalankan SETELAH blok
--    1-4; policy attendance/messages dibuat ulang dari §1.2 terbaru):
--    a. Ikat user_id absen & pesan ke auth.uid() — drop policy lama, buat
--       ulang dari supabase.sql (blok "messages insert/update" dan
--       "attendance insert/update" terbaru, keduanya mensyaratkan
--       user_id = auth.uid()::text).
--    b. Satu absen masuk per pengguna per hari (gagal bila sudah ada baris
--       ganda untuk user+hari yang sama — bersihkan dulu):
--       create unique index if not exists attendance_user_day_idx
--         on attendance (user_id, (in_at / 86400000));
--    c. Default id server-side + batasi method (gagal bila ada method di
--       luar fingerprint/password — bersihkan dulu):
--       alter table attendance alter column id
--         set default ('a' || gen_random_uuid()::text);
--       alter table attendance add constraint attendance_method_in_check
--         check (method_in is null or method_in in ('fingerprint', 'password'));
--       alter table attendance add constraint attendance_method_out_check
--         check (method_out is null or method_out in ('fingerprint', 'password'));
--    d. Index tabel log lookup (A2-F1):
--       create index if not exists username_lookup_log_username_created_idx
--         on username_lookup_log (username_key, created_at);
--       create index if not exists username_lookup_log_ip_created_idx
--         on username_lookup_log (ip, created_at);
--       create index if not exists username_lookup_log_created_idx
--         on username_lookup_log (created_at);
--    e. REVOKE EXECUTE FROM PUBLIC di 4 RPC authenticated-only (A2-F4)
--       + definisi RPC terbaru (register_member, admin_update_member,
--       admin_remove_member, set_own_cred_id — CREATE OR REPLACE dari
--       supabase.sql §1.2e, termasuk hapus tim yatim A2-F2, recheck admin
--       A2-F3, dan ID tim 12 hex A2-F5).
```

```sql
-- 6. Migrasi KS-3 (2026-12-02, perbaikan audit KS-3 — jalankan SETELAH blok
--    1-5; cukup blok ini saja bila database sudah di migrasi KS-1):
--    a. Default server-side in_at + ikat delete attendance/messages ke
--       user_id (KS2-A3-F1b/F1c — policy dibuat ulang dari supabase.sql
--       terbaru; in_at lama yang sudah terisi TIDAK diubah):
--       alter table attendance alter column in_at
--         set default ((extract(epoch from now()) * 1000)::bigint);
--       drop policy if exists "attendance delete" on attendance;
--       create policy "attendance delete" on attendance for delete using
--         (public.is_team_member(attendance.team_id)
--          and attendance.user_id = auth.uid()::text);
--       drop policy if exists "messages delete" on messages;
--       create policy "messages delete" on messages for delete using
--         (public.is_team_member(messages.team_id)
--          and messages.user_id = auth.uid()::text);
--    b. Tidak ada perubahan skema untuk Chat/Tasks (KS3-IDOR-3/2b/2c):
--       perbaikan filter tim + createdBy hanya di kode aplikasi lokal.
```

```sql
-- 7. Migrasi 2026-12-03 (KS-DB-1/2/3 — supabase.sql versi lama TIDAK BISA
--    diterapkan apa adanya: 33 dari 34 CREATE POLICY gagal 42883 karena
--    users.id bertipe text dibandingkan ke auth.uid() uuid tanpa cast;
--    bila cast saja diperbaiki, setiap baca gagal 42P17 rekursi tak
--    berhingga karena policy membaca tabel users; policy "attendance
--    update" kelebihan satu ')' (42601). Perbaikan ini diverifikasi
--    eksekusi di Postgres 16.2 lokal, bukan review saja):
--    a. Buat helper SECURITY DEFINER: copy-paste blok §1.2a dari
--       supabase.sql terbaru (fungsi public.is_team_member + grant
--       execute-nya). Helper ini yang membaca users dengan melewati RLS.
--    b. Cabut SEMUA policy lama (blok 1 di atas) lalu buat ulang SEMUA
--       34 policy dari supabase.sql §1.2 terbaru — semuanya kini memakai
--       public.is_team_member(<tabel>.team_id), bukan EXISTS langsung ke
--       tabel users. Policy lama (EXISTS ... auth.uid() tanpa cast) TIDAK
--       boleh dipakai lagi.
--    c. TIDAK ada perubahan tipe kolom: users.id tetap text; RPC
--       register_member/admin_update_member/admin_remove_member/
--       set_own_cred_id tidak berubah perilakunya.
```

```sql
-- 8. Migrasi 2026-12-19 (login username gagal walau login email jalan —
--    baris users lama bisa kosong kolom email-nya sehingga RPC
--    lookup_email_by_username mengembalikan NULL):
--    Jalankan file SQL satu-tempel yang menyertai perbaikan ini, atau:
--    a. Backfill email kosong dari akun Auth:
--       update public.users u set email = au.email from auth.users au
--        where au.id::text = u.id and (u.email is null or btrim(u.email) = '');
--    b. CREATE OR REPLACE lookup_email_by_username + register_member dari
--       supabase.sql terbaru (§1.2d/§1.2e) beserta grant-nya — lookup kini
--       jatuh ke auth.users.email bila users.email kosong, register_member
--       memperbaiki email/username kosong saat login pertama.
--    Aman diulang, tidak menghapus data.
```

## 1c. Bersihkan data demo lama (bila database dibuat dengan supabase.sql versi lama)

Versi lama `supabase.sql` (§1.3) memasukkan tim demo `T-DEMO` beserta akun demo Admin/Budi ke database produksi. Akun demo itu membuat tim baru tampak berisi orang yang tidak ada di timnya, dan username `admin`/`budi` tidak bisa dipakai pendaftar baru. Mulai 2026-12-09 seed demo dihapus dari `supabase.sql`; akun demo hanya ada di mode lokal.

Bila database ini sudah menjalankan SQL lama, jalankan di SQL Editor (hapus anak dulu, baru tim — `team_id` ber-FK ke `teams(id)`):

```sql
delete from attendance where team_id = 'T-DEMO';
delete from activity where team_id = 'T-DEMO';
delete from polls where team_id = 'T-DEMO';
delete from messages where team_id = 'T-DEMO';
delete from snippets where team_id = 'T-DEMO';
delete from docs where team_id = 'T-DEMO';
delete from projects where team_id = 'T-DEMO';
delete from tasks where team_id = 'T-DEMO';
delete from users where team_id = 'T-DEMO';
delete from teams where id = 'T-DEMO';
```

Tugas/dokumen demo di tim sungguhan yang masih atas nama akun demo (`u1`/`u2`, PIC "Admin Lapangan") diperbaiki otomatis oleh aplikasi saat Dashboard dibuka (dialihkan ke pendiri tim) — tidak perlu SQL tambahan.

## 1d. Migrasi audit 25 Des 2026 (database yang sudah jalan)

Jalankan di SQL Editor Supabase (aman diulang, tidak menghapus data):
1. `drop policy if exists "activity update" on activity; drop policy if exists "activity delete" on activity;` (riwayat jadi append-only).
2. Buat trigger `attendance_force_server_time` dari `supabase.sql` terbaru (waktu absen dipaksa server, tidak bisa backdate).
3. `CREATE OR REPLACE register_member` dari `supabase.sql` terbaru beserta grant/revoke-nya (ID tim salah ketik kini error `team_not_found`, tidak lagi diam-diam membuat tim baru).

## 2. Setup Environment Variables
1. Copy file `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi nilai supabase URL dan Anon Key:
   - URL: ada di **Project Settings → API** (Format: `https://xxxxx.supabase.co`)
   - Anon Key: sama di sana, copy string panjangnya.

## 3. Test Lokal
```bash
npm install
npm run dev
```
Akses `http://localhost:5173`, login: `admin / admin123` (akun demo mode lokal — di mode Supabase tidak ada akun demo, daftar akun baru dulu dari halaman Daftar).

## 4. Deploy ke Vercel
1. Import repo ke [vercel.com/new](https://vercel.com/new).
2. **Environment Variables**: tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` dengan value yang sama seperti di `.env`. (Scope Production).
3. Deploy!

## Google Workspace
Untuk integrasi Gmail/Calendar, kita akan tambahkan Backend API Function di Vercel agar token OAuth aman. Tunggu instruksi lanjutan.
