-- Supabase Setup Script for Zona Kerja
-- 1. Jalankan ini di SQL Editor Supabase

-- 1.1 Tabel
create table teams (id text primary key, name text, created_at timestamptz default now());
create table users (
  id text primary key,
  team_id text references teams(id),
  username text unique,
  name text,
  password text, -- menyimpan hash "sha256:<saltHex>:<hashHex>", BUKAN plaintext
  cred_id text, -- id kredensial WebAuthn (fingerprint) pengguna, bila terdaftar
  role text default 'member',
  status text default 'active',
  google_email text,
  created_at timestamptz default now()
);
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
  id text primary key,
  team_id text references teams(id),
  user_id text,
  in_at bigint, -- epoch ms saat absen masuk (`in` tidak bisa jadi nama kolom: kata kunci SQL)
  out_at bigint, -- epoch ms saat absen pulang, null bila belum pulang
  method_in text, -- 'fingerprint' | 'password': cara verifikasi saat absen masuk
  method_out text, -- cara verifikasi saat absen pulang
  created_at timestamptz default now()
);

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

create policy "team access" on teams for select using (exists (select 1 from users where users.id = auth.uid() and users.team_id = teams.id));
create policy "user access" on users for select using (exists (select 1 from users u2 where u2.id = auth.uid() and u2.team_id = users.team_id));
create policy "tasks access" on tasks for select using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.team_id = tasks.team_id));
create policy "projects access" on projects for select using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.team_id = projects.team_id));
create policy "docs access" on docs for select using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.team_id = docs.team_id));
create policy "snippets access" on snippets for select using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.team_id = snippets.team_id));
create policy "messages access" on messages for select using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.team_id = messages.team_id));
create policy "polls access" on polls for select using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.team_id = polls.team_id));
create policy "activity access" on activity for select using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.team_id = activity.team_id));

-- 1.2b RLS tulis (insert/update/delete) — sejajar dengan policy select di atas.
-- Catatan: predikat berbasis auth.uid() hanya berlaku bila memakai Supabase Auth;
-- aplikasi saat ini memakai anon key + sesi lokal, jadi tulis lewat RLS baru
-- aktif penuh setelah Supabase Auth diadopsi. RLS tetap AKTIF (tidak dimatikan).
-- Pengecualian: INSERT users dan INSERT teams dibiarkan terbuka karena
-- pendaftaran / pembuatan tim membuat baris pertama sebelum ada sesi
-- terautentikasi apa pun (bootstrap). Update/delete tetap dibatasi keanggotaan tim.
-- Alasan konkret (terverifikasi di src/lib/supabase.js, fungsi register()):
-- aplikasi TIDAK memakai Supabase Auth — login memakai hash SHA-256 + sesi
-- lokal, dan semua panggilan Supabase memakai anon key tanpa sesi, sehingga
-- saat register() berjalan auth.uid() bernilai NULL. register() lebih dulu
-- INSERT teams (tim baru) lalu INSERT users (anggota baru, status 'pending'
-- bila tim sudah ada, 'active' bila tim baru dibuat); policy berbasis
-- auth.uid() di kedua INSERT itu akan memblokir pendaftaran sepenuhnya.
-- RISIKO SISA yang diterima dengan sadar: with check (true) berarti pemanggil
-- API langsung bisa INSERT users ke tim mana pun (termasuk status 'active');
-- aplikasi sendiri selalu menulis status 'pending' untuk tim yang sudah ada
-- dan persetujuan admin diperlukan (src/pages/Team.jsx). Perbaikan menyeluruh
-- butuh Supabase Auth atau fungsi RPC SECURITY DEFINER khusus registrasi —
-- di luar cakupan perbaikan ini.
create policy "team insert" on teams for insert with check (true);
create policy "team update" on teams for update using (exists (select 1 from users where users.id = auth.uid() and users.team_id = teams.id)) with check (exists (select 1 from users where users.id = auth.uid() and users.team_id = teams.id));
create policy "team delete" on teams for delete using (exists (select 1 from users where users.id = auth.uid() and users.team_id = teams.id));

create policy "user insert" on users for insert with check (true);
create policy "user update" on users for update using (exists (select 1 from users u2 where u2.id = auth.uid() and u2.team_id = users.team_id)) with check (exists (select 1 from users u2 where u2.id = auth.uid() and u2.team_id = users.team_id));
create policy "user delete" on users for delete using (exists (select 1 from users u2 where u2.id = auth.uid() and u2.team_id = users.team_id));

create policy "tasks insert" on tasks for insert with check (exists (select 1 from users u3 where u3.id = auth.uid() and u3.team_id = tasks.team_id));
create policy "tasks update" on tasks for update using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.team_id = tasks.team_id)) with check (exists (select 1 from users u3 where u3.id = auth.uid() and u3.team_id = tasks.team_id));
create policy "tasks delete" on tasks for delete using (exists (select 1 from users u3 where u3.id = auth.uid() and u3.team_id = tasks.team_id));

-- 1.2c RLS tulis tabel projects/docs/snippets/messages/polls/activity —
-- mengikuti pola tasks/attendance (keanggotaan tim via auth.uid(); alias
-- unik per tabel: u5..u10). Sebelum perbaikan ini semua policy tabel-tabel
-- tersebut memakai using (true) / with check (true) — temuan High audit
-- ARTEX task 2 (Insecure Supabase RLS Configuration).
create policy "projects insert" on projects for insert with check (exists (select 1 from users u5 where u5.id = auth.uid() and u5.team_id = projects.team_id));
create policy "projects update" on projects for update using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.team_id = projects.team_id)) with check (exists (select 1 from users u5 where u5.id = auth.uid() and u5.team_id = projects.team_id));
create policy "projects delete" on projects for delete using (exists (select 1 from users u5 where u5.id = auth.uid() and u5.team_id = projects.team_id));

create policy "docs insert" on docs for insert with check (exists (select 1 from users u6 where u6.id = auth.uid() and u6.team_id = docs.team_id));
create policy "docs update" on docs for update using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.team_id = docs.team_id)) with check (exists (select 1 from users u6 where u6.id = auth.uid() and u6.team_id = docs.team_id));
create policy "docs delete" on docs for delete using (exists (select 1 from users u6 where u6.id = auth.uid() and u6.team_id = docs.team_id));

create policy "snippets insert" on snippets for insert with check (exists (select 1 from users u7 where u7.id = auth.uid() and u7.team_id = snippets.team_id));
create policy "snippets update" on snippets for update using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.team_id = snippets.team_id)) with check (exists (select 1 from users u7 where u7.id = auth.uid() and u7.team_id = snippets.team_id));
create policy "snippets delete" on snippets for delete using (exists (select 1 from users u7 where u7.id = auth.uid() and u7.team_id = snippets.team_id));

create policy "messages insert" on messages for insert with check (exists (select 1 from users u8 where u8.id = auth.uid() and u8.team_id = messages.team_id));
create policy "messages update" on messages for update using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.team_id = messages.team_id)) with check (exists (select 1 from users u8 where u8.id = auth.uid() and u8.team_id = messages.team_id));
create policy "messages delete" on messages for delete using (exists (select 1 from users u8 where u8.id = auth.uid() and u8.team_id = messages.team_id));

create policy "polls insert" on polls for insert with check (exists (select 1 from users u9 where u9.id = auth.uid() and u9.team_id = polls.team_id));
create policy "polls update" on polls for update using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.team_id = polls.team_id)) with check (exists (select 1 from users u9 where u9.id = auth.uid() and u9.team_id = polls.team_id));
create policy "polls delete" on polls for delete using (exists (select 1 from users u9 where u9.id = auth.uid() and u9.team_id = polls.team_id));

create policy "activity insert" on activity for insert with check (exists (select 1 from users u10 where u10.id = auth.uid() and u10.team_id = activity.team_id));
create policy "activity update" on activity for update using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.team_id = activity.team_id)) with check (exists (select 1 from users u10 where u10.id = auth.uid() and u10.team_id = activity.team_id));
create policy "activity delete" on activity for delete using (exists (select 1 from users u10 where u10.id = auth.uid() and u10.team_id = activity.team_id));

-- Attendance: mengikuti pola tasks (keanggotaan tim via auth.uid()).
-- Sama seperti policy tasks di atas: predikat auth.uid() baru aktif penuh
-- setelah Supabase Auth diadopsi (lihat catatan 1.2b) — RLS tetap AKTIF.
create policy "attendance access" on attendance for select using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.team_id = attendance.team_id));
create policy "attendance insert" on attendance for insert with check (exists (select 1 from users u4 where u4.id = auth.uid() and u4.team_id = attendance.team_id));
create policy "attendance update" on attendance for update using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.team_id = attendance.team_id)) with check (exists (select 1 from users u4 where u4.id = auth.uid() and u4.team_id = attendance.team_id));
create policy "attendance delete" on attendance for delete using (exists (select 1 from users u4 where u4.id = auth.uid() and u4.team_id = attendance.team_id));

-- 1.3 Seed Data (Admin Demo)
-- Password seed di bawah ini adalah HASH demo (salt tetap, format
-- "sha256:<saltHex>:<hashHex>"), BUKAN plaintext. Akun demo tetap admin/admin123
-- dan budi/budi123 — hash dihitung dari password tersebut.
insert into teams (id, name) values ('T-DEMO', 'Tim Demo');
insert into users (id, team_id, username, name, password, role) values ('u1', 'T-DEMO', 'admin', 'Admin Lapangan', 'sha256:a1b2c3d4e5f60718293a4b5c6d7e8f90:281e66a51f43debfd0ee80c0ebb6491a60a8fd701130f5ff0aad726ba2219964', 'admin');
insert into users (id, team_id, username, name, password, role) values ('u2', 'T-DEMO', 'budi', 'Budi Lapangan', 'sha256:0f1e2d3c4b5a69788796a5b4c3d2e1f0:58dd275c1dc25301f2537f0c04a939baeab27db975ab57b08f7baf07c12949e4', 'member');
insert into tasks (id, team_id, title, assignee, project) values ('t1', 'T-DEMO', 'Survey lokasi proyek', 'u1', 'Operasional');
