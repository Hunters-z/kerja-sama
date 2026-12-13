import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadDB, saveDB, login as dbLogin, register as dbRegister } from '@/lib/db.js'
import { setCurrentUser, login as sbLogin, register as sbRegister, isSupabaseMode, saveCredId, getCurrentUser, requestPasswordReset, resendConfirmation } from '@/lib/supabase'
import { webauthnSupported, enroll, verify } from '@/lib/webauthn.js'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import { Fingerprint } from 'lucide-react'

export default function Login() {
  const [form, setForm] = useState({username:'', email:'', password:'', name:'', teamId:'', identifier:''})
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [fpMsg, setFpMsg] = useState('')
  const [view, setView] = useState('auth') // auth | forgot | resend
  const [resetEmail, setResetEmail] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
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
    setErr(''); setInfo('')
    const r = await login(sbMode ? form.identifier : form.username, form.password)
    if (r.error) return setErr(r.error)
    await setCurrentUser(r.user)
    go()
  }
  const doRegister = async e => {
    e.preventDefault()
    setErr(''); setInfo('')
    if (!form.name || !form.username || !form.password || (sbMode && !form.email)) return setErr('Lengkapi semua kolom')
    const r = await register(form)
    if (r.error) return setErr(r.error)
    if (r.confirmEmail) {
      // Mode Supabase, Confirm email aktif: akun Auth dibuat tapi belum bisa
      // dipakai sebelum link konfirmasi di inbox diklik. TIDAK auto-login.
      return setInfo('Pendaftaran berhasil. Cek inbox email Anda dan klik link konfirmasi, lalu masuk dengan email atau username + kata sandi.')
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
    setErr(''); setInfo('')
    setResetBusy(true)
    const r = await requestPasswordReset(resetEmail)
    setResetBusy(false)
    if (r.error) return setErr(r.error)
    setInfo('Jika email terdaftar, link reset kata sandi sudah dikirim. Cek inbox (dan folder spam), lalu klik link di email itu.')
  }
  // Kirim ulang email konfirmasi pendaftaran (mode Supabase saja).
  const doResend = async e => {
    e.preventDefault()
    setErr(''); setInfo('')
    setResetBusy(true)
    const r = await resendConfirmation(resetEmail)
    setResetBusy(false)
    if (r.error) return setErr(r.error)
    setInfo('Email konfirmasi dikirim ulang. Cek inbox (dan folder spam), lalu klik link konfirmasi sebelum masuk.')
  }
  const fpLogin = async () => {
    setFpMsg(''); setErr(''); setInfo('')
    try {
      if (isSupabaseMode()) {
        // Tanpa sesi Auth, RLS memblokir pencarian users lewat cred_id — jadi
        // cocokkan fingerprint dengan cermin lokal, lalu pulihkan sesi Auth
        // yang tersimpan (bila masih berlaku). Fingerprint di sini membuka
        // kunci sesi yang sudah ada, bukan membuat sesi baru.
        const db = loadDB()
        const ids = db.users.filter(x=>x.credId).map(x=>x.credId)
        if (!ids.length) return setErr('Belum ada fingerprint terdaftar di perangkat ini')
        const presented = await verify(ids)
        if (!presented) return setErr('Fingerprint tidak dikenali di perangkat ini')
        const local = db.users.find(x=>x.credId === presented)
        if (!local) return setErr('Fingerprint tidak dikenali di perangkat ini')
        if (local.status !== 'active') return setErr('Akun masih menunggu persetujuan admin')
        const authUser = await getCurrentUser()
        if (!authUser || authUser.id !== local.id) return setErr('Sesi sudah berakhir — masuk dengan kata sandi')
        await setCurrentUser(authUser)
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
      const credId = await enroll(u)
      u.credId = credId; saveDB(db)
      await saveCredId(u.id, credId)
      setFpMsg('Fingerprint terdaftar. Gunakan untuk masuk berikutnya.')
    } catch(e) { setFpMsg(e.name==='NotAllowedError' ? 'Pendaftaran dibatalkan' : 'Gagal: '+(e.message||e.name)) }
  }
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      {/* Panel kiri: pratinjau papan tugas (data contoh) */}
      <div className="hidden lg:flex flex-col justify-between bg-zinc-900 dark:bg-zinc-950 text-white p-10 border-r border-zinc-800">
        <div className="flex items-center gap-2"><img src="/icon-192.png" alt="Kerja Sama" className="h-9 w-9 rounded-lg bg-white object-cover ring-1 ring-zinc-700" /><div className="font-disp font-semibold text-2xl">Kerja<span className="text-zinc-500">Sama</span></div></div>
        <div>
          <h1 className="font-disp text-4xl font-semibold leading-tight">Tugas, tenggat, dan laporan tim lapangan dalam satu papan.</h1>
          <p className="text-zinc-400 mt-4 max-w-md text-sm leading-relaxed">Untuk mandor, surveior, dan anggota tim: siapa mengerjakan apa, kapan tenggatnya, dan laporan apa yang sudah masuk.</p>
        </div>
        <div className="rounded-xl border border-zinc-700 bg-zinc-800/60">
          <div className="flex items-center justify-between border-b border-zinc-700 px-4 py-3">
            <span className="text-sm font-medium">Papan tugas hari ini</span>
            <span className="font-mono text-xs text-zinc-400">contoh</span>
          </div>
          <div className="divide-y divide-zinc-700/70">
            <BoardRow title="Survey lokasi proyek Cibinong" meta="Budi · Operasional" date="Besok" cap="Dikerjakan" tone="border-orange-300/60 text-orange-200" />
            <BoardRow title="Kirim laporan mingguan" meta="Budi · Operasional" date="Hari ini" cap="Belum mulai" tone="border-zinc-500 text-zinc-300" urgent />
            <BoardRow title="Sinkronisasi data sensor" meta="Admin · Proyek demo" date="Kemarin" cap="Selesai" tone="border-green-300/50 text-green-200" />
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-xs text-zinc-400">
            <span>Progres tim</span>
            <span className="font-mono text-zinc-200">1 dari 3 selesai</span>
          </div>
        </div>
      </div>
      {/* Panel kanan: form */}
      <div className="flex flex-col items-center justify-center p-6 bg-canvas dark:bg-zinc-950">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2 mb-4 lg:hidden"><img src="/icon-192.png" alt="Kerja Sama" className="h-8 w-8 rounded-lg bg-white object-cover ring-1 ring-line dark:ring-zinc-700" /><div className="font-disp font-semibold text-xl text-ink dark:text-white">Kerja<span className="text-zinc-500">Sama</span></div></div>
          {view !== 'auth' ? (
            <div className="space-y-3">
              <h1 className="font-disp text-xl font-semibold text-ink dark:text-white">{view === 'forgot' ? 'Lupa kata sandi' : 'Kirim ulang email konfirmasi'}</h1>
              <p className="text-[13px] text-inksoft">{view === 'forgot' ? 'Masukkan email akun Anda. Kami kirim link untuk membuat kata sandi baru.' : 'Masukkan email yang dipakai saat daftar. Kami kirim ulang link konfirmasinya.'}</p>
              {err && <div className="text-[13px] font-medium text-red bg-red-soft border border-red/30 p-3 rounded-lg">{err}</div>}
              {info && <div className="text-[13px] font-medium text-green-700 bg-green-50 border border-green/30 p-3 rounded-lg">{info}</div>}
              <form onSubmit={view === 'forgot' ? doForgot : doResend} className="space-y-3">
                <Field label="Email" type="email" value={resetEmail} onChange={setResetEmail} />
                <Button type="submit" className="w-full h-12" disabled={resetBusy}>{resetBusy ? 'Mengirim…' : view === 'forgot' ? 'Kirim link reset' : 'Kirim ulang'}</Button>
              </form>
              <button type="button" onClick={() => { setErr(''); setInfo(''); setView('auth') }} className="w-full text-xs text-inksoft hover:text-zinc-800 font-medium py-1">Kembali masuk</button>
            </div>
          ) : (
          <Tabs defaultValue="login">
            <TabsList className="w-full mb-2">
              <TabsTrigger value="login" className="flex-1" onClick={()=>setErr('')}>Masuk</TabsTrigger>
              <TabsTrigger value="daftar" className="flex-1" onClick={()=>setErr('')}>Daftar</TabsTrigger>
            </TabsList>
            {err && <div className="mb-4 text-[13px] font-medium text-red bg-red-soft border border-red/30 p-3 rounded-lg">{err}</div>}
            {info && <div className="mb-4 text-[13px] font-medium text-green-700 bg-green-50 border border-green/30 p-3 rounded-lg">{info}</div>}
            <TabsContent value="login">
              <form onSubmit={doLogin} className="space-y-3">
                {sbMode ? (
                  <Field label="Email atau username" value={form.identifier} onChange={v=>setForm({...form,identifier:v})}/>
                ) : (
                  <Field label="Username" value={form.username} onChange={v=>setForm({...form,username:v})}/>
                )}
                <Field label="Kata sandi" type="password" value={form.password} onChange={v=>setForm({...form,password:v})}/>
                <Button type="submit" className="w-full h-12">Masuk</Button>
                {sbMode && (
                  <div className="pt-1 space-y-1">
                    <button type="button" onClick={() => { setErr(''); setInfo(''); setView('forgot') }} className="w-full text-xs text-inksoft hover:text-zinc-800 font-medium py-1">Lupa kata sandi?</button>
                    <button type="button" onClick={() => { setErr(''); setInfo(''); setView('resend') }} className="w-full text-xs text-inksoft hover:text-zinc-800 font-medium py-1">Belum terima email konfirmasi? Kirim ulang</button>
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
                <Button type="submit" className="w-full h-12">Daftar</Button>
              </form>
            </TabsContent>
          </Tabs>
          )}
          {view === 'auth' && <div className="flex items-center gap-3 text-xs text-inksoft my-4"><div className="flex-1 border-t border-line"/>atau<div className="flex-1 border-t border-line"/></div>}
          {view === 'auth' && webauthnSupported() && <>
            <Button onClick={fpLogin} variant="outline" className="w-full h-12"><Fingerprint className="h-[18px] w-[18px]" strokeWidth={1.5}/>Masuk dengan fingerprint</Button>
            <button onClick={fpEnroll} className="w-full mt-2 text-xs text-inksoft hover:text-zinc-800 font-medium py-1">Daftarkan fingerprint di perangkat ini</button>
            {fpMsg && <p className="text-xs text-center mt-2 font-semibold text-zinc-dark">{fpMsg}</p>}
          </>}
          {view === 'auth' && (isSupabaseMode() ? (
            <p className="mt-6 text-xs leading-relaxed text-inksoft">
              Masuk dengan email atau username + kata sandi. Belum punya akun? Daftar di tab Daftar.
            </p>
          ) : (
            <div className="mt-6 rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed text-inksoft dark:border-zinc-800 dark:bg-zinc-900">
              Mode demo di perangkat ini: <span className="font-mono text-ink dark:text-zinc-100">admin / admin123</span> · <span className="font-mono text-ink dark:text-zinc-100">budi / budi123</span>.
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
      <div className="mt-0.5 text-xs text-zinc-400">{meta}</div>
    </div>
    <span className={'hidden font-mono text-xs sm:inline ' + (urgent ? 'text-orange-300' : 'text-zinc-400')}>{date}</span>
    <span className={'cap ' + tone}>{cap}</span>
  </div>
}
export function Field({label,type='text',value,onChange}) {
  return <label className="block">
    <Label className="block">{label}</Label>
    <Input type={type} value={value} onChange={e=>onChange(e.target.value)} className="mt-1 h-11 text-sm"/>
  </label>
}
