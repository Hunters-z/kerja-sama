// Brankas sesi fingerprint (mode Supabase).
//
// Masalah lama: fingerprint hanya "membuka kunci" sesi Auth yang masih
// hidup. Logout mencabut sesi itu (signOut global), jadi login fingerprint
// sesudah logout selalu gagal "Sesi sudah berakhir".
//
// Model baru: refresh token sesi disimpan TERENKRIPSI di perangkat ini
// (AES-GCM). Kunci enkripsinya diturunkan (HKDF) dari keluaran ekstensi
// WebAuthn PRF — nilai yang hanya dihasilkan authenticator sesudah sidik
// jari diverifikasi, dan TIDAK PERNAH disimpan. Tanpa sidik jari pemilik,
// ciphertext di localStorage tidak bisa dibuka (bukan sekadar gerbang UI).
// Logout dengan brankas TIDAK memanggil signOut sama sekali — signOut
// scope 'local' pun tetap mencabut refresh token sesi ini di server (bug
// "Sesi sidik jari sudah tidak berlaku" sesudah daftar ulang + logout).
// Sesi hanya dihapus dari penyimpanan browser (removeSupabaseSessionLocally
// di supabase.js), token di brankas tetap berlaku, lalu login fingerprint
// mendekripsi
// token dan menukarnya jadi sesi baru lewat refreshSession. Refresh token
// berotasi tiap dipakai: sesudah login fingerprint / token diperbarui,
// brankas disegel ulang dengan token terbaru memakai kunci yang masih
// ada di memori (non-extractable, hilang saat halaman ditutup).

const VAULT_KEY = 'kerja_fp_vault_v1'

// Kunci hasil turunan PRF hanya hidup di memori selama halaman terbuka,
// agar brankas bisa disegel ulang saat refresh token berotasi tanpa
// meminta sidik jari lagi. Non-extractable: tidak bisa diekspor JS.
const keyCache = new Map() // uid -> CryptoKey

// Semua operasi brankas diserialkan lewat satu antrean. Tanpa ini, dua
// reseal yang berjalan bersamaan (mis. TOKEN_REFRESHED dari tab lain +
// reseal eksplisit saat logout) bisa selesai di luar urutan: segel token
// LAMA yang selesai belakangan menimpa token baru, dan login sidik jari
// berikutnya menyajikan token yang sudah berotasi (refresh_token_already_used
// / family dicabut server). Antrean menjamin urutan panggilan = urutan tulis.
let vaultChain = Promise.resolve()
let vaultGeneration = 0 // naik saat clearVault: segel antrean lama tidak boleh menghidupkan brankas
function enqueueVault(fn) {
  const run = vaultChain.then(fn, fn)
  vaultChain = run.then(() => {}, () => {})
  return run
}

const bufToB64url = buf => {
  const b = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlToBuf = s => {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  const bin = atob(s)
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

export const b64urlToBytes = b64urlToBuf

export function readVault() {
  try {
    const raw = localStorage.getItem(VAULT_KEY)
    if (!raw) return null
    const v = JSON.parse(raw)
    if (!v || v.v !== 1 || !v.uid || !v.credId || !v.salt || !v.iv || !v.ct) return null
    return v
  } catch { return null }
}

export function clearVault() {
  vaultGeneration++
  try { localStorage.removeItem(VAULT_KEY) } catch {}
  keyCache.clear()
}

export const hasVaultKey = uid => keyCache.has(uid)

// Lupakan kunci di memori (saat logout): login fingerprint berikutnya
// menurunkan kunci lagi dari sidik jari. Brankasnya sendiri tetap ada.
export function forgetVaultKey(uid) { keyCache.delete(uid) }

// Turunkan kunci AES-GCM dari keluaran PRF + garam brankas.
export async function deriveVaultKey(prfBytes, saltBytes) {
  const base = await crypto.subtle.importKey('raw', prfBytes, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: new TextEncoder().encode('kerja-sama-fp-vault-v1') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function sealWithKey({ uid, credId, saltB64, key, refreshToken, email }) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify({ uid, email: email || '', refreshToken, ts: Date.now() }))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)
  const vault = { v: 1, uid, credId, salt: saltB64, iv: bufToB64url(iv), ct: bufToB64url(ct), updatedAt: Date.now() }
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault))
  keyCache.set(uid, key)
  return vault
}

// Segel brankas baru dari keluaran PRF (saat pendaftaran fingerprint).
export async function createVault({ uid, credId, saltBytes, prfBytes, refreshToken, email }) {
  const gen = vaultGeneration
  return enqueueVault(async () => {
    const key = await deriveVaultKey(prfBytes, saltBytes)
    if (gen !== vaultGeneration) return null
    return sealWithKey({ uid, credId, saltB64: bufToB64url(saltBytes), key, refreshToken, email })
  })
}

// Buka brankas dengan keluaran PRF. Mengembalikan payload
// { uid, email, refreshToken } atau null bila sidik jari/kunci tidak cocok
// (AES-GCM gagal verifikasi). Kunci yang benar disimpan di memori.
export async function openVault(prfBytes) {
  // Ikut antrean: baca brankas SESUDAH segel yang sedang berjalan selesai,
  // bukan ciphertext lama yang tokennya mungkin sudah berotasi.
  return enqueueVault(async () => {
    const vault = readVault()
    if (!vault) return null
    try {
      const key = await deriveVaultKey(prfBytes, b64urlToBuf(vault.salt))
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: b64urlToBuf(vault.iv) }, key, b64urlToBuf(vault.ct),
      )
      const payload = JSON.parse(new TextDecoder().decode(plain))
      if (!payload || payload.uid !== vault.uid || !payload.refreshToken) return null
      keyCache.set(vault.uid, key)
      return payload
    } catch { return null }
  })
}

// Segel ulang dengan refresh token terbaru memakai kunci di memori
// (sesudah rotasi token). false bila kunci tidak ada di memori — pemanggil
// harus meminta sidik jari dulu (lockVaultWithFingerprint di supabase.js).
export async function resealVault(uid, refreshToken, email, guard) {
  const gen = vaultGeneration
  return enqueueVault(async () => {
    // Guard dievaluasi di dalam antrean, tepat sebelum menulis: pemanggil
    // memakainya untuk menolak token basi (mis. SIGNED_IN siaran tab lain
    // yang tokennya sudah tidak sama dengan sesi tersimpan).
    if (gen !== vaultGeneration) return false
    if (guard && !guard()) return false
    const vault = readVault()
    const key = keyCache.get(uid)
    if (!vault || vault.uid !== uid || !key || !refreshToken) return false
    await sealWithKey({ uid, credId: vault.credId, saltB64: vault.salt, key, refreshToken, email })
    return true
  })
}
