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
  tasks: [],
  projects: [],
  docs: [],
  snippets: [],
  activity: [],
  reports: [],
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
    // Semua koleksi wajib array: DB lama/rusak yang kehilangan satu field
    // (mis. features/announcements) tidak boleh membuat halaman crash.
    for (const k of ['users','teams','tasks','projects','docs','snippets','activity','reports','announcements','attendance','inventory','expenses','messages','polls','channels']) {
      if (!Array.isArray(db[k])) db[k] = s[k] || []
      // Satu elemen rusak (null/primitif) tidak boleh meruntuhkan seluruh DB
      // lalu tertimpa seed: saring per elemen, data lain tetap utuh.
      else db[k] = db[k].filter(x => x && typeof x === 'object')
    }
    if (!db.features || typeof db.features !== 'object') db.features = s.features
    else for (const k of Object.keys(s.features)) if (typeof db.features[k] !== 'boolean') db.features[k] = s.features[k]
    if (!db.users.length) db.users = s.users
    if (!db.teams.length) db.teams = s.teams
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
    // Dummy seed lama dihapus persis id+judulnya; data asli tidak disentuh.
    const dummyTugas = { t1:'Survey lokasi proyek Cibinong', t2:'Kirim laporan mingguan', t3:'Sinkronisasi data sensor' }
    db.tasks = (db.tasks||[]).filter(t => dummyTugas[t.id] !== t.title)
    db.projects = (db.projects||[]).filter(x => !(x.id==='p1' && x.name==='Proyek Demo'))
    db.docs = (db.docs||[]).filter(x => !(x.id==='d1' && x.title==='Catatan Rapat Kick-off'))
    for (const p of db.polls) { if (!Array.isArray(p.options)) p.options = []; if (!p.votes || typeof p.votes !== 'object') p.votes = {}; p.q = String(p.q || p.title || p.question || '') }
    for (const d of db.docs) d.title = String(d.title || '')
    for (const u of db.users) { u.name = String(u.name || ''); u.username = String(u.username || '') }
    for (const m of db.messages) { m.text = String(m.text || ''); m.name = String(m.name || '') }
    return db
  } catch { return seed() }
}
// C1-F1 (KS-1): simpan bisa gagal (QuotaExceededError — mis. lampiran chat
// menumpuk). Jangan lempar ke pemanggil sampai handler mati: kembalikan
// false agar pemanggil bisa memberi tahu pengguna; state in-memory tetap jalan.
export function saveDB(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true }
  catch (e) {
    console.warn('saveDB gagal (penyimpanan browser penuh?):', e)
    // Jangan diam: halaman yang tidak memeriksa nilai balik tetap
    // memberi tahu pengguna lewat toast Shell (bila Shell terpasang).
    try { window.dispatchEvent(new CustomEvent('zk-toast', { detail: 'Gagal menyimpan — penyimpanan browser penuh. Hapus lampiran/pesan lama lalu coba lagi.' })) } catch {}
    return false
  }
}
export function logAct(db, actor, action, icon='activity') {
  db.activity = [{ id:'a'+Date.now(), teamId:actor.teamId, actor:actor.name, action, icon, at:new Date().toISOString() }, ...(db.activity||[])].slice(0,80)
}
export async function login(username, password) {
  const db = loadDB()
  const u = db.users.find(x=>x.username.toLowerCase()===String(username||'').trim().toLowerCase())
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
  name = String(name || '').trim(); username = String(username || '').trim(); teamId = String(teamId || '').trim()
  if (!name || !username) return { error: 'Nama dan username wajib diisi' }
  if (/[@\s]/.test(username)) return { error: 'Username tidak boleh mengandung @ atau spasi' }
  if (!password || password.length < 6) return { error: 'Kata sandi minimal 6 karakter' }
  const db = loadDB()
  if (db.users.some(x=>x.username.toLowerCase()===username.toLowerCase())) return { error:'Username sudah dipakai' }
  const teamExists = teamId && db.teams.some(t=>t.id===teamId)
  if (teamId && !teamExists) return { error:'ID tim tidak ditemukan. Periksa lagi, atau kosongkan ID tim untuk membuat tim baru.' }
  const tid = teamExists ? teamId : ('T-' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join(''))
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
