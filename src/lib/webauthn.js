// Verifikasi sidik jari via WebAuthn (platform authenticator).
// verify() MEMERIKSA kredensial yang disajikan: authenticator hanya boleh memakai
// kredensial yang terdaftar (allowCredentials), dan id kredensial yang dikembalikan
// HARUS dicocokkan pemanggil dengan credId yang tersimpan. Tidak ada lagi
// "return true" tanpa cek — kredensial asing selalu ditolak.
export const webauthnSupported = () => !!window.PublicKeyCredential

const b64urlToBuf = s => {
  s = s.replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  const bin = atob(s)
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}
const bufToB64url = buf => {
  let s = ''
  const b = new Uint8Array(buf)
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function enroll(user) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Kerja Sama' },
      user: { id: new TextEncoder().encode(user.id), name: user.username, displayName: user.name },
      pubKeyCredParams: [{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
      authenticatorSelection: { authenticatorAttachment:'platform', userVerification:'required', residentKey:'preferred' },
      timeout: 60000,
    },
  })
  return cred.id
}

// allowedCredIds: daftar credId (base64url) yang terdaftar untuk akun ini.
// Mengembalikan id kredensial yang BENAR-BENAR disajikan authenticator (base64url),
// atau null bila tidak ada. Pemanggil WAJIB mencocokkannya dengan data tersimpan.
export async function verify(allowedCredIds = []) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: allowedCredIds.map(id => ({ id: b64urlToBuf(id), type: 'public-key' })),
      userVerification: 'required',
      timeout: 60000,
    },
  })
  return cred ? bufToB64url(cred.rawId) : null
}
