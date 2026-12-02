# Panduan Integrasi Supabase & Deploy ke Vercel

## 1. Setup Supabase Database
1. Buka [supabase.com/dashboard](https://supabase.com/dashboard) → New Project (pilih region `ap-southeast-1`).
2. Klik **SQL Editor** (atau buka dashboard → Database → New Query).
3. Copy isi file `supabase.sql` di repo ini, paste, lalu Run (membuat 10 tabel + policy RLS + fungsi RPC). Bila tabel sudah dibuat dengan `supabase.sql` versi lama, jalankan migrasi di §1b di bawah (jangan jalankan seluruh file dari awal — `create table` akan gagal karena tabel sudah ada).
4. **Biarkan "Confirm email" AKTIF** (default di Authentication → Providers → Email). Setelah daftar, klik link konfirmasi di inbox, lalu masuk dengan email atau username + kata sandi.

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
--         (exists (select 1 from users u4 where u4.id = auth.uid()
--           and u4.status = 'active' and u4.team_id = attendance.team_id)
--          and attendance.user_id = auth.uid()::text);
--       drop policy if exists "messages delete" on messages;
--       create policy "messages delete" on messages for delete using
--         (exists (select 1 from users u8 where u8.id = auth.uid()
--           and u8.status = 'active' and u8.team_id = messages.team_id)
--          and messages.user_id = auth.uid()::text);
--    b. Tidak ada perubahan skema untuk Chat/Tasks (KS3-IDOR-3/2b/2c):
--       perbaikan filter tim + createdBy hanya di kode aplikasi lokal.
```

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
