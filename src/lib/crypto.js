// Hash password dengan SHA-256 (Web Crypto) + salt per pengguna.
// Format tersimpan: "sha256:<saltHex>:<hashHex>", hash = SHA-256(saltHex + ':' + password).
// Nilai plaintext TIDAK PERNAH disimpan. Akun lama yang masih plaintext dikenali
// lewat isHashedPassword() dan di-upgrade ke hash saat login berhasil.
export function isHashedPassword(v) {
  return typeof v === 'string' && v.startsWith('sha256:')
}

function hex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const saltHex = hex(salt)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(saltHex + ':' + password))
  return `sha256:${saltHex}:${hex(digest)}`
}

export async function checkPassword(password, stored) {
  if (!stored) return false
  if (!isHashedPassword(stored)) return stored === password // legacy plaintext: cocok, tapi panggil upgradePassword sesudahnya
  const parts = stored.split(':')
  if (parts.length !== 3) return false
  const [, saltHex, hashHex] = parts
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(saltHex + ':' + password))
  return hex(digest) === hashHex
}
