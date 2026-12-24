import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadDB, saveDB, login as dbLogin, register as dbRegister } from '@/lib/db.js'
import { setCurrentUser, login as sbLogin, register as sbRegister, isSupabaseMode, enrollFingerprint, fingerprintLogin, requestPasswordReset, resendConfirmation } from '@/lib/supabase'
import { webauthnSupported, enroll, verify } from '@/lib/webauthn.js'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import { Fingerprint, Moon, Sun } from 'lucide-react'
import { initialDark, applyThemeCircular } from '@/lib/theme.js'
import { flushSync } from 'react-dom'

export default function Login() {
  const [form, setForm] = useState({username:'', email:'', password:'', name:'', teamId:'', identifier:''})
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [fpMsg, setFpMsg] = useState('')
  const [view, setView] = useState('auth') // auth | forgot | resend
  const [resetEmail, setResetEmail] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [errCode, setErrCode] = useState('')
  const [needConfirm, setNeedConfirm] = useState(false)
  // Cooldown kirim email 60 detik (batas Supabase per alamat): tombol mati
  // selama hitung mundur agar menekan berulang tidak membakar jatah email
  // bawaan yang hanya 2/jam se-project. Disimpan di localStorage supaya
  // reload halaman tidak menghidupkan tombol sebelum waktunya.
  const [cooldown, setCooldown] = useState(() => {
    try {
      const until = Number(localStorage.getItem('kerja_email_cooldown_v1') || 0)
      return Math.max(0, Math.ceil((until - Date.now()) / 1000))
    } catch { return 0 }
  })
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000)
    return () => clearInterval(t)
  }, [cooldown > 0])
  const startCooldown = secs => {
    const n = Math.max(1, Math.min(3600, secs || 60))
    try { localStorage.setItem('kerja_email_cooldown_v1', String(Date.now() + n * 1000)) } catch {}
    setCooldown(n)
  }
  const openEmailView = v => {
    setErr(''); setErrCode(''); setInfo('')
    if (!resetEmail && form.identifier.includes('@')) setResetEmail(form.identifier.trim())
    setView(v)
  }
  const [dark, setDark] = useState(initialDark)
  const toggleDark = e => { const next = !dark; applyThemeCircular(next, e, () => flushSync(() => setDark(next))) }
  const nav = useNavigate()
  const go = () => nav('/')
  // Mode Supabase (URL asli terpasang) -> autentikasi lewat Supabase Auth
  // (login pakai EMAIL atau USERNAME + kata sandi; username dipetakan ke email
  // lewat RPC SECURITY DEFINER); tanpa URL -> mode lokal
  // (localStorage, login pakai username + kata sandi).
  const sbMode = isSupabaseMode()
  const login = sbMode ? sbLogin : dbLogin
  const register = sbMode ? sbRegister : dbRegister

  const doLogin = async e => {
    e.preventDefault()
    if (authBusy) return
    setAuthBusy(true)
    try { return await doLoginInner() } finally { setAuthBusy(false) }
  }
  const doLoginInner = async () => {
    setErr(''); setErrCode(''); setInfo(''); setNeedConfirm(false)
    const r = await login(sbMode ? form.identifier : form.username, form.password)
    if (r.error) {
      setErrCode(r.code || '')
      if (r.email) setResetEmail(r.email)
      return setErr(r.error)
    }
    await setCurrentUser(r.user)
    go()
  }
  const doRegister = async e => {
    e.preventDefault()
    if (authBusy) return
    setAuthBusy(true)
    try { return await doRegisterInner() } finally { setAuthBusy(false) }
  }
  const doRegisterInner = async () => {
    setErr(''); setErrCode(''); setInfo(''); setNeedConfirm(false)
    if (!form.name || !form.username || !form.password || (sbMode && !form.email)) return setErr('Lengkapi semua kolom')
    const r = await register(form)
    if (r.error) return setErr(r.error)
    if (r.confirmEmail) {
      // Mode Supabase, Confirm email aktif: akun Auth dibuat tapi belum bisa
      // dipakai sebelum link konfirmasi di inbox diklik. TIDAK auto-login.
      setResetEmail(form.email.trim())
      setNeedConfirm(true)
      return setInfo('Pendaftaran berhasil. Cek inbox email Anda (dan folder spam/promosi) dan klik link konfirmasi, lalu masuk dengan email atau username + kata sandi. Email belum datang? Tunggu beberapa menit sebelum kirim ulang — layanan email bawaan Supabase hanya mengirim 2 email per jam untuk seluruh project.')
    }
    if (r.pending) {
      // Gabung tim yang sudah ada: akun menunggu persetujuan admin tim.
      return setInfo('Pendaftaran berhasil. Akun Anda menunggu persetujuan admin tim — silakan masuk lagi setelah disetujui.')
    }
    await setCurrentUser(r.user)
    go()
  }
  // Lupa kata sandi (mode Supabase saja): kirim link reset ke email. Pesan
  // sukses selalu generik — Supabase tidak membocorkan apakah email
  // terdaftar, jadi UI pun tidak membedakan.
  const doForgot = async e => {
    e.preventDefault()
    if (cooldown > 0) return
    setErr(''); setErrCode(''); setInfo('')
    setResetBusy(true)
    const r = await requestPasswordReset(resetEmail)
    setResetBusy(false)
    if (r.error) { if (r.retryAfter) startCooldown(r.retryAfter); return setErr(r.error) }
    startCooldown(60)
    setInfo('Permintaan diterima Supabase. Jika email terdaftar, link reset kata sandi dikirim — cek inbox (dan folder spam/promosi), lalu klik link di email itu. Belum datang juga? Tunggu hitung mundur selesai sebelum meminta lagi.')
  }
  // Kirim ulang email konfirmasi pendaftaran (mode Supabase saja).
  const doResend = async e => {
    e.preventDefault()
    if (cooldown > 0) return
    setErr(''); setErrCode(''); setInfo('')
    setResetBusy(true)
    const r = await resendConfirmation(resetEmail)
    setResetBusy(false)
    if (r.error) { if (r.retryAfter) startCooldown(r.retryAfter); return setErr(r.error) }
    startCooldown(60)
    setInfo('Permintaan diterima Supabase. Jika email terdaftar dan belum terkonfirmasi, link konfirmasi baru dikirim — cek inbox (dan folder spam/promosi), lalu klik link itu sebelum masuk. Jika akun sudah terkonfirmasi, tidak ada email baru: langsung masuk dengan email + kata sandi.')
  }
  const fpLogin = async () => {
    setFpMsg(''); setErr(''); setInfo('')
    try {
      if (isSupabaseMode()) {
        // Brankas sesi terenkripsi kunci sidik jari (PRF): bekerja juga
        // sesudah logout, karena logout tidak mencabut refresh token di
        // brankas. Lihat fpVault.js + fingerprintLogin() di supabase.js.
        const r = await fingerprintLogin()
        if (r.error) return setErr(r.error)
        return go()
      }
      const db = loadDB()
      const ids = db.users.filter(x=>x.credId).map(x=>x.credId)
      if (!ids.length) return setErr('Belum ada akun terdaftar fingerprint di perangkat ini')
      const presented = await verify(ids)
      if (!presented) return setErr('Fingerprint tidak dikenali di perangkat ini')
      // Identitas diambil dari kredensial yang BENAR-BENAR disajikan — bukan dari
      // baris pertama di localStorage. credId palsu tidak akan pernah cocok.
      const u = db.users.find(x=>x.credId === presented)
      if (!u) return setErr('Fingerprint tidak dikenali di perangkat ini')
      if (u.status !== 'active') return setErr('Akun masih menunggu persetujuan admin')
      db.session = u.id; saveDB(db)
      await setCurrentUser(u)
      go()
    } catch(e) { setFpMsg(e.name==='NotAllowedError' ? 'Verifikasi dibatalkan' : 'Fingerprint gagal: '+(e.message||e.name)) }
  }
  const fpEnroll = async () => {
    setFpMsg(''); setErr('')
    try {
      const db = loadDB()
      const u = db.users.find(x=>x.id===db.session)
      if (!u) return setErr('Masuk dulu dengan password, lalu daftarkan fingerprint dari halaman Tim')
      if (isSupabaseMode()) {
        const r = await enrollFingerprint(u)
        if (r.credId) { u.credId = r.credId; saveDB(db) }
        setFpMsg(r.sessionDead
          ? 'Sesi masuk sudah tidak berlaku di server — masuk lagi dengan kata sandi, lalu daftarkan ulang fingerprint di halaman Tim.'
          : r.verifyFailed
          ? 'Sesi belum bisa diverifikasi ke server (gangguan jaringan) — coba lagi sebentar lagi.'
          : r.vault
          ? 'Fingerprint terdaftar. Sekarang bisa masuk dengan sidik jari juga sesudah keluar.'
          : 'Fingerprint terdaftar untuk verifikasi absen, tapi perangkat ini tidak mendukung kunci sidik jari (PRF) — masuk sesudah keluar tetap memakai kata sandi.')
        return
      }
      const { credId } = await enroll(u)
      u.credId = credId; saveDB(db)
      setFpMsg('Fingerprint terdaftar. Gunakan untuk masuk berikutnya.')
    } catch(e) { setFpMsg(e.name==='NotAllowedError' ? 'Pendaftaran dibatalkan' : 'Gagal: '+(e.message||e.name)) }
  }
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      {/* Panel kiri: pratinjau papan tugas (data contoh) */}
      <div className="hidden lg:flex flex-col justify-between bg-stone-900 text-stone-100 p-10 border-r border-stone-800">
        <div className="flex items-center gap-2"><img src="/icon-192.png" alt="Kerja Sama" className="h-9 w-9 rounded-lg bg-white object-cover ring-1 ring-stone-700" /><div className="font-disp font-semibold text-2xl">Kerja <span className="text-stone-400">Sama</span></div></div>
        <div>
          <h1 className="font-disp text-4xl font-semibold leading-tight">Tugas, tenggat, dan laporan tim lapangan dalam satu papan.</h1>
          <p className="text-stone-300 mt-4 max-w-md text-sm leading-relaxed">Untuk mandor, surveior, dan anggota tim: siapa mengerjakan apa, kapan tenggatnya, dan laporan apa yang sudah masuk.</p>
        </div>
        <div className="rounded-xl border border-stone-700 bg-stone-800/60">
          <div className="flex items-center justify-between border-b border-stone-700 px-4 py-3">
            <span className="text-sm font-medium">Papan tugas hari ini</span>
            
          </div>
          <div className="divide-y divide-stone-700/70">
            <div className="px-4 py-6 text-center text-sm text-stone-400">Papan mulai kosong — tugas pertama dibuat tim sendiri.</div>
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-xs text-stone-400">
            <span>Progres tim</span>
            <span className="font-mono text-stone-200">0 tugas</span>
          </div>
        </div>
      </div>
      {/* Panel kanan: form */}
      <div className="relative flex flex-col items-center justify-center p-6 bg-canvas">
        <button onClick={toggleDark} title="Tema" aria-label="Ganti tema terang/gelap"
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg border border-line bg-surface text-inksoft hover:text-ink">
          {dark ? <Sun className="h-4 w-4" strokeWidth={1.5}/> : <Moon className="h-4 w-4" strokeWidth={1.5}/>}
        </button>
        <div className="w-full max-w-sm">
          <div className="mb-6 lg:hidden">
            <div className="flex items-center gap-2"><img src="/icon-192.png" alt="Kerja Sama" className="h-8 w-8 rounded-lg bg-white object-cover ring-1 ring-line" /><div className="font-disp font-semibold text-xl text-ink">Kerja <span className="text-dim">Sama</span></div></div>
            <p className="cap mt-5 border-lapangan/50 text-lapangan">Papan tugas tim lapangan</p>
            <p className="font-disp mt-3 text-[28px] font-semibold leading-tight text-ink">Tugas, tenggat, dan laporan dalam satu papan.</p>
          </div>
          {view !== 'auth' ? (
            <div className="space-y-3">
              <h1 className="font-disp text-xl font-semibold text-ink">{view === 'forgot' ? 'Lupa kata sandi' : 'Kirim ulang email konfirmasi'}</h1>
              <p className="text-[13px] text-inksoft">{view === 'forgot' ? 'Masukkan email akun Anda. Kami kirim link untuk membuat kata sandi baru.' : 'Masukkan email yang dipakai saat daftar. Kami kirim ulang link konfirmasinya.'}</p>
              {err && <div className="text-[13px] font-medium text-red bg-red-soft border border-red/30 p-3 rounded-lg">{err}</div>}
              {info && <div className="text-[13px] font-medium text-green bg-green-soft border border-green/30 p-3 rounded-lg">{info}</div>}
              <form onSubmit={view === 'forgot' ? doForgot : doResend} className="space-y-3">
                <Field label="Email" type="email" value={resetEmail} onChange={setResetEmail} />
                <Button type="submit" className="w-full h-12" disabled={resetBusy || cooldown > 0}>{resetBusy ? 'Mengirim…' : cooldown > 0 ? `Tunggu ${cooldown} detik…` : view === 'forgot' ? 'Kirim link reset' : 'Kirim ulang email konfirmasi'}</Button>
              </form>
              <p className="text-xs leading-relaxed text-inksoft">Cek folder spam/promosi juga. Satu alamat hanya bisa meminta email yang sama sekali per 60 detik, dan layanan email bawaan Supabase hanya mengirim 2 email per jam untuk seluruh project — menekan berulang tidak mempercepat, malah menghabiskan jatah.</p>
              <button type="button" onClick={() => { setErr(''); setInfo(''); setView('auth') }} className="w-full text-xs text-inksoft hover:text-ink font-medium py-1">Kembali masuk</button>
            </div>
          ) : (
          <Tabs defaultValue="login">
            <TabsList className="w-full mb-2">
              <TabsTrigger value="login" className="flex-1" onClick={()=>setErr('')}>Masuk</TabsTrigger>
              <TabsTrigger value="daftar" className="flex-1" onClick={()=>setErr('')}>Daftar</TabsTrigger>
            </TabsList>
            {err && <div className="mb-4 text-[13px] font-medium text-red bg-red-soft border border-red/30 p-3 rounded-lg">{err}
              {sbMode && (errCode === 'email_not_confirmed' || errCode === 'username_not_found') && (
                <button type="button" onClick={() => openEmailView('resend')} className="mt-2 block font-semibold underline underline-offset-2">Kirim ulang email konfirmasi</button>
              )}
            </div>}
            {info && <div className="mb-4 text-[13px] font-medium text-green bg-green-soft border border-green/30 p-3 rounded-lg">{info}
              {sbMode && needConfirm && (
                <button type="button" onClick={() => openEmailView('resend')} className="mt-2 block font-semibold underline underline-offset-2">Belum terima email? Kirim ulang konfirmasi</button>
              )}
            </div>}
            <TabsContent value="login">
              <form onSubmit={doLogin} className="space-y-3">
                {sbMode ? (
                  <Field label="Email atau username" value={form.identifier} onChange={v=>setForm({...form,identifier:v})}/>
                ) : (
                  <Field label="Username" value={form.username} onChange={v=>setForm({...form,username:v})}/>
                )}
                <Field label="Kata sandi" type="password" value={form.password} onChange={v=>setForm({...form,password:v})}/>
                <Button type="submit" className="w-full h-12" disabled={authBusy}>{authBusy ? 'Memproses…' : 'Masuk'}</Button>
                {sbMode && (
                  <div className="pt-1 space-y-1">
                    <button type="button" onClick={() => openEmailView('forgot')} className="w-full text-xs text-inksoft hover:text-ink font-medium py-1">Lupa kata sandi?</button>
                    <button type="button" onClick={() => openEmailView('resend')} className="w-full text-xs text-inksoft hover:text-ink font-medium py-1">Belum terima email konfirmasi? Kirim ulang</button>
                  </div>
                )}
              </form>
            </TabsContent>
            <TabsContent value="daftar">
              <form onSubmit={doRegister} className="space-y-3">
                <Field label="Nama lengkap" value={form.name} onChange={v=>setForm({...form,name:v})}/>
                <Field label="Username" value={form.username} onChange={v=>setForm({...form,username:v})}/>
                {sbMode && <Field label="Email (untuk konfirmasi)" type="email" value={form.email} onChange={v=>setForm({...form,email:v})}/>}
                <Field label="Kata sandi" type="password" value={form.password} onChange={v=>setForm({...form,password:v})}/>
                <Field label="ID tim (kosongkan untuk buat tim baru)" value={form.teamId} onChange={v=>setForm({...form,teamId:v})}/>
                <Button type="submit" className="w-full h-12" disabled={authBusy}>{authBusy ? 'Memproses…' : 'Daftar'}</Button>
              </form>
            </TabsContent>
          </Tabs>
          )}
          {view === 'auth' && <div className="flex items-center gap-3 text-xs text-inksoft my-4"><div className="flex-1 border-t border-line"/>atau<div className="flex-1 border-t border-line"/></div>}
          {view === 'auth' && webauthnSupported() && <>
            <Button onClick={fpLogin} variant="outline" className="w-full h-12"><Fingerprint className="h-[18px] w-[18px]" strokeWidth={1.5}/>Masuk dengan fingerprint</Button>
            <button onClick={fpEnroll} className="w-full mt-2 text-xs text-inksoft hover:text-ink font-medium py-1">Daftarkan fingerprint di perangkat ini</button>
            {fpMsg && <p className="text-xs text-center mt-2 font-semibold text-ink">{fpMsg}</p>}
          </>}
          {view === 'auth' && (isSupabaseMode() ? (
            <p className="mt-6 text-xs leading-relaxed text-inksoft">
              Masuk dengan email atau username + kata sandi. Belum punya akun? Daftar di tab Daftar.
            </p>
          ) : (
            <div className="mt-6 rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed text-inksoft">
              Mode demo di perangkat ini: <span className="font-mono text-ink">admin / admin123</span> · <span className="font-mono text-ink">budi / budi123</span>.
              Data hanya tersimpan di browser ini — jangan dipakai untuk tim nyata di perangkat bersama.
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
function BoardRow({title, meta, date, cap, tone, urgent}) {
  return <div className="flex items-center gap-3 px-4 py-3">
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{title}</div>
      <div className="mt-0.5 text-xs text-stone-400">{meta}</div>
    </div>
    <span className={'hidden font-mono text-xs sm:inline ' + (urgent ? 'text-orange-300' : 'text-stone-400')}>{date}</span>
    <span className={'cap ' + tone}>{cap}</span>
  </div>
}
export function Field({label,type='text',value,onChange}) {
  return <label className="block">
    <Label className="block">{label}</Label>
    <Input type={type} value={value} onChange={e=>onChange(e.target.value)} className="mt-1 h-11 text-sm"/>
  </label>
}
