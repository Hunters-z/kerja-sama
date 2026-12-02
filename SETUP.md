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
