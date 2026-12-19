// Pemetaan galat Supabase Auth -> pesan Indonesia yang jujur dan bisa
// ditindaklanjuti. Modul murni (tanpa import.meta / klien Supabase) agar
// bisa diuji langsung dengan node.
//
// Konteks penting (dokumentasi Supabase): layanan email BAWAAN Supabase
// (tanpa SMTP sendiri) hanya mengirim maks. 2 email per jam untuk SELURUH
// project — konfirmasi daftar, kirim ulang, dan reset kata sandi berbagi
// jatah yang sama — dan hanya ke alamat anggota tim project. Di luar itu
// Supabase menjawab 429 `over_email_send_rate_limit` ("email rate limit
// exceeded") atau 400 `email_address_not_authorized`. Batas kedua yang
// berbagi kode 429 yang sama: satu alamat hanya boleh meminta email yang
// sama sekali per 60 detik ("For security purposes, you can only request
// this after N seconds."). Solusi permanennya SMTP sendiri di
// Authentication -> SMTP Settings (jatah awal 30/jam, bisa dinaikkan di
// Authentication -> Rate Limits).

export function retryAfterSeconds(error) {
  const m = String(error?.message || error || '')
  const hit = m.match(/after (\d+) seconds?/i)
  return hit ? Number(hit[1]) : null
}

export function friendlyAuthError(error) {
  const code = String(error?.code || '')
  const m = String(error?.message || error || '')
  const wait = retryAfterSeconds(error)

  if (wait != null || /only request this after/i.test(m)) {
    return `Terlalu cepat — email yang sama baru saja dikirim ke alamat ini. Tunggu ${wait ?? 60} detik lagi sebelum meminta kirim ulang, dan cek inbox/folder spam dulu.`
  }
  if (code === 'over_email_send_rate_limit' || /email rate limit exceeded/i.test(m)) {
    return 'Batas kirim email Supabase tercapai, jadi email TIDAK terkirim. Layanan email bawaan Supabase hanya mengirim 2 email per jam untuk seluruh project (daftar + kirim ulang + reset berbagi jatah itu). Tunggu sekitar 1 jam lalu coba sekali lagi — menekan berulang tidak membantu. Solusi permanen: pasang SMTP sendiri di dashboard Supabase (Authentication → SMTP Settings).'
  }
  if (code === 'email_address_not_authorized' || /email address not authorized/i.test(m)) {
    return 'Email tidak terkirim: layanan email bawaan Supabase hanya boleh mengirim ke alamat anggota tim project Supabase. Pasang SMTP sendiri di dashboard Supabase (Authentication → SMTP Settings) agar email bisa terkirim ke semua alamat.'
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(m)) {
    return 'Email belum terkonfirmasi — klik link konfirmasi di inbox (cek juga folder spam), atau kirim ulang email konfirmasi di bawah. Bila link lama terbuka di aplikasi lain, link itu tetap mengonfirmasi akun ini; coba masuk lagi sesudahnya.'
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(m)) {
    return 'Email/username atau kata sandi salah. Bila akun baru dibuat dan email belum dikonfirmasi, masuklah memakai email (bukan username) sesudah klik link konfirmasi.'
  }
  if (code === 'over_request_rate_limit' || /too many requests/i.test(m)) {
    return 'Terlalu banyak percobaan dalam waktu singkat — server menolak sementara. Tunggu beberapa menit, lalu coba lagi sekali.'
  }
  if (code === 'user_already_exists' || /already registered|already exists/i.test(m)) {
    return 'Email sudah terdaftar — cek inbox untuk link konfirmasi, kirim ulang konfirmasi bila belum terkonfirmasi, atau masuk dengan email + kata sandi.'
  }
  if (code === 'weak_password' || /password should be at least/i.test(m)) {
    return 'Kata sandi terlalu lemah — pakai minimal 6 karakter (syarat Supabase Auth).'
  }
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(m)) {
    return 'Tidak bisa terhubung ke server — periksa koneksi internet, lalu coba lagi.'
  }
  if (!m) return 'Terjadi kesalahan tak dikenal — coba lagi.'
  // Galat lain: tampilkan apa adanya (jujur, tidak ditelan) supaya bisa
  // dilaporkan persis seperti yang dikatakan server.
  return m
}
