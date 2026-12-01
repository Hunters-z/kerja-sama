import { createClient } from '@supabase/supabase-js'
import { loadDB, saveDB } from './db.js'
import { hashPassword, checkPassword, isHashedPassword } from './crypto.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

const SESSION_KEY = 'zona_kerja_session_v1'
export const isSupabaseMode = () => !!import.meta.env.VITE_SUPABASE_URL && !import.meta.env.VITE_SUPABASE_URL.includes('placeholder')

export async function getCurrentUser() {
  const uid = localStorage.getItem(SESSION_KEY)
  if (!uid) return null

  if (!isSupabaseMode()) {
    try {
      const raw = localStorage.getItem('zona_kerja_db_v1')
      if (raw) {
        const db = JSON.parse(raw)
        const u = db.users?.find(x => x.id === uid)
        if (u) return { ...u, team_id: u.teamId || 'T-DEMO' }
      }
    } catch {}
    // Fallback default admin user jika localStorage kosong
    return { id: 'u-admin', team_id: 'T-DEMO', name: 'Admin Demo', username: 'admin', role: 'admin' }
  }

  // .limit(1) (bukan .single()): PostgREST mengembalikan 406 bila .single()
  // tidak menemukan baris — 406 itu muncul sebagai console error di browser
  // walau aplikasi menanganinya dengan benar. limit(1) mengembalikan [] + 200.
  const { data, error } = await supabase.from('users').select('*').eq('id', uid).limit(1)
  const row = (data || [])[0]
  if (error || !row) return null
  return row
}

export async function setCurrentUser(user) {
  if (user) {
    localStorage.setItem(SESSION_KEY, user.id)
    mirrorLocalSession(user)
  } else {
    localStorage.removeItem(SESSION_KEY)
    clearLocalSession()
  }
}

// Jembatan mode Supabase -> penyimpanan lokal: halaman-halaman lain (Shell, Tim,
// Tugas, dsb.) masih membaca sesi & data dari zona_kerja_db_v1, jadi sesi Supabase
// dicerminkan ke sana agar Guard dan menu tetap konsisten.
function mirrorLocalSession(user) {
  try {
    const db = loadDB()
    const i = db.users.findIndex(x => x.id === user.id)
    const local = { id: user.id, name: user.name, username: user.username, password: user.password || '', role: user.role, teamId: user.team_id || user.teamId, status: user.status || 'active', credId: user.cred_id || user.credId || null }
    if (i >= 0) db.users[i] = { ...db.users[i], ...local }
    else db.users.push(local)
    if (!db.teams.some(t => t.id === local.teamId)) db.teams.push({ id: local.teamId, name: 'Tim ' + local.teamId, adminId: user.id })
    db.session = user.id
    saveDB(db)
  } catch {}
}
function clearLocalSession() {
  try {
    const raw = localStorage.getItem('zona_kerja_db_v1')
    if (!raw) return
    const db = JSON.parse(raw)
    db.session = null
    localStorage.setItem('zona_kerja_db_v1', JSON.stringify(db))
  } catch {}
}

// Password TIDAK PERNAH dibandingkan sebagai plaintext dan TIDAK PERNAH dikirim
// sebagai plaintext ke Supabase: ambil baris user berdasarkan username, lalu
// verifikasi hash di sisi klien (kolom `password` menyimpan "sha256:<salt>:<hash>").
export async function login(username, password) {
  if (!isSupabaseMode()) {
    const db = loadDB()
    const found = db.users.find(x => x.username.toLowerCase() === username.toLowerCase())
    if (!found) return { error: 'Username atau password salah (Coba: admin / admin123)' }
    const legacy = !isHashedPassword(found.password)
    if (!(await checkPassword(password, found.password))) return { error: 'Username atau password salah (Coba: admin / admin123)' }
    if (legacy) { found.password = await hashPassword(password); saveDB(db) }
    if (found.status !== 'active') return { error: 'Akun masih menunggu persetujuan admin' }
    await setCurrentUser(found)
    return { user: found }
  }

  const { data: rows, error } = await supabase.from('users').select('*').ilike('username', username).limit(1)
  const data = (rows || [])[0]
  if (error || !data) return { error: 'Username atau password salah' }
  const legacy = !isHashedPassword(data.password)
  if (!(await checkPassword(password, data.password))) return { error: 'Username atau password salah' }
  if (legacy) { // upgrade sekali jalan
    await supabase.from('users').update({ password: await hashPassword(password) }).eq('id', data.id)
  }
  if (data.status !== 'active') return { error: 'Akun masih menunggu persetujuan admin' }
  await setCurrentUser(data)
  return { user: data }
}

export async function register({ name, username, password, teamId }) {
  const hashed = await hashPassword(password)
  if (!isSupabaseMode()) {
    const db = loadDB()
    if (db.users.find(x => x.username.toLowerCase() === username.toLowerCase())) {
      return { error: 'Username sudah dipakai' }
    }
    const teamExists = teamId && db.teams.some(t => t.id === teamId)
    const tid = teamExists ? teamId : ('T-' + Math.random().toString(36).slice(2, 7).toUpperCase())
    const uid = 'u' + Date.now()
    const newUser = {
      id: uid, team_id: tid, teamId: tid, name, username, password: hashed,
      role: teamExists ? 'member' : 'admin', status: teamExists ? 'pending' : 'active', credId: null,
    }
    if (!teamExists) db.teams.push({ id: tid, name: 'Tim ' + username, adminId: uid })
    db.users.push(newUser)
    localStorage.setItem('zona_kerja_db_v1', JSON.stringify(db))
    if (newUser.status === 'active') await setCurrentUser(newUser)
    return { user: newUser, pending: newUser.status === 'pending' }
  }

  const teamRows = (await supabase.from('teams').select('id').eq('id', teamId).limit(1)).data
  const teamExists = !!teamId && Array.isArray(teamRows) && teamRows.length > 0
  const tid = teamExists ? teamId : ('T-' + Math.random().toString(36).slice(2, 7).toUpperCase())
  if (!teamExists) {
    const { error: teamErr } = await supabase.from('teams').insert([{ id: tid, name: 'Tim ' + username }])
    if (teamErr) return { error: teamErr.message }
  }
  const newUserId = 'u' + Date.now()
  const { data: newUser, error } = await supabase.from('users').insert([{
    id: newUserId, team_id: tid, name, username, password: hashed,
    role: teamExists ? 'member' : 'admin', status: teamExists ? 'pending' : 'active',
  }]).select().single()
  if (error) return { error: error.message }
  if (newUser.status === 'active') await setCurrentUser(newUser)
  return { user: newUser, pending: newUser.status === 'pending' }
}

export async function logout() {
  localStorage.removeItem(SESSION_KEY)
  clearLocalSession()
}

// Simpan credId WebAuthn ke kolom users.cred_id (mode Supabase saja).
// Mode lokal sudah menyimpannya di localStorage lewat Team/Login.
export async function saveCredId(userId, credId) {
  if (!isSupabaseMode()) return
  await supabase.from('users').update({ cred_id: credId }).eq('id', userId)
}

// ---- Attendance online (tabel attendance) ----
// Bentuk baris Supabase <-> record lokal:
//   {id, team_id, user_id, in_at, out_at, method_in, method_out}
//   <-> {userId, in, out, methodIn, methodOut, _attId}
// `in`/`out` tidak bisa jadi nama kolom (kata kunci SQL) — dipakai in_at/out_at
// (epoch ms, sama seperti record lokal). _attId dipakai untuk update
// absen pulang. Mode lokal: fungsi mengembalikan null -> pemanggil memakai
// localStorage seperti biasa.
export function attendanceRowToLocal(row) {
  if (!row) return null
  return { userId: row.user_id, in: row.in_at, out: row.out_at ?? null,
           methodIn: row.method_in ?? null, methodOut: row.method_out ?? null, _attId: row.id }
}

export async function fetchAttendance(teamId) {
  if (!isSupabaseMode()) return null
  const { data, error } = await supabase.from('attendance').select('*').eq('team_id', teamId).order('in_at', { ascending: false })
  if (error) return { error: error.message }
  return { rows: (data || []).map(attendanceRowToLocal) }
}

export async function recordAttendanceCheckIn({ id, teamId, userId, method }) {
  if (!isSupabaseMode()) return null
  const row = { id: id || ('a' + Date.now()), team_id: teamId, user_id: userId,
                in_at: Date.now(), out_at: null, method_in: method, method_out: null }
  const { data, error } = await supabase.from('attendance').insert([row]).select()
  if (error) return { error: error.message }
  return { row: attendanceRowToLocal((data || [])[0] || row) }
}

export async function recordAttendanceCheckOut(attId, method) {
  if (!isSupabaseMode()) return null
  const { data, error } = await supabase.from('attendance').update({ out_at: Date.now(), method_out: method }).eq('id', attId).select()
  if (error) return { error: error.message }
  return { row: attendanceRowToLocal((data || [])[0] || null) }
}

// Seed data demo sungguhan via Supabase client. Idempotent: bila tim sudah punya
// tugas, tidak ada yang ditulis. Mode lokal mengembalikan false (seed lokal
// sudah ditangani db.js).
export async function seedDemoData(teamId) {
  if (!isSupabaseMode()) return { seeded: false, reason: 'mode lokal' }
  const { count } = await supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('team_id', teamId)
  if ((count || 0) > 0) return { seeded: false, reason: 'data sudah ada' }

  await supabase.from('teams').upsert([{ id: teamId, name: 'Tim Demo' }], { onConflict: 'id' })
  const { data: existingUsers } = await supabase.from('users').select('id').eq('team_id', teamId)
  if (!existingUsers || existingUsers.length === 0) {
    await supabase.from('users').upsert([
      { id: 'u1', team_id: teamId, username: 'admin', name: 'Admin Lapangan', password: await hashPassword('admin123'), role: 'admin', status: 'active' },
      { id: 'u2', team_id: teamId, username: 'budi', name: 'Budi Lapangan', password: await hashPassword('budi123'), role: 'member', status: 'active' },
    ], { onConflict: 'id' })
  }
  const today = new Date().toISOString().slice(0, 10)
  const plus = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
  await supabase.from('projects').upsert([
    { id: 'p1', team_id: teamId, name: 'Proyek Demo', description: 'Contoh proyek untuk melacak progres pekerjaan tim.', deadline: plus(14) },
    { id: 'p2', team_id: teamId, name: 'Operasional', description: 'Pekerjaan rutin & koordinasi harian tim.', deadline: '' },
  ], { onConflict: 'id' })
  await supabase.from('tasks').upsert([
    { id: 't1', team_id: teamId, title: 'Survey lokasi proyek Cibinong', assignee: 'u2', status: 'On Progress', priority: 'Tinggi', project: 'Operasional', pinned: false, deadline: plus(1), note: '', subtasks: [] },
    { id: 't2', team_id: teamId, title: 'Kirim laporan mingguan', assignee: 'u2', status: 'To Do', priority: 'Sedang', project: 'Operasional', pinned: true, deadline: plus(3), note: '', subtasks: [] },
    { id: 't3', team_id: teamId, title: 'Sinkronisasi data sensor', assignee: 'u1', status: 'Done', priority: 'Rendah', project: 'Proyek Demo', pinned: false, deadline: plus(-1), note: '', subtasks: [] },
  ], { onConflict: 'id' })
  await supabase.from('docs').upsert([
    { id: 'd1', team_id: teamId, title: 'Catatan Rapat Kick-off', category: 'Rapat & Koordinasi', pic: 'Admin Lapangan', updated_at: 'Baru saja',
      blocks: [
        { id: 'b1', type: 'h1', content: 'Agenda & Peserta Rapat' },
        { id: 'b2', type: 'paragraph', content: 'Konteks singkat dan tujuan utama pertemuan.' },
        { id: 'b3', type: 'todo', checked: false, content: 'Tindak lanjut 1 — PIC & Tenggat Waktu' },
      ] },
  ], { onConflict: 'id' })
  return { seeded: true }
}

export async function logAct() {}
