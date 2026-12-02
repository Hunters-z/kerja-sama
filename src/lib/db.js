// Data layer Kerja Sama: localStorage multi-user (demo) — adapter Supabase menyusul.
import { hashPassword, checkPassword, isHashedPassword } from './crypto.js'
const KEY = 'zona_kerja_db_v1'
// Password seed sudah berupa hash SHA-256 (salt tetap, kredensial demo publik).
// Hash = SHA-256(saltHex + ':' + password), format "sha256:<saltHex>:<hashHex>".
const seed = () => ({
  users: [
    // role: admin | member; status: active | pending
    { id:'u1', name:'Admin Lapangan', username:'admin', password:'sha256:a1b2c3d4e5f60718293a4b5c6d7e8f90:281e66a51f43debfd0ee80c0ebb6491a60a8fd701130f5ff0aad726ba2219964', role:'admin', teamId:'T-DEMO', status:'active', credId:null },
    { id:'u2', name:'Budi Lapangan', username:'budi', password:'sha256:0f1e2d3c4b5a69788796a5b4c3d2e1f0:58dd275c1dc25301f2537f0c04a939baeab27db975ab57b08f7baf07c12949e4', role:'member', teamId:'T-DEMO', status:'active', credId:null },
  ],
  teams: [{ id:'T-DEMO', name:'Tim Demo', adminId:'u1' }],
  tasks: [
    { id:'t1', teamId:'T-DEMO', title:'Survey lokasi proyek Cibinong', assignee:'u2', status:'On Progress', priority:'Tinggi', project:'Operasional', pinned:false, deadline: new Date(Date.now()+864e5).toISOString().slice(0,10), note:'', subtasks:[] },
    { id:'t2', teamId:'T-DEMO', title:'Kirim laporan mingguan', assignee:'u2', status:'To Do', priority:'Sedang', project:'Operasional', pinned:true, deadline: new Date(Date.now()+3*864e5).toISOString().slice(0,10), note:'', subtasks:[] },
    { id:'t3', teamId:'T-DEMO', title:'Sinkronisasi data sensor', assignee:'u1', status:'Done', priority:'Rendah', project:'Proyek Demo', pinned:false, deadline: new Date(Date.now()-864e5).toISOString().slice(0,10), note:'', subtasks:[] },
  ],
  projects: [
    { id:'p1', teamId:'T-DEMO', name:'Proyek Demo', description:'Contoh proyek untuk melacak progres pekerjaan tim.', deadline: new Date(Date.now()+14*864e5).toISOString().slice(0,10) },
    { id:'p2', teamId:'T-DEMO', name:'Operasional', description:'Pekerjaan rutin & koordinasi harian tim.', deadline: '' },
  ],
  docs: [
    { id:'d1', teamId:'T-DEMO', icon:'file-text', title:'Catatan Rapat Kick-off', category:'Rapat & Koordinasi', pic:'Admin Lapangan', updatedAt:'Baru saja',
      blocks: [
        { id:'b1', type:'h1', content:'Agenda & Peserta Rapat' },
        { id:'b2', type:'paragraph', content:'Konteks singkat dan tujuan utama pertemuan.' },
        { id:'b3', type:'todo', checked:false, content:'Tindak lanjut 1 — PIC & Tenggat Waktu' },
      ] },
  ],
  snippets: [
    { id:'s1', teamId:'T-DEMO', title:'Template Laporan', content:'Progress: \nKendala: \nRencana besok: ' },
  ],
  activity: [
    { id:'a1', teamId:'T-DEMO', actor:'Sistem', action:'Ruang kerja dibuat', icon:'sparkles', at:new Date().toISOString() },
  ],
  reports: [
    { id:'r1', teamId:'T-DEMO', userId:'u2', title:'Laporan mingguan #1', body:'Progress survey 70%, kendala cuaca.', at:new Date().toISOString() },
  ],
  features: { announcements: true, attendance: true, inventory: false, expenses: false, chat: true },
  announcements: [],
  attendance: [],
  inventory: [],
  expenses: [],
  messages: [],
  polls: [],
  session: null,
})

export function loadDB() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY))
    if (!db) return seed()
    // migrasi: pastikan field baru ada
    const s = seed()
    for (const k of ['projects','docs','snippets','activity','polls','messages'])
      if (!Array.isArray(db[k])) db[k] = s[k]
    for (const t of db.tasks || []) {
      if (!t.subtasks) t.subtasks = []
      if (!t.priority) t.priority = 'Sedang'
      if (!t.project) t.project = 'Operasional'
      if (t.pinned === undefined) t.pinned = false
      // KS3-IDOR-2b/2c: tugas lama tanpa createdBy — isi dari assignee
      // (PIC) agar penjaga pembuat-atau-admin di Tasks.jsx tidak
      // mengunci tugas seed/demo yang sudah ada.
      if (!t.createdBy) t.createdBy = t.assignee || null
    }
    // migrasi: dokumen lama tanpa blocks (mis. dari Quick Note) — ubah `content`
    // menjadi satu blok paragraf agar halaman Dokumen tidak crash
    for (const d of db.docs || []) {
      if (!Array.isArray(d.blocks)) {
        d.blocks = d.content ? [{ id:'b'+d.id+'-legacy', type:'paragraph', content:d.content }] : []
      }
      if (!d.pic) d.pic = ''
      if (!d.category) d.category = 'Umum'
      if (!d.updatedAt) d.updatedAt = 'Baru saja'
    }
    return db
  } catch { return seed() }
}
// C1-F1 (KS-1): simpan bisa gagal (QuotaExceededError — mis. lampiran chat
// menumpuk). Jangan lempar ke pemanggil sampai handler mati: kembalikan
// false agar pemanggil bisa memberi tahu pengguna; state in-memory tetap jalan.
export function saveDB(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true }
  catch (e) { console.warn('saveDB gagal (penyimpanan browser penuh?):', e); return false }
}
export function logAct(db, actor, action, icon='activity') {
  db.activity = [{ id:'a'+Date.now(), teamId:actor.teamId, actor:actor.name, action, icon, at:new Date().toISOString() }, ...(db.activity||[])].slice(0,80)
}
export async function login(username, password) {
  const db = loadDB()
  const u = db.users.find(x=>x.username.toLowerCase()===username.toLowerCase())
  if (!u) return { error:'Username atau password salah' }
  const legacy = !isHashedPassword(u.password)
  if (!(await checkPassword(password, u.password))) return { error:'Username atau password salah' }
  if (legacy) { // upgrade sekali jalan: password plaintext lama ditulis ulang sebagai hash
    u.password = await hashPassword(password); saveDB(db)
  }
  if (u.status!=='active') return { error:'Akun masih menunggu persetujuan admin' }
  db.session = u.id; saveDB(db); return { user:u }
}
export async function register({name, username, password, teamId}) {
  const db = loadDB()
  if (db.users.some(x=>x.username.toLowerCase()===username.toLowerCase())) return { error:'Username sudah dipakai' }
  const teamExists = teamId && db.teams.some(t=>t.id===teamId)
  const tid = teamExists ? teamId : ('T-'+Math.random().toString(36).slice(2,7).toUpperCase())
  const uid = 'u'+Date.now()
  // Gabung tim yang sudah ada -> member + pending (menunggu persetujuan admin tim).
  // Tanpa ID Tim -> buat tim baru, pendaftar adalah pendiri tim: admin + active.
  const role = teamExists ? 'member' : 'admin'
  const status = teamExists ? 'pending' : 'active'
  if (!teamExists) db.teams.push({ id:tid, name:'Tim '+username, adminId:uid })
  const u = { id:uid, name, username, password: await hashPassword(password), role, teamId:tid, status, credId:null }
  db.users.push(u)
  if (status === 'active') db.session = u.id
  saveDB(db)
  return { user:u, pending: status === 'pending' }
}
export function currentUser() {
  const db = loadDB()
  return db.users.find(u=>u.id===db.session) || null
}
export function logout() { const db=loadDB(); db.session=null; saveDB(db)
  // Hapus juga SESSION_KEY (ditulis setCurrentUser di supabase.js) agar tidak
  // ada kunci sesi usang yang tersisa setelah logout.
  try { localStorage.removeItem('zona_kerja_session_v1') } catch {} }
