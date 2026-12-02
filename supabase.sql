-- Supabase Setup Script for Zona Kerja
-- 1. Jalankan ini di SQL Editor Supabase

-- 1.1 Tabel
create table teams (id text primary key, name text, created_at timestamptz default now());
create table users (
  id text primary key,
  team_id text references teams(id),
  username text unique,
  email text unique, -- alamat email akun Supabase Auth (login mode Supabase; NULL untuk akun lokal lama; UNIQUE: satu email = satu akun Auth)
  name text,
  password text, -- menyimpan hash "sha256:<saltHex>:<hashHex>", BUKAN plaintext
  cred_id text, -- id kredensial WebAuthn (fingerprint) pengguna, bila terdaftar
  role text default 'member',
  status text default 'active',
  google_email text,
  created_at timestamptz default now()
);
-- Username unik tanpa membedakan kapitalisasi: constraint `unique` bawaan
-- Postgres bersifat case-sensitive, sedangkan login/RPC mencocokkan
-- case-insensitive — tanpa index ini `Admin` dan `admin` bisa hidup
-- berdampingan dan RPC lookup mengembalikan salah satunya secara acak.
create unique index users_username_lower_idx on users (lower(username));
create table tasks (
  id text primary key, 
  team_id text references teams(id), 
  title text, 
  assignee text, 
  status text default 'To Do', 
  priority text default 'Sedang', 
  project text, 
  pinned boolean default false, 
  deadline date, 
  note text, 
  subtasks jsonb default '[]', 
  created_at timestamptz default now()
);
create table projects (
  id text primary key, 
  team_id text references teams(id), 
  name text, 
  description text, 
  deadline date, 
  created_at timestamptz default now()
);
create table docs (
  id text primary key, 
  team_id text references teams(id), 
  title text, 
  category text, 
  pic text, 
  blocks jsonb default '[]', 
  updated_at timestamptz default now()
);
create table snippets (
  id text primary key, 
  team_id text references teams(id), 
  title text, 
  content text, 
  created_at timestamptz default now()
);
create table messages (
  id uuid primary key default gen_random_uuid(), 
  team_id text references teams(id), 
  user_id text, 
  username text, 
  text text, 
  reply_to uuid, 
  pinned boolean default false, 
  task_id text, 
  file_url text, 
  created_at timestamptz default now()
);
create table polls (
  id text primary key, 
  team_id text references teams(id), 
  q text, 
  options jsonb default '[]', 
  votes jsonb default '{}', 
  locked boolean default false, 
  created_at timestamptz default now()
);
create table activity (
  id uuid primary key default gen_random_uuid(), 
  team_id text references teams(id), 
  actor text, 
  action text, 
  icon text, 
  created_at timestamptz default now()
);
create table attendance (
  id text primary key default ('a' || gen_random_uuid()::text), -- default server-side: insert langsung (API) tanpa id tetap dapat id
  team_id text references teams(id),
  user_id text,
  in_at bigint default ((extract(epoch from now()) * 1000)::bigint), -- epoch ms saat absen masuk, DIISI SERVER (KS2-A3-F1c, KS-3): klien tidak lagi mengirim in_at — unique index satu-absen-per-hari tidak boleh bergantung pada nilai dari klien (`in` tidak bisa jadi nama kolom: kata kunci SQL)
  out_at bigint, -- epoch ms saat absen pulang, null bila belum pulang
  -- B2-F2 (KS-1): method HANYA boleh 'fingerprint' | 'password' (NULL = record
  -- lama). Ini membatasi nilai, BUKAN membuktikan biometrik: nilai tetap
  -- self-reported dari klien — pembuktian butuh atestasi server-side (RPC).
  method_in text check (method_in is null or method_in in ('fingerprint', 'password')), -- 'fingerprint' | 'password': cara verifikasi saat absen masuk
  method_out text check (method_out is null or method_out in ('fingerprint', 'password')), -- cara verifikasi saat absen pulang
  created_at timestamptz default now()
);
-- A3-F1 (KS-1): satu absen masuk per pengguna per hari — batas hari UTC
-- (in_at/86400000 = nomor hari UTC dari epoch-ms; pembagian bilangan bulat
-- itu IMMUTABLE sehingga bisa dipakai di index). Batas hari WIB bisa bergeser
-- ±7 jam dari batas ini; aplikasi juga menegakkan satu-per-hari lokal.
-- KS2-A3-F1c (KS-3): in_at kini default server-side (lihat definisi kolom di
-- atas) dan recordAttendanceCheckIn tidak lagi mengirim in_at — index ini
-- tidak lagi bergantung pada nilai yang dikirim klien.
create unique index attendance_user_day_idx on attendance (user_id, (in_at / 86400000));

-- 1.2 RLS (Row Level Security) - Semua data per team, user hanya lihat data timnya sendiri
alter table teams enable row level security;
alter table users enable row level security;
alter table tasks enable row level security;
alter table projects enable row level security;
alter table docs enable row level security;
alter table snippets enable row level security;
alter table messages enable row level security;
alter table polls enable row level security;
alter table activity enable row level security;
alter table attendance enable row level security;

create policy "team access" on teams for select using (exists (select 1 from users where users.id = auth.uid() and users.status = 'active' and users.team_id = teams.id));
create policy "user access" on users for select using (exists (select 1 from users u2 where u2.id = auth.uid() and u2.status = 'active' and u2.team_id = users.team_id));
create policy "tasks access" on tasks for select using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.status = 'active' and u3.team_id = tasks.team_id));
create policy "projects access" on projects for select using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.status = 'active' and u5.team_id = projects.team_id));
create policy "docs access" on docs for select using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.status = 'active' and u6.team_id = docs.team_id));
create policy "snippets access" on snippets for select using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.status = 'active' and u7.team_id = snippets.team_id));
create policy "messages access" on messages for select using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.status = 'active' and u8.team_id = messages.team_id));
create policy "polls access" on polls for select using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.status = 'active' and u9.team_id = polls.team_id));
create policy "activity access" on activity for select using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.status = 'active' and u10.team_id = activity.team_id));

-- 1.2b RLS tulis (insert/update/delete) — sejajar dengan policy select di atas.
-- Model kontrol akses (diperbaiki 2026-12-02, temuan audit lokal H-1/H-2):
-- (1) SEMUA predikat keanggotaan mensyaratkan status = 'active': baris users
--     yang masih 'pending' TIDAK memberi akses baca/tulis apa pun lewat API
--     langsung (persetujuan admin bukan lagi sekadar penjaga di UI).
-- (2) Tabel users dan teams TIDAK PUNYA policy tulis sama sekali: tanpa policy
--     permissive, RLS menolak SEMUA insert/update/delete langsung (default
--     deny). Seluruh tulis ke kedua tabel itu hanya lewat fungsi RPC SECURITY
--     DEFINER di §1.2e (register_member, admin_update_member,
--     admin_remove_member, set_own_cred_id) yang memeriksa auth.uid() dan
--     peran admin di sisi server. Ini menutup H-1 (self-insert sebagai admin
--     tim lain) dan H-2 (eskalasi role/status, hapus admin, akses pending).
-- (3) Policy tulis tabel lain (tasks, projects, docs, snippets, messages,
--     polls, activity, attendance) tetap team-scoped + status active.
-- Predikat berbasis auth.uid() hanya berlaku bila memakai Supabase Auth —
-- aplikasi sudah memakainya (mode Supabase, lihat src/lib/supabase.js).


create policy "tasks insert" on tasks for insert with check (exists (select 1 from users u3 where u3.id = auth.uid() and u3.status = 'active' and u3.team_id = tasks.team_id));
create policy "tasks update" on tasks for update using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.status = 'active' and u3.team_id = tasks.team_id)) with check (exists (select 1 from users u3 where u3.id = auth.uid() and u3.status = 'active' and u3.team_id = tasks.team_id));
create policy "tasks delete" on tasks for delete using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.status = 'active' and u3.team_id = tasks.team_id));

-- 1.2c RLS tulis tabel projects/docs/snippets/messages/polls/activity —
-- mengikuti pola tasks/attendance (keanggotaan tim via auth.uid(); alias
-- unik per tabel: u5..u10). Sebelum perbaikan ini semua policy tabel-tabel
-- tersebut memakai using (true) / with check (true) — temuan High audit
-- ARTEX task 2 (Insecure Supabase RLS Configuration).
create policy "projects insert" on projects for insert with check (exists (select 1 from users u5 where u5.id = auth.uid() and u5.status = 'active' and u5.team_id = projects.team_id));
create policy "projects update" on projects for update using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.status = 'active' and u5.team_id = projects.team_id)) with check (exists (select 1 from users u5 where u5.id = auth.uid() and u5.status = 'active' and u5.team_id = projects.team_id));
create policy "projects delete" on projects for delete using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.status = 'active' and u5.team_id = projects.team_id));

create policy "docs insert" on docs for insert with check (exists (select 1 from users u6 where u6.id = auth.uid() and u6.status = 'active' and u6.team_id = docs.team_id));
create policy "docs update" on docs for update using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.status = 'active' and u6.team_id = docs.team_id)) with check (exists (select 1 from users u6 where u6.id = auth.uid() and u6.status = 'active' and u6.team_id = docs.team_id));
create policy "docs delete" on docs for delete using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.status = 'active' and u6.team_id = docs.team_id));

create policy "snippets insert" on snippets for insert with check (exists (select 1 from users u7 where u7.id = auth.uid() and u7.status = 'active' and u7.team_id = snippets.team_id));
create policy "snippets update" on snippets for update using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.status = 'active' and u7.team_id = snippets.team_id)) with check (exists (select 1 from users u7 where u7.id = auth.uid() and u7.status = 'active' and u7.team_id = snippets.team_id));
create policy "snippets delete" on snippets for delete using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.status = 'active' and u7.team_id = snippets.team_id));

create policy "messages insert" on messages for insert with check (exists (select 1 from users u8 where u8.id = auth.uid() and u8.status = 'active' and u8.team_id = messages.team_id) and messages.user_id = auth.uid()::text);
create policy "messages update" on messages for update using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.status = 'active' and u8.team_id = messages.team_id) and messages.user_id = auth.uid()::text) with check (exists (select 1 from users u8 where u8.id = auth.uid() and u8.status = 'active' and u8.team_id = messages.team_id) and messages.user_id = auth.uid()::text);
create policy "messages delete" on messages for delete using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.status = 'active' and u8.team_id = messages.team_id) and messages.user_id = auth.uid()::text);

create policy "polls insert" on polls for insert with check (exists (select 1 from users u9 where u9.id = auth.uid() and u9.status = 'active' and u9.team_id = polls.team_id));
create policy "polls update" on polls for update using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.status = 'active' and u9.team_id = polls.team_id)) with check (exists (select 1 from users u9 where u9.id = auth.uid() and u9.status = 'active' and u9.team_id = polls.team_id));
create policy "polls delete" on polls for delete using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.status = 'active' and u9.team_id = polls.team_id));

create policy "activity insert" on activity for insert with check (exists (select 1 from users u10 where u10.id = auth.uid() and u10.status = 'active' and u10.team_id = activity.team_id));
create policy "activity update" on activity for update using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.status = 'active' and u10.team_id = activity.team_id)) with check (exists (select 1 from users u10 where u10.id = auth.uid() and u10.status = 'active' and u10.team_id = activity.team_id));
create policy "activity delete" on activity for delete using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.status = 'active' and u10.team_id = activity.team_id));

-- Attendance: mengikuti pola tasks (keanggotaan tim via auth.uid() +
-- status active, lihat catatan 1.2b) — DITAMBAH ikatan aktor (KS-1 A3-F1):
-- user_id baris HARUS = auth.uid() pemanggil, jadi anggota aktif tidak bisa
-- absen masuk atas nama anggota lain atau menutup baris absen orang lain.
-- (B2-F3: ikatan yang sama diterapkan ke policy messages insert/update.)
-- KS2-A3-F1b (KS-3): policy delete attendance juga diikat user_id (sebelumnya
-- hanya keanggotaan tim) — anggota tidak bisa menghapus absen orang lain.
-- Celah yang sama di "messages delete" ikut ditutup di atas.
create policy "attendance access" on attendance for select using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.status = 'active' and u4.team_id = attendance.team_id));
create policy "attendance insert" on attendance for insert with check (exists (select 1 from users u4 where u4.id = auth.uid() and u4.status = 'active' and u4.team_id = attendance.team_id) and attendance.user_id = auth.uid()::text);
create policy "attendance update" on attendance for update using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.status = 'active' and u4.team_id = attendance.team_id) and attendance.user_id = auth.uid()::text) with check (exists (select 1 from users u4 where u4.id = auth.uid() and u4.status = 'active' and u4.team_id = attendance.team_id) and attendance.user_id = auth.uid()::text));
create policy "attendance delete" on attendance for delete using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.status = 'active' and u4.team_id = attendance.team_id) and attendance.user_id = auth.uid()::text);

-- 1.2d Fungsi RPC untuk login pakai username (mode Supabase) + pembatasan laju.
-- Login Supabase Auth butuh email, sedangkan user boleh masuk dengan username
-- ATAU email. Pemetaan username -> email TIDAK bisa lewat SELECT biasa:
-- policy "user access" memblokir baca anonim tabel users (auth.uid() = NULL
-- sebelum login). Fungsi SECURITY DEFINER ini berjalan dengan hak pemiliknya
-- (postgres, melewati RLS) dan HANYA mengembalikan email — tidak ada data
-- lain. search_path dikunci ke public agar tidak bisa dibajak lewat skema
-- lain. Dipakai aplikasi saat login (identifier tanpa '@') dan saat daftar
-- (cek username sudah dipakai).
-- PEMBATASAN LAJU (M-1, 2026-12-02): fungsi ini mengungkapkan alamat email ke
-- pemanggil anonim, jadi pemanggilan dibatasi — per username max 10x / 10
-- menit, per IP max 30x / 10 menit. Bila batas terlampaui fungsi mengembalikan
-- NULL (tidak dapat dibedakan dari "username tidak ditemukan" — tidak memberi
-- sinyal ke pemanggil). Pendaftaran TIDAK PERNAH diblokir throttle ini: bila
-- cek ketersediaan username kena throttle, hasilnya NULL = "tersedia" dan
-- pemeriksaan definitif tetap dilakukan server-side oleh register_member
-- (§1.2e). IP diambil dari header x-forwarded-for bila tersedia; bila tidak
-- ada, hanya batas per username yang berlaku. Fungsi ini VOLATILE (bukan
-- STABLE) karena menulis tabel log. Tabel log TIDAK punya policy RLS
-- (default deny untuk semua peran klien) — hanya fungsi SECURITY DEFINER ini
-- yang menulis/membacanya. Baris log lebih dari 1 hari dihapus tiap pemanggilan.
-- RISIKO SISA (jujur): user enumeration — siapa pun bisa mengecek apakah
-- sebuah username terdaftar (fungsi mengembalikan email atau NULL). Username
-- di aplikasi ini memang identitas tim yang semi-publik (terlihat di tugas,
-- chat, dan daftar anggota). Throttle di atas membatasi pemanenan massal,
-- tetapi tidak menghilangkannya sepenuhnya: IP bersama (NAT kantor / CGNAT
-- operator) berbagi kuota, dan penyerang yang gigih bisa menyebar panggilan
-- ke banyak IP/username. Bila paparan ini tidak dapat diterima, jalurnya
-- adalah memindahkan pemetaan username->email ke server (Edge Function)
-- atau memakai login email saja.
create table username_lookup_log (
  id bigint generated always as identity primary key,
  username_key text not null,
  ip text,
  created_at timestamptz not null default now()
);
alter table username_lookup_log enable row level security;
-- TIDAK ada policy untuk username_lookup_log (sengaja): klien tidak bisa
-- membaca/menulisnya; hanya fungsi SECURITY DEFINER yang mengaksesnya.
-- A2-F1 (KS-1): tanpa index, tiap pemanggilan lookup_email_by_username
-- menjalankan delete + 2x count(*) sebagai sequential scan atas seluruh log.
create index username_lookup_log_username_created_idx on username_lookup_log (username_key, created_at);
create index username_lookup_log_ip_created_idx on username_lookup_log (ip, created_at);
create index username_lookup_log_created_idx on username_lookup_log (created_at);

create or replace function public.lookup_email_by_username(p_username text)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_key text := lower(nullif(btrim(coalesce(p_username, '')), ''));
  v_ip text := null;
  v_headers jsonb;
  v_count int;
begin
  if v_key is null then
    return null;
  end if;
  -- IP pemanggil dari header x-forwarded-for (bila tersedia): entri pertama.
  begin
    v_headers := current_setting('request.headers', true)::jsonb;
    v_ip := nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then
    v_ip := null;
  end;
  -- Bersihkan log lama (hemat tempat).
  delete from public.username_lookup_log where created_at < now() - interval '1 day';
  -- Batas per username: 10x / 10 menit.
  select count(*) into v_count from public.username_lookup_log
    where username_key = v_key and created_at > now() - interval '10 minutes';
  if v_count >= 10 then
    return null;
  end if;
  -- Batas per IP: 30x / 10 menit (bila IP diketahui).
  if v_ip is not null then
    select count(*) into v_count from public.username_lookup_log
      where ip = v_ip and created_at > now() - interval '10 minutes';
    if v_count >= 30 then
      return null;
    end if;
  end if;
  insert into public.username_lookup_log (username_key, ip) values (v_key, v_ip);
  return (select email from public.users where lower(username) = v_key limit 1);
end;
$$;
grant execute on function public.lookup_email_by_username(text) to anon, authenticated;

-- 1.2e Fungsi RPC untuk registrasi & admin (SECURITY DEFINER).
-- Alasan: tabel users dan teams TIDAK PUNYA policy tulis (lihat §1.2b) —
-- insert/update/delete langsung selalu ditolak RLS. Seluruh tulis ke kedua
-- tabel itu lewat fungsi-fungsi di bawah ini, yang berjalan dengan hak
-- pemilik (postgres, melewati RLS) dan memeriksa auth.uid() + peran admin
-- di sisi server. Semua fungsi mengembalikan jsonb: baris hasil, atau
-- {"error": "<kode>"} — aplikasi memetakan kode itu ke pesan ramah.
-- Fungsi-fungsi ini HANYA boleh dipanggil peran `authenticated` (grant di
-- bawah); pemanggil anonim ditolak PostgREST sebelum fungsi berjalan.

-- register_member: dipakai ensureProfileRow saat LOGIN PERTAMA (sesi Auth
-- sudah ada — dengan Confirm email AKTIF, signUp TIDAK memberi sesi, jadi
-- RPC ini tidak bisa dipanggil saat signUp). Menegakkan:
--   * id baris HARUS = auth.uid() pemanggil (tidak bisa memilih id orang lain);
--   * email diambil dari JWT pemanggil (auth.jwt() ->> 'email'), bukan dari
--     parameter — pemanggil tidak bisa mengklaim email orang lain;
--   * username wajib, tanpa '@', unik case-insensitive (dicek eksplisit +
--     backstop unique index — race dua pendaftar bersamaan ditangkap 23505);
--   * tim sudah ada -> member + pending (menunggu persetujuan admin);
--     tim baru/kosong/tidak ditemukan -> buat tim (ID acak) + admin + active;
--   * idempotent: bila baris users untuk UID ini sudah ada, kembalikan
--     baris itu apa adanya (mis. pending) — login() yang memutuskan
--     (pending -> signOut + pesan menunggu persetujuan).
create or replace function public.register_member(p_name text, p_username text, p_team_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := (auth.jwt() ->> 'email');
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_username text := nullif(btrim(coalesce(p_username, '')), '');
  v_team_input text := nullif(btrim(coalesce(p_team_id, '')), '');
  v_row public.users%rowtype;
  v_tid text;
  v_attempts int := 0;
  v_constraint text;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  if v_email is null or v_email = '' then
    return jsonb_build_object('error', 'no_email');
  end if;
  -- Baris sudah ada (idempotent): kembalikan apa adanya.
  select * into v_row from public.users where id = v_uid::text;
  if found then
    return to_jsonb(v_row);
  end if;
  if v_name is null or v_username is null then
    return jsonb_build_object('error', 'invalid_input');
  end if;
  if position('@' in v_username) > 0 then
    return jsonb_build_object('error', 'invalid_username');
  end if;
  -- Username sudah dipakai (case-insensitive)?
  if exists (select 1 from public.users where lower(username) = lower(v_username)) then
    return jsonb_build_object('error', 'username_taken');
  end if;
  -- Tim sudah ada: gabung sebagai member + pending.
  if v_team_input is not null and exists (select 1 from public.teams where id = v_team_input) then
    begin
      insert into public.users (id, team_id, name, username, email, password, role, status)
        values (v_uid::text, v_team_input, v_name, v_username, v_email, null, 'member', 'pending')
        returning * into v_row;
    exception when unique_violation then
      -- Race: baris untuk UID ini ternyata sudah dibuat (mis. klik ganda) —
      -- kembalikan baris itu; bila konfliknya username/email, petakan pesannya.
      select * into v_row from public.users where id = v_uid::text;
      if found then
        return to_jsonb(v_row);
      end if;
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint in ('users_email_key', 'users_email_unique') then
        return jsonb_build_object('error', 'email_taken');
      end if;
      return jsonb_build_object('error', 'username_taken');
    end;
    return to_jsonb(v_row);
  end if;
  -- Tim baru (ID Tim kosong, atau ID yang dimasukkan ternyata belum ada):
  -- pendaftar adalah pendiri tim — buat tim (ID acak dari CSPRNG, 12 hex =
  -- 48 bit, KS-1 A2-F5) + admin + active.
  loop
    v_attempts := v_attempts + 1;
    v_tid := 'T-' || upper(substr(md5(gen_random_uuid()::text), 1, 12));
    begin
      insert into public.teams (id, name) values (v_tid, 'Tim ' || v_username);
      exit;
    exception when unique_violation then
      if v_attempts >= 5 then
        return jsonb_build_object('error', 'team_error');
      end if;
    end;
  end loop;
  begin
    insert into public.users (id, team_id, name, username, email, password, role, status)
      values (v_uid::text, v_tid, v_name, v_username, v_email, null, 'admin', 'active')
      returning * into v_row;
  exception when unique_violation then
    -- A2-F2 (KS-1): race username kalah — tim yang baru dibuat di atas jadi
    -- yatim (tidak ada anggota). Hapus tim itu bila masih kosong, agar tidak
    -- meninggalkan tim kosong permanen yang tak terlihat / tak bisa di-join.
    delete from public.teams where id = v_tid and not exists (select 1 from public.users where team_id = v_tid);
    select * into v_row from public.users where id = v_uid::text;
    if found then
      return to_jsonb(v_row);
    end if;
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint in ('users_email_key', 'users_email_unique') then
      return jsonb_build_object('error', 'email_taken');
    end if;
    return jsonb_build_object('error', 'username_taken');
  end;
  return to_jsonb(v_row);
end;
$$;
grant execute on function public.register_member(text, text, text) to authenticated;
-- A2-F4 (KS-1): CREATE FUNCTION memberi EXECUTE ke PUBLIC secara default —
-- grant `to authenticated` saja tidak membatasi eksekusi ke authenticated.
-- Cabut dari PUBLIC agar hanya peran authenticated yang bisa memanggil.
revoke execute on function public.register_member(text, text, text) from public;

-- admin_update_member: ubah status dan/atau role anggota — HANYA admin AKTIF
-- dari tim yang sama, dan TIDAK BOLEH menargetkan diri sendiri (admin tidak
-- bisa menurunkan/menaikkan dirinya sendiri, sehingga tim tidak pernah
-- kehilangan admin terakhir lewat RPC ini). team_id TIDAK BISA diubah lewat
-- sini (tidak ada parameternya). Dipakai halaman Tim untuk menyetujui anggota
-- (status pending -> active).
create or replace function public.admin_update_member(p_member_id text, p_status text default null, p_role text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.users%rowtype;
  v_target public.users%rowtype;
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_role text := nullif(btrim(coalesce(p_role, '')), '');
begin
  if v_uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  select * into v_me from public.users where id = v_uid::text;
  if not found or v_me.status is distinct from 'active' or v_me.role is distinct from 'admin' then
    return jsonb_build_object('error', 'not_admin');
  end if;
  select * into v_target from public.users where id = nullif(btrim(coalesce(p_member_id, '')), '');
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if v_target.team_id is distinct from v_me.team_id then
    return jsonb_build_object('error', 'not_admin');
  end if;
  if v_target.id = v_me.id then
    return jsonb_build_object('error', 'cannot_self');
  end if;
  if v_status is not null and v_status not in ('active', 'pending') then
    return jsonb_build_object('error', 'invalid_input');
  end if;
  if v_role is not null and v_role not in ('admin', 'member') then
    return jsonb_build_object('error', 'invalid_input');
  end if;
  if v_status is null and v_role is null then
    return jsonb_build_object('error', 'invalid_input');
  end if;
  -- A2-F3 (KS-1): cek admin di atas dilakukan tanpa lock — admin yang
  -- didemosi bersamaan oleh admin lain tetap lolos mutasi (TOCTOU). Penegakan
  -- akhir dilipat ke klausa WHERE: bila pemanggil bukan lagi admin aktif tim
  -- yang sama saat UPDATE jalan, 0 baris terpengaruh -> kembalikan not_admin.
  update public.users
    set status = coalesce(v_status, status),
        role = coalesce(v_role, role)
    where id = v_target.id
      and exists (select 1 from public.users m where m.id = v_uid::text and m.status = 'active' and m.role = 'admin' and m.team_id = v_target.team_id)
    returning * into v_target;
  if not found then
    return jsonb_build_object('error', 'not_admin');
  end if;
  return to_jsonb(v_target);
end;
$$;
grant execute on function public.admin_update_member(text, text, text) to authenticated;
-- A2-F4 (KS-1): cabut EXECUTE default dari PUBLIC (lihat register_member).
revoke execute on function public.admin_update_member(text, text, text) from public;

-- admin_remove_member: hapus anggota dari tim — HANYA admin AKTIF dari tim
-- yang sama, dan TIDAK BOLEH menghapus diri sendiri. Dipakai halaman Tim
-- untuk menolak pendaftar pending.
create or replace function public.admin_remove_member(p_member_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.users%rowtype;
  v_target public.users%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  select * into v_me from public.users where id = v_uid::text;
  if not found or v_me.status is distinct from 'active' or v_me.role is distinct from 'admin' then
    return jsonb_build_object('error', 'not_admin');
  end if;
  select * into v_target from public.users where id = nullif(btrim(coalesce(p_member_id, '')), '');
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if v_target.team_id is distinct from v_me.team_id then
    return jsonb_build_object('error', 'not_admin');
  end if;
  if v_target.id = v_me.id then
    return jsonb_build_object('error', 'cannot_self');
  end if;
  -- A2-F3 (KS-1): recheck admin dilipat ke WHERE seperti admin_update_member
  -- (TOCTOU): bila pemanggil bukan lagi admin aktif tim yang sama, 0 baris
  -- terhapus -> kembalikan not_admin.
  delete from public.users
    where id = v_target.id
      and exists (select 1 from public.users m where m.id = v_uid::text and m.status = 'active' and m.role = 'admin' and m.team_id = v_target.team_id);
  if not found then
    return jsonb_build_object('error', 'not_admin');
  end if;
  return jsonb_build_object('ok', true, 'id', v_target.id);
end;
$$;
grant execute on function public.admin_remove_member(text) to authenticated;
-- A2-F4 (KS-1): cabut EXECUTE default dari PUBLIC (lihat register_member).
revoke execute on function public.admin_remove_member(text) from public;

-- set_own_cred_id: simpan cred_id WebAuthn (fingerprint) — HANYA baris
-- sendiri (id = auth.uid()) dan HANYA kolom cred_id. Dipakai halaman Tim dan
-- Login saat mendaftarkan fingerprint. Update langsung ke users ditolak RLS
-- (tidak ada policy update), jadi penulisan cred_id harus lewat RPC ini.
create or replace function public.set_own_cred_id(p_cred_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred text := nullif(btrim(coalesce(p_cred_id, '')), '');
begin
  if v_uid is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  if v_cred is null then
    return jsonb_build_object('error', 'invalid_input');
  end if;
  update public.users set cred_id = v_cred where id = v_uid::text;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.set_own_cred_id(text) to authenticated;
-- A2-F4 (KS-1): cabut EXECUTE default dari PUBLIC (lihat register_member).
-- lookup_email_by_username sengaja TIDAK dicabut: memang untuk anon.
revoke execute on function public.set_own_cred_id(text) from public;

-- 1.3 Seed Data (Admin Demo)
-- Password seed di bawah ini adalah HASH demo (salt tetap, format
-- "sha256:<saltHex>:<hashHex>"), BUKAN plaintext. Akun demo tetap admin/admin123
-- dan budi/budi123 — hash dihitung dari password tersebut.
insert into teams (id, name) values ('T-DEMO', 'Tim Demo');
insert into users (id, team_id, username, name, password, role) values ('u1', 'T-DEMO', 'admin', 'Admin Lapangan', 'sha256:a1b2c3d4e5f60718293a4b5c6d7e8f90:281e66a51f43debfd0ee80c0ebb6491a60a8fd701130f5ff0aad726ba2219964', 'admin');
insert into users (id, team_id, username, name, password, role) values ('u2', 'T-DEMO', 'budi', 'Budi Lapangan', 'sha256:0f1e2d3c4b5a69788796a5b4c3d2e1f0:58dd275c1dc25301f2537f0c04a939baeab27db975ab57b08f7baf07c12949e4', 'member');
insert into tasks (id, team_id, title, assignee, project) values ('t1', 'T-DEMO', 'Survey lokasi proyek', 'u1', 'Operasional');
