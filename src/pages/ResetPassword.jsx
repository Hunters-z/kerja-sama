import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, isSupabaseMode, updatePassword, disableFingerprintVault } from '@/lib/supabase'
import { Button } from '@/components/ui/button.jsx'
import { Field } from './Login.jsx'

// Halaman tujuan link reset kata sandi (redirectTo di requestPasswordReset).
// Supabase menukar ?code= di URL jadi sesi recovery secara otomatis saat
// getSession() dipanggil (PKCE, detectSessionInUrl default true) — halaman
// ini hanya perlu menunggu sesi itu ada, lalu updateUser() mengganti kata
// sandi. Tanpa sesi (link kedaluwarsa / dibuka langsung) tampilkan pesan
// invalid + jalan minta link baru. Sesi recovery dicabut setelah kata sandi
// berhasil diubah; user masuk lagi dari /login dengan kata sandi baru.
export default function ResetPassword() {
  const [view, setView] = useState('checking') // checking | ready | invalid | success
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const sbMode = isSupabaseMode()

  useEffect(() => {
    if (!sbMode) { setView('invalid'); return }
    let done = false
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (done) return
      const dariLinkReset = /[?&#](code=|type=recovery)/.test(window.location.href)
      if (session && (event === 'PASSWORD_RECOVERY' || (dariLinkReset && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')))) {
        done = true
        setView('ready')
      }
    })
    const dariLinkReset = /[?&#](code=|type=recovery)/.test(window.location.href)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (done) return
      if (session && dariLinkReset) { done = true; setView('ready') }
    })
    const t = setTimeout(() => { if (!done) { done = true; setView('invalid') } }, 8000)
    return () => { done = true; clearTimeout(t); subscription.unsubscribe() }
  }, [sbMode])

  const doReset = async e => {
    e.preventDefault()
    setErr('')
    if (pw1 !== pw2) return setErr('Konfirmasi kata sandi tidak cocok')
    setBusy(true)
    const r = await updatePassword(pw1)
    setBusy(false)
    if (r.error) return setErr(r.error)
    // Cabut sesi recovery: user masuk lagi dari /login dengan kata sandi baru.
    // Kata sandi baru mencabut sesi lama di server, jadi brankas fingerprint
    // lama ikut mati — hapus sekalian agar tidak ditawari login yang pasti gagal.
    disableFingerprintVault()
    try { await supabase.auth.signOut() } catch {}
    setView('success')
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-canvas">
      <div className="w-full max-w-sm">
        <div className="font-disp font-semibold text-xl mb-4 text-ink">Kerja <span className="text-dim">Sama</span></div>
        {view === 'checking' && (
          <p className="text-[13px] text-inksoft">Memeriksa link reset…</p>
        )}
        {view === 'ready' && (
          <form onSubmit={doReset} className="space-y-3">
            <h1 className="font-disp text-xl font-semibold text-ink">Buat kata sandi baru</h1>
            <p className="text-[13px] text-inksoft">Masukkan kata sandi baru untuk akun Anda (minimal 6 karakter).</p>
            {err && <div className="text-[13px] font-medium text-red bg-red-soft border border-red/30 p-3 rounded-lg">{err}</div>}
            <Field label="Kata sandi baru" type="password" value={pw1} onChange={setPw1} />
            <Field label="Ulangi kata sandi baru" type="password" value={pw2} onChange={setPw2} />
            <Button type="submit" className="w-full h-12" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan kata sandi baru'}</Button>
          </form>
        )}
        {view === 'success' && (
          <div className="space-y-3">
            <div className="text-[13px] font-medium text-green bg-green-soft border border-green/30 p-3 rounded-lg">Kata sandi berhasil diubah. Masuk dengan kata sandi baru.</div>
            <Button className="w-full h-12" onClick={() => nav('/login')}>Ke halaman masuk</Button>
          </div>
        )}
        {view === 'invalid' && (
          <div className="space-y-3">
            <h1 className="font-disp text-xl font-semibold text-ink">Link tidak valid</h1>
            <p className="text-[13px] text-inksoft">Link reset ini tidak valid atau sudah kedaluwarsa{!sbMode ? ', atau aplikasi sedang berjalan di mode lokal (reset kata sandi hanya tersedia di mode Supabase)' : ''}. Minta link baru dari halaman masuk.</p>
            <Button className="w-full h-12" onClick={() => nav('/login')}>Kembali masuk</Button>
          </div>
        )}
              </div>
    </div>
  )
}
