import { createClient } from '@supabase/supabase-js'
import { loadDB, saveDB } from './db.js'
import { hashPassword, checkPassword, isHashedPassword } from './crypto.js'
import { friendlyAuthError, retryAfterSeconds } from './authErrors.js'
import { enroll as webauthnEnroll, verifyPrf } from './webauthn.js'
import { readVault, clearVault, createVault, openVault, resealVault, hasVaultKey, forgetVaultKey, b64urlToBytes } from './fpVault.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

const SESSION_KEY = 'zona_kerja_session_v1'
export const isSupabaseMode = () => !!import.meta.env.VITE_SUPABASE_URL && !import.meta.env.VITE_SUPABASE_URL.includes('placeholder')

// ---- Supabase Auth (mode Supabase saja) ----
// Login/daftar mode Supabase memakai EMAIL BENERAN + kata sandi lewat
// Supabase Auth. "Confirm email" di dashboard Supabase tetap AKTIF (default):
// signUp TIDAK langsung memberi sesi — user harus klik link konfirmasi di
// inbox dulu, baru bisa masuk. Username tetap diminta saat daftar sebagai nama
// tampilan/identitas tim, dan bisa juga dipakai untuk LOGIN: identifier tanpa
// '@' dipetakan dulu ke email lewat RPC SECURITY DEFINER
// lookup_email_by_username (supabase.sql §1.2d), karena RLS memblokir baca
// anonim tabel users.
export function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())
}
const cleanEmail = v => String(v || '').trim().toLowerCase()

// Pemetaan username -> email (mode Supabase saja) lewat fungsi RPC SECURITY
// DEFINER — baca anonim tabel users diblokir RLS, jadi pemetaan tidak bisa
// lewat SELECT biasa. Fungsi hanya mengembalikan email (atau NULL bila
// username tidak ditemukan / RPC gagal, mis. fungsi belum dibuat di database
// lama — lihat catatan migrasi di README). Mengembalikan string email atau null.
// Mengembalikan { email } bila ketemu, { email: null } bila username memang
// tidak ada / kena throttle, dan { email: null, failed: true } bila RPC-nya
// sendiri gagal (mis. fungsi belum dibuat di database lama) — kegagalan RPC
// TIDAK boleh divonis "username tidak ditemukan".
async function lookupEmailByUsername(username) {
  const { data, error } = await supabase.rpc('lookup_email_by_username', { p_username: String(username || '').trim() })
  if (error) return { email: null, failed: true }
  return { email: typeof data === 'string' && data ? data : null }
}

// Buat baris users (dan tim bila perlu) dari metadata akun Auth — dipanggil
// saat login pertama setelah konfirmasi email, karena register() TIDAK menulis
// baris users: saat signUp belum ada sesi, dan user yang tidak pernah
// mengonfirmasi email tidak boleh meninggalkan baris yatim di tabel users.
// Metadata diisi saat signUp: { name, username, teamId }.
// Baris dibuat lewat RPC SECURITY DEFINER register_member (supabase.sql
// §1.2e): insert langsung ke users/teams DITOLAK RLS (tidak ada policy
// tulis), dan hanya RPC yang boleh menegakkan aturan (id = auth.uid(),
// email dari JWT, tim ada, status/role sesuai aturan). Dipanggil saat login
// pertama, ketika sesi Auth sudah ada.
// Mengembalikan { user } atau { error }.
async function ensureProfileRow(authUser) {
  const meta = authUser?.user_metadata || {}
  const name = String(meta.name || '').trim()
  const username = String(meta.username || '').trim()
  const email = authUser.email || ''
  const tidInput = String(meta.teamId || '').trim()
  if (!name || !username || !email) return { error: 'Akun belum lengkap — daftar ulang atau hubungi admin tim' }
  const { data, error } = await supabase.rpc('register_member', {
    p_name: name, p_username: username, p_team_id: tidInput,
  })
  if (error) return { error: error.message }
  if (!data || typeof data !== 'object') return { error: 'Pendaftaran gagal — coba lagi' }
  if (data.error) {
    switch (data.error) {
      case 'username_taken': return { error: 'Username sudah dipakai' }
      case 'team_not_found': return { error: 'ID tim tidak ditemukan. Periksa lagi, atau kosongkan ID tim untuk membuat tim baru.' }
      case 'email_taken': return { error: 'Email sudah terdaftar' }
      case 'not_authenticated': return { error: 'Sesi berakhir — masuk lagi' }
      case 'invalid_input':
      case 'invalid_username': return { error: 'Data pendaftaran belum lengkap atau username tidak valid' }
      default: return { error: 'Pendaftaran gagal — coba lagi' }
    }
  }
  return { user: data }
}

// ID tim acak dari CSPRNG (bukan Math.random): 'T-' + 8 karakter.
// Dipakai cabang lokal register() (mode Supabase memakai ID dari RPC
// register_member yang digenerate server-side).
function randomTeamId() {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // tanpa I, O, 0, 1 (mudah dibaca)
  let s = ''
  for (const b of bytes) s += alphabet[b % alphabet.length]
  return 'T-' + s
}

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
    // B1-F4 (KS-1): sesi ada tapi tidak ada baris lokal yang cocok -> null,
    // bukan demo admin hardcode (dulu: fabrikasi identitas admin diam-diam
    // pada state basi). Akun demo tetap bisa masuk lewat login biasa
    // (seed db.js: u1 admin / u2 budi).
    return null
  }

  // Mode Supabase: sesi Auth adalah sumber kebenaran — tanpa sesi Auth yang
  // sah, auth.uid() = NULL dan RLS memblokir semua baca. Baris users dicari
  // berdasarkan UID Auth (id baris users = id akun Auth). Anggota yang masih
  // 'pending' bukan user aktif: kembalikan null agar Guard/Dashboard
  // memperlakukannya sebagai belum masuk.
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user) return null
  // .limit(1) (bukan .single()): PostgREST mengembalikan 406 bila .single()
  // tidak menemukan baris — 406 itu muncul sebagai console error di browser
  // walau aplikasi menanganinya dengan benar. limit(1) mengembalikan [] + 200.
  const { data, error } = await supabase.from('users').select('*').eq('id', session.user.id).limit(1)
  const row = (data || [])[0]
  if (error || !row) return null
  if (row.status !== 'active') return null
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
    const local = { id: user.id, name: user.name, username: user.username, email: user.email || '', password: '', role: user.role, teamId: user.team_id || user.teamId, status: user.status || 'active', credId: user.cred_id || user.credId || null }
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

// Sinkronkan cermin lokal dengan sesi Auth (mode Supabase saja): bila sesi Auth
// berakhir — kedaluwarsa, atau keluar dari tab lain — bersihkan sesi lokal agar
// Guard (yang membaca cermin lokal) tidak meloloskan user yang sebenarnya sudah
// keluar. SIGNED_IN / TOKEN_REFRESHED tidak butuh aksi: pencerminan dilakukan
// eksplisit oleh setCurrentUser saat login/daftar.
// Token sesi yang sedang tersimpan di browser (sb-*-auth-token), atau null.
function storedRefreshToken() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const v = JSON.parse(localStorage.getItem(k) || 'null')
        if (v?.refresh_token) return v.refresh_token
      }
    }
  } catch {}
  return null
}

// Kunci logout antar-tab: logout berbrankas hanya menghapus sesi dari
// penyimpanan, jadi tab lain tidak menerima SIGNED_OUT. Tanpa kunci ini tab
// lain yang masih terbuka bisa memperbarui (merotasi) token sesi yang sama
// sesudah logout — token di brankas jadi basi dan login sidik jari ditolak
// refresh_token_already_used. Tab yang menerima kunci menghentikan
// auto-refresh dan menghapus sesi lokalnya TANPA signOut.
// Cabut sesi yang baru terbentuk (jalur gagal login/daftar/verifikasi)
// TANPA membunuh brankas fingerprint. signOut() bawaan scope-nya 'global':
// mencabut SEMUA refresh token user di server, termasuk token di brankas
// (dan brankas di perangkat lain) — login sidik jari berikutnya lalu
// ditolak refresh_token_not_found walau brankas baru disegel. Bila brankas
// milik user yang sama, sesi cukup dihapus dari penyimpanan browser;
// selain itu signOut scope 'local' (hanya keluarga sesi ini).
async function revokeSessionUnlessVault(uid) {
  const vault = readVault()
  if (vault && uid && vault.uid === uid) { removeSupabaseSessionLocally(); return }
  try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
}

const FP_LOGOUT_KEY = 'kerja_fp_logout_v1'
// Login sidik jari yang sedang menukar token brankas: selama ini handler
// TOKEN_REFRESHED tidak boleh menerapkan kunci logout (lihat di bawah).
let fpLoginInProgress = false
function setFpLogoutLock(uid) {
  try { localStorage.setItem(FP_LOGOUT_KEY, JSON.stringify({ uid, ts: Date.now() })) } catch {}
}
function clearFpLogoutLock() {
  try { localStorage.removeItem(FP_LOGOUT_KEY) } catch {}
}
function fpLogoutLock() {
  try { return JSON.parse(localStorage.getItem(FP_LOGOUT_KEY) || 'null') } catch { return null }
}
function applyFpLogoutLock() {
  const lock = fpLogoutLock()
  const vault = readVault()
  if (!lock || !vault || lock.uid !== vault.uid) return false
  try { supabase.auth.stopAutoRefresh() } catch {}
  removeSupabaseSessionLocally()
  try { localStorage.removeItem(SESSION_KEY) } catch {}
  clearLocalSession()
  return true
}
if (isSupabaseMode() && typeof window !== 'undefined') {
  window.addEventListener('storage', e => { if (e.key === FP_LOGOUT_KEY && e.newValue) applyFpLogoutLock() })
}

if (isSupabaseMode()) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session)) {
      try { localStorage.removeItem(SESSION_KEY) } catch {}
      clearLocalSession()
    }
    // Refresh token berotasi: segel ulang brankas fingerprint dengan token
    // terbaru selama kuncinya masih di memori (sesudah daftar/login
    // fingerprint). Hanya crypto + localStorage di sini, tanpa panggilan
    // Supabase (menghindari deadlock callback auth).
    if (event === 'TOKEN_REFRESHED' && session?.user && session.refresh_token) {
      // Token hasil rotasi selalu penerus token brankas: segel walau sesi
      // tersimpan sudah dihapus logout (siaran tab lain bisa tiba belakangan).
      resealVault(session.user.id, session.refresh_token, session.user.email).catch(() => {})
      // Kunci logout hanya untuk rotasi dari tab lain sesudah logout.
      // Login sidik jari sendiri menukar token brankas lewat
      // refreshSession(): auth-js menyimpan sesi baru lalu menyiarkan
      // TOKEN_REFRESHED SEBELUM refreshSession() kembali. Bila kunci
      // diterapkan di siaran itu, sesi yang baru disimpan terhapus lagi,
      // query users berikutnya berjalan anonim, RLS mengembalikan []
      // dan login divonis "Akun tidak ditemukan" — padahal kata sandi
      // bisa masuk dan daftar ulang tidak mengubah apa pun (lingkaran
      // yang dilaporkan paduka 20 Des 2026). fingerprintLogin melepas
      // kunci + memasang fpLoginInProgress sebelum menukar token.
      if (!fpLoginInProgress && fpLogoutLock()?.uid === session.user.id) applyFpLogoutLock()
    }
    if (event === 'SIGNED_IN' && session?.user && session.refresh_token) {
      // SIGNED_IN bisa siaran basi dari tab lain (sesi lama yang tokennya
      // sudah berotasi). Hanya segel bila tokennya persis sesi tersimpan
      // saat penulisan — guard dievaluasi di dalam antrean brankas.
      const tok = session.refresh_token
      resealVault(session.user.id, tok, session.user.email, () => storedRefreshToken() === tok).catch(() => {})
    }
  })
}

// Password TIDAK PERNAH dibandingkan sebagai plaintext dan TIDAK PERNAH dikirim
// sebagai plaintext ke Supabase: ambil baris user berdasarkan username, lalu
// verifikasi hash di sisi klien (kolom `password` menyimpan "sha256:<salt>:<hash>").
// — komentar ini berlaku untuk MODE LOKAL. Di mode Supabase, kredensial dinilai
// Supabase Auth (lihat cabang di bawah); kolom users.password NULL untuk akun Auth.
export async function login(identifier, password) {
  if (!isSupabaseMode()) {
    const db = loadDB()
    const found = db.users.find(x => x.username.toLowerCase() === identifier.toLowerCase())
    if (!found) return { error: 'Username atau password salah (Coba: admin / admin123)' }
    const legacy = !isHashedPassword(found.password)
    if (!(await checkPassword(password, found.password))) return { error: 'Username atau password salah (Coba: admin / admin123)' }
    if (legacy) { found.password = await hashPassword(password); saveDB(db) }
    if (found.status !== 'active') return { error: 'Akun masih menunggu persetujuan admin' }
    await setCurrentUser(found)
    return { user: found }
  }

  // Mode Supabase: login pakai EMAIL atau USERNAME + kata sandi lewat
  // Supabase Auth (signInWithPassword butuh email). Identifier berisi '@'
  // diperlakukan sebagai email; bila tidak, petakan dulu ke email lewat RPC
  // SECURITY DEFINER (RLS memblokir baca anonim tabel users).
  const rawId = String(identifier || '').trim()
  let email
  if (rawId.includes('@')) {
    email = cleanEmail(rawId)
    if (!isValidEmail(email)) return { error: 'Masukkan email atau username yang valid' }
  } else {
    if (!rawId) return { error: 'Masukkan email atau username yang valid' }
    const lookup = await lookupEmailByUsername(rawId)
    if (lookup.failed) return { error: 'Login dengan username sedang gagal di server (pemetaan username ke email tidak menjawab). Masuk memakai EMAIL + kata sandi dulu; admin perlu menjalankan migrasi username di SETUP.md §1b blok 8.', code: 'username_lookup_failed' }
    email = lookup.email
    // Baris users baru dibuat saat login pertama SETELAH konfirmasi email,
    // jadi akun yang belum terkonfirmasi memang belum punya username di
    // tabel — jangan vonis "tidak ditemukan" tanpa jalan keluar.
    if (!email) return { error: 'Username tidak ditemukan. Bila baru daftar, akun belum aktif sebelum email dikonfirmasi — masuk memakai EMAIL + kata sandi sesudah klik link konfirmasi, atau kirim ulang email konfirmasi di bawah.', code: 'username_not_found' }
  }
  const { data: auth, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    // Jangan telan galat server jadi "kata sandi salah": bedakan email
    // belum terkonfirmasi, kredensial salah, dan rate limit, masing-masing
    // dengan jalan keluarnya (UI menawarkan kirim ulang untuk yang pertama).
    const code = error.code || (/email not confirmed/i.test(error.message) ? 'email_not_confirmed' : 'login_failed')
    return { error: friendlyAuthError(error), code, email }
  }
  if (!auth?.user) return { error: 'Email atau kata sandi salah' }
  // Baris users dicari berdasarkan UID Auth (id = UID Auth). Bila belum ada
  // (login pertama setelah konfirmasi email), buat dari metadata Auth.
  const { data: rows, error: rowErr } = await supabase.from('users').select('*').eq('id', auth.user.id).limit(1)
  // B1-F1 (KS-1): pembuatan profil gagal -> jangan sisakan sesi Auth hidup
  // (meniru jalur pending di bawah): sesi JWT tanpa baris users melanggar
  // invarian "sesi = pengguna terdaftar".
  if (rowErr) { await revokeSessionUnlessVault(auth.user.id); return { error: rowErr.message } }
  let data = (rows || [])[0]
  if (!data) {
    const done = await ensureProfileRow(auth.user)
    if (done.error) { await revokeSessionUnlessVault(auth.user.id); return { error: done.error } }
    data = done.user
  }
  if (data.status !== 'active') {
    // Jangan sisakan sesi Auth untuk akun yang belum disetujui admin.
    await revokeSessionUnlessVault(auth.user.id)
    return { error: 'Akun sudah terkonfirmasi, tapi masih menunggu persetujuan admin tim — belum bisa masuk sebelum disetujui.', code: 'pending_approval' }
  }
  // Brankas fingerprint milik akun lain di perangkat bersama tidak boleh
  // tertinggal: hapus agar akun itu tidak bisa masuk lagi lewat sidik jari
  // sesudah perangkat dipakai orang lain.
  const vault = readVault()
  if (vault && vault.uid !== data.id) clearVault()
  clearFpLogoutLock()
  try { supabase.auth.startAutoRefresh() } catch {}
  await setCurrentUser(data)
  return { user: data }
}

export async function register({ name, username, email, password, teamId }) {
  if (!isSupabaseMode()) {
    name = String(name || '').trim(); username = String(username || '').trim(); teamId = String(teamId || '').trim()
    if (!name || !username) return { error: 'Nama dan username wajib diisi' }
    if (/[@\s]/.test(username)) return { error: 'Username tidak boleh mengandung @ atau spasi' }
    if (!password || password.length < 6) return { error: 'Kata sandi minimal 6 karakter' }
    const hashed = await hashPassword(password)
    const db = loadDB()
    if (db.users.find(x => x.username.toLowerCase() === username.toLowerCase())) {
      return { error: 'Username sudah dipakai' }
    }
    const teamExists = teamId && db.teams.some(t => t.id === teamId)
    if (teamId && !teamExists) return { error: 'ID tim tidak ditemukan. Periksa lagi, atau kosongkan ID tim untuk membuat tim baru.' }
    const tid = teamExists ? teamId : randomTeamId()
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

  // Mode Supabase: signUp dengan EMAIL BENERAN. "Confirm email" tetap AKTIF
  // (default Supabase), jadi signUp TIDAK memberi sesi — user harus klik link
  // konfirmasi di inbox dulu, baru bisa masuk. Baris users TIDAK ditulis di
  // sini (lihat ensureProfileRow) dan TIDAK auto-login: kembalikan penanda
  // confirmEmail agar Login.jsx menampilkan pesan "cek inbox". Data pendaftaran
  // disimpan sebagai metadata akun Auth untuk dipakai saat login pertama.
  if (!password || password.length < 6) return { error: 'Kata sandi minimal 6 karakter (syarat Supabase Auth)' }
  const clean = cleanEmail(email)
  if (!isValidEmail(clean)) return { error: 'Masukkan alamat email yang valid' }
  if (!username || !String(username).trim()) return { error: 'Username wajib diisi' }
  // Username ber-'@' tidak bisa dipakai login lewat username (identifier
  // ber-'@' selalu diperlakukan sebagai email) — tolak sejak daftar.
  if (String(username).includes('@')) return { error: 'Username tidak boleh mengandung @' }
  // Cek username sudah dipakai lewat RPC yang sama seperti login (baca anonim
  // tabel users diblokir RLS). Masih ada race bila dua orang daftar bersamaan
  // dengan username sama — backstop-nya unique constraint users.username yang
  // ditangani ensureProfileRow (23505) saat login pertama. Bila RPC gagal
  // (mis. fungsi belum dibuat di database lama), cek ini dilewati begitu saja
  // dan duplikat tetap tertangkap oleh backstop 23505.
  if ((await lookupEmailByUsername(String(username).trim())).email) return { error: 'Username sudah dipakai' }
  const { data: auth, error: signUpErr } = await supabase.auth.signUp({
    email: clean,
    password,
    options: { emailRedirectTo: window.location.origin + '/', data: { name: String(name || '').trim(), username: String(username).trim(), teamId: String(teamId || '').trim() } },
  })
  if (signUpErr) {
    // Termasuk rate limit email bawaan (2/jam se-project): akun bisa saja
    // belum terbentuk dan email konfirmasi tidak terkirim — katakan apa adanya.
    return { error: friendlyAuthError(signUpErr), code: signUpErr.code || 'signup_failed' }
  }
  if (!auth?.user?.id) return { error: 'Pendaftaran gagal — coba lagi' }
  if (auth.session) {
    // Confirm email ternyata nonaktif di project ini — sesi langsung ada.
    // Lengkapi profil sekarang (baris users + tim bila perlu).
    const done = await ensureProfileRow(auth.user)
    // KS2-B1-F2b: pembuatan profil gagal -> jangan sisakan sesi Auth hidup,
    // meniru login() (dan cabang pending di bawah): invarian "sesi =
    // pengguna terdaftar" berlaku di kedua jalur.
    if (done.error) { await revokeSessionUnlessVault(auth.user.id); return { error: done.error } }
    // B1-F2 (KS-1): profil hasil register tidak aktif (pending) -> sign-out,
    // meniru login(): invarian "pending = signed out" berlaku di kedua jalur.
    if (done.user.status === 'active') await setCurrentUser(done.user)
    else { await revokeSessionUnlessVault(done.user.id) }
    return { user: done.user, pending: done.user.status !== 'active' }
  }
  return { confirmEmail: true }
}

// ---- Reset kata sandi + kirim ulang konfirmasi (mode Supabase saja) ----
// Alur reset: user minta link lewat resetPasswordForEmail (redirect ke
// /reset-password — URL ini HARUS tercakup Redirect URLs di dashboard
// Supabase, lihat SETUP.md); klik link di inbox -> Supabase menukar code
// jadi sesi recovery -> halaman /reset-password memakai updateUser untuk
// kata sandi baru. Pesan sukses selalu generik: Supabase tidak membocorkan
// apakah email terdaftar (anti-enumerasi), jadi UI pun tidak membedakan.
// Pesan galat dipetakan friendlyAuthError (authErrors.js): rate limit email
// bawaan, tunggu 60 detik, alamat tak berwenang, dan galat jaringan semuanya
// jadi pesan Indonesia yang menyebut penyebab + langkah berikutnya, bukan
// teks Inggris mentah dan bukan klaim "terkirim" yang belum tentu benar.

export async function requestPasswordReset(email) {
  if (!isSupabaseMode()) return { error: 'Reset kata sandi hanya tersedia di mode Supabase' }
  const clean = cleanEmail(email)
  if (!isValidEmail(clean)) return { error: 'Masukkan alamat email yang valid' }
  const { error } = await supabase.auth.resetPasswordForEmail(clean, {
    redirectTo: window.location.origin + '/reset-password',
  })
  if (error) return { error: friendlyAuthError(error), code: error.code || 'reset_failed', retryAfter: retryAfterSeconds(error) }
  return { ok: true }
}

export async function resendConfirmation(email) {
  if (!isSupabaseMode()) return { error: 'Kirim ulang konfirmasi hanya tersedia di mode Supabase' }
  const clean = cleanEmail(email)
  if (!isValidEmail(clean)) return { error: 'Masukkan alamat email yang valid' }
  const { error } = await supabase.auth.resend({ type: 'signup', email: clean, options: { emailRedirectTo: window.location.origin + '/' } })
  if (error) return { error: friendlyAuthError(error), code: error.code || 'resend_failed', retryAfter: retryAfterSeconds(error) }
  return { ok: true }
}

export async function updatePassword(newPassword) {
  if (!isSupabaseMode()) return { error: 'Ubah kata sandi hanya tersedia di mode Supabase' }
  if (!newPassword || newPassword.length < 6) return { error: 'Kata sandi minimal 6 karakter (syarat Supabase Auth)' }
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) return { error: friendlyAuthError(error.message) }
  return { ok: true }
}

// Hapus sesi Supabase dari penyimpanan browser TANPA memanggil signOut.
// PENTING: signOut({ scope: 'local' }) BUKAN "hanya lokal" — auth-js tetap
// mengirim permintaan ke server yang MENCABUT refresh token sesi ini
// (lihat _signOut di @supabase/auth-js: scope local menghapus sesi lokal
// lalu best-effort revoke refresh token). Token di brankas fingerprint
// adalah token sesi yang sama, jadi signOut local membunuhnya dan login
// sidik jari sesudah logout selalu gagal "Sesi sidik jari sudah tidak
// berlaku". Menghapus kunci sb-*-auth-token dari localStorage membuat
// getSession() kosong dan ticker auto-refresh tidak menemukan sesi untuk
// diperbarui, sementara refresh token di brankas tetap sah di server.
function removeSupabaseSessionLocally() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && /^sb-.*-auth-token($|-)/.test(k)) keys.push(k)
    }
    keys.forEach(k => localStorage.removeItem(k))
  } catch {}
}

export async function logout() {
  // Mode Supabase: hapus sesi Auth dari browser — tanpa ini getSession()
  // akan memulihkannya walau sesi lokal sudah dihapus.
  // Bila ada brankas fingerprint untuk akun ini, JANGAN signOut (scope
  // apa pun mencabut refresh token di server): cukup hapus sesi dari
  // penyimpanan browser agar token di brankas tetap bisa ditukar jadi
  // sesi baru saat login sidik jari. Tanpa brankas, signOut biasa
  // (mencabut token di server).
  if (isSupabaseMode()) {
    const vault = readVault()
    const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: {} }))
    if (vault && (!session?.user || session.user.id === vault.uid)) {
      // Ada brankas milik akun ini: JANGAN signOut scope apa pun, juga
      // bila getSession() tidak mengembalikan sesi (akses kedaluwarsa +
      // refresh gagal sesaat). Jalur lama jatuh ke signOut() global di
      // keadaan itu dan mencabut token brankas di server — login sidik
      // jari berikutnya ditolak refresh_token_not_found.
      // Hentikan auto-refresh + kunci tab lain DULU, baru segel token paling
      // baru dan hapus sesi: tidak ada rotasi sesudah segel terakhir yang
      // membuat token brankas basi.
      try { supabase.auth.stopAutoRefresh() } catch {}
      setFpLogoutLock(vault.uid)
      if (session?.refresh_token) {
        const tok = session.refresh_token
        await resealVault(vault.uid, tok, session.user.email, () => storedRefreshToken() === tok).catch(() => false)
      }
      removeSupabaseSessionLocally()
      forgetVaultKey(vault.uid)
    } else {
      if (vault && session?.user && session.user.id !== vault.uid) clearVault()
      // Scope 'local' saja: signOut() global mencabut semua sesi user,
      // termasuk brankas fingerprint di perangkat/browser lain.
      try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
    }
  }
  localStorage.removeItem(SESSION_KEY)
  clearLocalSession()
}

// Logout sesudah halaman dimuat ulang: kunci brankas tidak lagi di memori,
// jadi token terbaru tidak bisa disegel ulang tanpa sidik jari. Shell
// memeriksa ini sebelum logout dan meminta sidik jari sekali untuk
// mengunci sesi; bila dibatalkan, brankas dihapus (login fingerprint
// dimatikan sampai didaftarkan ulang) agar tidak tertinggal token basi.
export function fingerprintLockNeeded() {
  if (!isSupabaseMode()) return false
  const vault = readVault()
  return !!vault && !hasVaultKey(vault.uid)
}

export async function lockFingerprintVault() {
  const vault = readVault()
  if (!vault) return false
  const salt = b64urlToBytes(vault.salt)
  const presented = await verifyPrf([vault.credId], salt)
  if (!presented || presented.credId !== vault.credId || !presented.prf) return false
  const payload = await openVault(presented.prf)
  if (!payload) return false
  // Verifikasi token sesi ke server sebelum menyegelnya (alasan sama
  // seperti enrollFingerprint): token mati dari localStorage tidak boleh
  // menimpa brankas. Ditolak server = brankas tidak berguna lagi,
  // kembalikan false agar pemanggil menonaktifkannya. Gangguan jaringan:
  // segel token tersimpan apa adanya (usaha terbaik).
  const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession().catch(e => ({ data: null, error: e }))
  if (refreshed?.session?.user?.id === vault.uid && refreshed.session.refresh_token) {
    await resealVault(vault.uid, refreshed.session.refresh_token, refreshed.session.user.email)
    return true
  }
  const dead = [400, 401, 403].includes(refreshErr?.status) ||
    /invalid_grant|refresh_token_not_found|refresh_token_already_used|session_not_found/i.test(`${refreshErr?.code || ''} ${refreshErr?.message || ''}`)
  if (dead) return false
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user?.id === vault.uid && session.refresh_token) {
    await resealVault(vault.uid, session.refresh_token, session.user.email)
  }
  return true
}

export function disableFingerprintVault() { clearVault() }

// Verifikasi ulang kata sandi lewat Supabase Auth (dipakai verifikasi absen):
// tidak ada hash kata sandi tersimpan untuk akun Auth, jadi identitas dinilai
// dengan masuk ulang memakai kredensial yang sama. Mengembalikan true bila
// kata sandi benar (sesi diperbarui untuk user yang sama).
// B1-F3 (KS-1): email diambil dari SESI HIDUP, bukan dari parameter pemanggil
// (satu-satunya pemanggil dulu memakai email dari cermin lokal yang bisa
// ditulis klien). Setelah signIn, data.user.id HARUS sama dengan uid sesi
// sebelum panggilan — bila berbeda, sign-out + false (mencegah split-brain:
// cermin menampilkan user lama sementara sesi Auth — dan semua tulis RLS
// berikutnya — milik akun lain). Kata sandi salah saja (error) TIDAK
// sign-out: sesi lama tetap utuh sehingga tidak ada split-brain.
export async function checkSupabasePassword(password) {
  const { data: { session } } = await supabase.auth.getSession()
  const sessionEmail = session?.user?.email
  const sessionUid = session?.user?.id
  if (!sessionEmail || !sessionUid) return false
  const { data, error } = await supabase.auth.signInWithPassword({ email: sessionEmail, password })
  if (error || !data?.user) return false
  if (data.user.id !== sessionUid) {
    await revokeSessionUnlessVault(data.user.id)
    return false
  }
  return true
}

// Simpan credId WebAuthn ke kolom users.cred_id (mode Supabase saja).
// Mode lokal sudah menyimpannya di localStorage lewat Team/Login.
// Penulisan lewat RPC set_own_cred_id (§1.2e): hanya baris sendiri
// (id = auth.uid()) dan hanya kolom cred_id — update langsung ke users
// ditolak RLS (tidak ada policy update). userId dipertahankan di signature
// agar pemanggil tidak berubah; RPC memakai UID dari sesi.
export async function saveCredId(userId, credId) {
  if (!isSupabaseMode()) return
  const { error } = await supabase.rpc('set_own_cred_id', { p_cred_id: credId })
  if (error) throw error
}

// Daftarkan fingerprint + buat brankas sesi terenkripsi (mode Supabase).
// Kredensial lama (sebelum perbaikan ini) tidak punya brankas, jadi pemilik
// lama cukup mendaftarkan ulang SEKALI sesudah masuk kata sandi.
// Mengembalikan { credId, vault } — vault false bila perangkat/browser
// tidak mendukung PRF: fingerprint tetap terdaftar untuk verifikasi absen,
// tapi login sidik jari sesudah logout tidak tersedia di perangkat itu.
export async function enrollFingerprint(user) {
  // VERIFIKASI token ke server SEBELUM menyegel. getSession() hanya membaca
  // sesi dari localStorage: access token bisa masih terlihat sah sementara
  // refresh token-nya sudah dicabut/berotasi di server (signOut global dari
  // tab/perangkat lain, kata sandi diganti). Menyegel token seperti itu
  // membuat brankas berumur 0 menit langsung ditolak
  // refresh_token_not_found saat login sidik jari pertama. refreshSession()
  // memaksa tukar token ke server: berhasil = token hasil rotasi terbukti
  // hidup dan itulah yang disegel; ditolak server = sesi memang mati,
  // user harus masuk kata sandi lagi dulu (sesi baru), baru daftar ulang.
  const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession().catch(e => ({ data: null, error: e }))
  if (refreshErr || !refreshed?.session?.refresh_token || refreshed.session.user.id !== user.id) {
    const dead = [400, 401, 403].includes(refreshErr?.status) ||
      /invalid_grant|refresh_token_not_found|refresh_token_already_used|session_not_found/i.test(`${refreshErr?.code || ''} ${refreshErr?.message || ''}`)
    if (dead) {
      clearVault()
      clearFpLogoutLock()
      removeSupabaseSessionLocally()
      return { credId: null, vault: false, sessionDead: true, code: refreshErr?.code || 'session_not_found' }
    }
    return { credId: null, vault: false, verifyFailed: true, code: refreshErr?.code || 'network' }
  }
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const { credId, prf } = await webauthnEnroll(user, salt)
  await saveCredId(user.id, credId)
  if (!prf) { clearVault(); return { credId, vault: false } }
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.refresh_token || session.user.id !== user.id) {
    clearVault()
    return { credId, vault: false }
  }
  clearFpLogoutLock()
  try { supabase.auth.startAutoRefresh() } catch {}
  await createVault({
    uid: user.id, credId, saltBytes: salt, prfBytes: prf,
    refreshToken: session.refresh_token, email: session.user.email,
  })
  // Sesi bisa berotasi selama pendaftaran (auto-refresh / tab lain):
  // pastikan brankas memegang token sesi tersimpan yang paling baru —
  // token tersimpan adalah penerus token terverifikasi di atas.
  for (let i = 0; i < 2; i++) {
    const stored = storedRefreshToken()
    if (!stored) break
    if (stored === session.refresh_token) break
    const ok = await resealVault(user.id, stored, session.user.email, () => storedRefreshToken() === stored).catch(() => false)
    if (ok) break
  }
  return { credId, vault: true }
}

// Login sidik jari mode Supabase: verifikasi fingerprint -> buka brankas
// sesi terenkripsi -> tukar refresh token jadi sesi Auth baru. Bekerja
// sesudah logout karena logout tidak lagi mencabut token di brankas.
// Mengembalikan { user } atau { error }.
export async function fingerprintLogin() {
  const vault = readVault()
  if (!vault) {
    return { error: 'Fingerprint belum terhubung ke sesi di perangkat ini — masuk dengan kata sandi, lalu daftarkan ulang fingerprint sekali di halaman Tim' }
  }
  const salt = b64urlToBytes(vault.salt)
  const presented = await verifyPrf([vault.credId], salt)
  if (!presented || presented.credId !== vault.credId) return { error: 'Fingerprint tidak dikenali di perangkat ini' }
  if (!presented.prf) return { error: 'Perangkat ini tidak mendukung kunci sidik jari (PRF) — masuk dengan kata sandi' }
  const payload = await openVault(presented.prf)
  if (!payload) return { error: 'Brankas sesi tidak bisa dibuka dengan sidik jari ini — masuk dengan kata sandi, lalu daftarkan ulang fingerprint', code: 'vault_open_failed' }
  // Kosongkan sesi tersimpan + hentikan auto-refresh sebelum menukar token:
  // sesi sisa dari tab lain yang berubah di tengah refresh membuat auth-js
  // membuang token hasil rotasi (commit guard), padahal token brankas sudah
  // terpakai di server — percobaan berikutnya lalu ditolak already_used.
  try { supabase.auth.stopAutoRefresh() } catch {}
  removeSupabaseSessionLocally()
  // Lepas kunci logout SEBELUM menukar token (bukan sesudah): siaran
  // TOKEN_REFRESHED dari penukaran ini tiba sebelum refreshSession()
  // kembali, dan handler-nya menerapkan kunci logout dengan menghapus
  // sesi yang baru disimpan (lihat handler di atas). fpLoginInProgress
  // jadi pengaman kedua selama penukaran berlangsung. Bila sidik jari
  // dibatalkan sebelum titik ini, kunci tetap terpasang.
  clearFpLogoutLock()
  fpLoginInProgress = true
  const vaultAgeMin = vault.updatedAt ? Math.max(0, Math.round((Date.now() - vault.updatedAt) / 60000)) : null
  const diag = e => {
    const code = e?.code || e?.name || 'unknown'
    const http = e?.status ? ` · HTTP ${e.status}` : ''
    const age = vaultAgeMin !== null ? ` · brankas ${vaultAgeMin} mnt` : ''
    return { code, suffix: ` (kode: ${code}${http}${age})` }
  }
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: payload.refreshToken })
    .finally(() => { fpLoginInProgress = false })
  if (error) {
    // Bedakan token memang mati vs gangguan sesaat: hanya token yang
    // ditolak server (400/401/403, invalid_grant — mis. kata sandi
    // diganti atau keluar scope global dari perangkat lain) yang membuat
    // brankas tidak berguna. Galat jaringan/5xx TIDAK boleh menghancurkan
    // brankas; tokennya kemungkinan masih sah, cukup coba lagi.
    const dead = [400, 401, 403].includes(error.status) ||
      /invalid_grant|refresh_token_not_found|refresh_token_already_used|session_not_found/i.test(`${error.code || ''} ${error.message || ''}`)
    const d = diag(error)
    if (!dead) {
      try { supabase.auth.startAutoRefresh() } catch {}
      return { error: 'Login sidik jari gagal karena gangguan jaringan/server — coba lagi sebentar lagi' + d.suffix, code: d.code }
    }
    clearVault()
    clearFpLogoutLock()
    removeSupabaseSessionLocally()
    const sebab = /already_used/i.test(d.code)
      ? 'token sesi sudah dipakai/berotasi di tab atau perangkat lain'
      : /not_found|session_not_found/i.test(d.code)
        ? 'sesi sudah dicabut di server (keluar global / kata sandi diganti)'
        : 'sesi ditolak server'
    return { error: `Sesi sidik jari sudah tidak berlaku: ${sebab} — masuk dengan kata sandi, lalu daftarkan ulang fingerprint di halaman Tim` + d.suffix, code: d.code }
  }
  if (!data?.session?.user || data.session.user.id !== vault.uid) {
    clearVault()
    clearFpLogoutLock()
    removeSupabaseSessionLocally()
    return { error: 'Sesi sidik jari sudah tidak berlaku: sesi hasil tukar bukan akun brankas — masuk dengan kata sandi, lalu daftarkan ulang fingerprint di halaman Tim (kode: vault_uid_mismatch)', code: 'vault_uid_mismatch' }
  }
  clearFpLogoutLock()
  try { supabase.auth.startAutoRefresh() } catch {}
  // Token berotasi sesudah dipakai: segel ulang token terbaru.
  await resealVault(vault.uid, data.session.refresh_token, data.session.user.email).catch(() => false)
  const { data: rows, error: rowErr } = await supabase.from('users').select('*').eq('id', vault.uid).limit(1)
  let row = (rows || [])[0]
  if (rowErr) {
    // Sesi Auth sudah terbentuk tapi profil gagal dibaca (gangguan
    // sesaat): hapus sesi dari browser saja, brankas yang baru disegel
    // ulang tetap sah untuk percobaan berikutnya.
    removeSupabaseSessionLocally()
    forgetVaultKey(vault.uid)
    return { error: 'Login sidik jari gagal membaca akun — coba lagi sebentar lagi' }
  }
  if (!row) {
    // Sama seperti login kata sandi: baris users yang belum ada dibuat
    // dari metadata Auth, dan baris lama yang disembunyikan RLS dari
    // SELECT (mis. team_id kosong) dikembalikan apa adanya oleh RPC
    // register_member (SECURITY DEFINER, idempotent). Tanpa langkah ini
    // akun yang bisa masuk kata sandi tetap divonis "tidak ditemukan"
    // lewat sidik jari. Kegagalan RPC (jaringan/server) TIDAK
    // menghancurkan brankas: token hasil rotasi sudah disegel ulang dan
    // masih sah untuk percobaan berikutnya.
    const done = await ensureProfileRow(data.session.user)
    if (done.error) {
      removeSupabaseSessionLocally()
      forgetVaultKey(vault.uid)
      return { error: 'Login sidik jari gagal membaca akun (' + done.error + ') — masuk dengan kata sandi, atau coba lagi sebentar lagi', code: 'profile_lookup_failed' }
    }
    row = done.user
  }
  if (row.status !== 'active') {
    // Akun belum disetujui: cabut sesi + hapus brankas, jangan sisakan
    // token berotasi yang sudah dicabut di dalam brankas.
    clearVault()
    clearFpLogoutLock()
    try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
    return { error: 'Akun masih menunggu persetujuan admin' }
  }
  await setCurrentUser(row)
  return { user: row }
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
  // KS2-A3-F1c: in_at TIDAK dikirim dari klien — kolom memakai default
  // server-side ((extract(epoch from now()) * 1000)::bigint, supabase.sql),
  // jadi unique index satu-absen-per-hari tidak lagi bergantung pada nilai
  // yang dikirim klien. .select() mengembalikan in_at hasil server.
  const row = { id: id || ('a' + Date.now()), team_id: teamId, user_id: userId,
                out_at: null, method_in: method, method_out: null }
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

// Perbaiki tugas/dokumen demo LAMA yang masih atas nama akun demo u1/u2 /
// 'Admin Lapangan' (dibuat seed demo versi lama): di mode Supabase 'u1'
// dan 'u2' tidak pernah jadi id Auth asli, jadi keduanya pasti artefak
// demo. Alihkan ke pengguna saat ini. Idempotent: bila tidak ada artefak,
// tidak ada yang ditulis. Update memakai policy tasks/docs update yang sama
// dengan edit tugas biasa (is_team_member).
export async function repairDemoAssignees(teamId, userId, userName) {
  if (!isSupabaseMode() || !teamId || !userId) return { repaired: 0 }
  let repaired = 0
  const { data: t } = await supabase.from('tasks').select('id, assignee').eq('team_id', teamId).in('assignee', ['u1', 'u2'])
  for (const row of t || []) {
    const { error } = await supabase.from('tasks').update({ assignee: userId }).eq('id', row.id)
    if (!error) repaired++
  }
  const { data: d } = await supabase.from('docs').select('id').eq('team_id', teamId).eq('pic', 'Admin Lapangan')
  for (const row of d || []) {
    const { error } = await supabase.from('docs').update({ pic: userName || '' }).eq('id', row.id)
    if (!error) repaired++
  }
  return { repaired }
}

export async function logAct() {}
