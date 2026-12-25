import { useState, useEffect } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { checkPassword } from '@/lib/crypto.js'
import { webauthnSupported, verify } from '@/lib/webauthn.js'
import { supabase, isSupabaseMode, fetchAttendance, recordAttendanceCheckIn, recordAttendanceCheckOut, checkSupabasePassword } from '@/lib/supabase.js'
import { Button } from '@/components/ui/button.jsx'
import { Card } from '@/components/ui/card.jsx'

// Absen masuk/pulang WAJIB verifikasi identitas — bukan sekadar tombol.
// - Pengguna yang sudah mendaftarkan fingerprint: verifikasi WebAuthn
//   (verify() membatasi kredensial lewat allowCredentials; id yang disajikan
//   HARUS sama dengan credId tersimpan — kredensial palsu ditolak).
// - Fallback (atau bila fingerprint belum terdaftar): konfirmasi kata sandi,
//   dibandingkan dengan hash tersimpan (crypto.js). TIDAK ADA sistem PIN.
// Record absen menyimpan method verifikasi: methodIn / methodOut
// ('fingerprint' | 'password'). Record lama tanpa method tetap tampil.
// ONLINE: pada mode Supabase, daftar hadir dibaca dari tabel `attendance`
// dan check-in/out ditulis ke sana — absen dari satu perangkat terlihat di
// perangkat lain. Mode lokal tetap memakai localStorage seperti biasa.
const METHOD_LABEL = { fingerprint: 'Fingerprint', password: 'Kata sandi' }
const methodLabel = m => METHOD_LABEL[m] || null

export default function AttendanceMod() {
  const sbMode = isSupabaseMode()
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const today = new Date().toDateString()
  // Mode lokal: daftar hadir dari localStorage. Mode Supabase: dari tabel
  // `attendance` (diambil sekali saat halaman dibuka).
  const [att, setAtt] = useState([])
  const [attLoading, setAttLoading] = useState(sbMode)
  const [attError, setAttError] = useState('')
  const [nameById, setNameById] = useState({})
  const list = sbMode ? att : (db.attendance||[]).filter(a=>!a.teamId || a.teamId===user.teamId)
  const mineToday = list.find(a=>a.userId===user.id && new Date(a.in).toDateString()===today)
  const mineOpen = [...list].filter(a=>a.userId===user.id && !a.out).sort((x,y)=>y.in-x.in)[0]
  const mine = mineToday || mineOpen

  useEffect(() => {
    if (!sbMode) return
    let alive = true
    ;(async () => {
      const [a, u] = await Promise.all([
        fetchAttendance(user.teamId),
        supabase.from('users').select('id,name').eq('team_id', user.teamId),
      ])
      if (!alive) return
      if (a?.error) setAttError('Gagal memuat daftar hadir online: ' + a.error)
      else if (a?.rows) setAtt(a.rows)
      const rows = u?.data || []
      if (rows.length) setNameById(Object.fromEntries(rows.map(r => [r.id, r.name])))
      setAttLoading(false)
    })()
    return () => { alive = false }
  }, [])

  // langkah verifikasi: null | 'verify'
  const [verifying, setVerifying] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const action = mine ? 'out' : 'in'
  const fpAvailable = !!(user.credId && webauthnSupported())

  const doMark = async (method) => {
    if (sbMode) {
      setBusy(true)
      try {
        if (!mine) {
          const id = 'a' + Date.now()
          const r = await recordAttendanceCheckIn({ id, teamId: user.teamId, userId: user.id, method })
          if (r?.error) { setErr('Gagal menyimpan absen online: ' + r.error); setBusy(false); return }
          setAtt(prev => [r.row || { userId: user.id, in: Date.now(), out: null, methodIn: method, methodOut: null, _attId: id }, ...prev])
        } else if (!mine.out) {
          if (!mine._attId) { setErr('Record absen online ini tidak punya id — muat ulang halaman'); setBusy(false); return }
          const r = await recordAttendanceCheckOut(mine._attId, method)
          if (r?.error) { setErr('Gagal menyimpan absen online: ' + r.error); setBusy(false); return }
          const now = Date.now()
          setAtt(prev => prev.map(a => a === mine ? (r.row || { ...a, out: now, methodOut: method }) : a))
        } else return
      } catch (e) { setErr('Gagal menyimpan absen online: ' + (e.message || e.name)); setBusy(false); return }
      setVerifying(false); setPw(''); setErr(''); setBusy(false)
      return
    }
    const fresh = loadDB()
    const now = Date.now()
    let next
    const cur = [...fresh.attendance].filter(a=>a.userId===user.id && (!a.teamId||a.teamId===user.teamId) && !a.out).sort((x,y)=>y.in-x.in)[0] || fresh.attendance.find(a=>a.userId===user.id && new Date(a.in).toDateString()===today)
    if (!cur) {
      next = {...fresh, attendance:[...fresh.attendance, {userId:user.id, teamId:user.teamId, in:now, out:null, methodIn:method}]}
    } else if (!cur.out) {
      next = {...fresh, attendance:fresh.attendance.map(a=>a===cur?{...a, out:now, methodOut:method}:a)}
    } else return
    saveDB(next); setDb(next)
    setVerifying(false); setPw(''); setErr(''); setBusy(false)
  }

  const verifyFingerprint = async () => {
    setErr(''); setBusy(true)
    try {
      const fresh = loadDB()
      const u = fresh.users.find(x=>x.id===user.id)
      if (!u || !u.credId) { setErr('Fingerprint belum terdaftar untuk akun ini'); setBusy(false); return }
      const presented = await verify([u.credId])
      // allowCredentials sudah membatasi authenticator; tetap cocokkan id
      // yang disajikan dengan yang tersimpan — kredensial asing ditolak.
      if (presented && presented === u.credId) return doMark('fingerprint')
      setErr('Fingerprint tidak dikenali di perangkat ini')
    } catch(e) {
      setErr(e.name==='NotAllowedError' ? 'Verifikasi fingerprint dibatalkan' : 'Fingerprint gagal: '+(e.message||e.name))
    }
    setBusy(false)
  }

  const verifyPassword = async () => {
    setErr('')
    if (!pw) return setErr('Masukkan kata sandi Anda')
    setBusy(true)
    try {
      if (sbMode) {
        // Mode Supabase: tidak ada hash kata sandi tersimpan (kredensial
        // disimpan Supabase Auth) — verifikasi dengan masuk ulang lewat Auth.
        // Email diambil dari sesi hidup di dalam checkSupabasePassword
        // (B1-F3), bukan dari parameter — pemanggil tidak mengirim email.
        if (await checkSupabasePassword(pw)) return doMark('password')
        setErr('Kata sandi salah')
        setBusy(false)
        return
      }
      const fresh = loadDB()
      const u = fresh.users.find(x=>x.id===user.id)
      if (!u) { setErr('Akun tidak ditemukan'); setBusy(false); return }
      if (await checkPassword(pw, u.password)) return doMark('password')
      setErr('Kata sandi salah')
    } catch(e) { setErr('Verifikasi gagal: '+(e.message||e.name)) }
    setBusy(false)
  }

  const todayAll = list.filter(a=>new Date(a.in).toDateString()===today)
  const displayName = a => nameById[a.userId] || db.users.find(u=>u.id===a.userId)?.name || a.userId
  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <h1 className="text-xl font-semibold text-ink mb-5">Absen hadir</h1>
      <Card className="p-6 text-center mb-4">
        <div className="text-inksoft text-[13px]">{attLoading ? 'Memuat daftar hadir online…' : mine ? (mine.out ? `Absensi hari ini lengkap (masuk: ${methodLabel(mine.methodIn)||'—'}, pulang: ${methodLabel(mine.methodOut)||'—'})` : `Masuk ${new Date(mine.in).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})} (${methodLabel(mine.methodIn)||'—'}) — tinggal absen pulang`) : 'Belum absen hari ini'}</div>
        {attError && <p className="text-xs text-red mt-2">{attError}</p>}
        {!verifying ? (
          <Button onClick={()=>{ setVerifying(true); setErr(''); setPw('') }} disabled={attLoading || !!attError || !!(mine&&mine.out)} className="w-full h-12 mt-3 text-sm">
            {mine ? (mine.out ? 'Selesai' : 'Absen pulang') : 'Absen masuk'}
          </Button>
        ) : (
          <div className="mt-4 text-left">
            <p className="text-[13px] font-semibold mb-2">Verifikasi identitas untuk absen {action==='in' ? 'masuk' : 'pulang'}</p>
            {fpAvailable ? (
              <Button onClick={verifyFingerprint} disabled={busy} className="w-full h-12 text-sm">Verifikasi dengan fingerprint</Button>
            ) : (
              <p className="text-xs text-inksoft mb-2">Fingerprint belum terdaftar di perangkat ini — daftarkan di halaman Tim. Sementara itu, verifikasi dengan kata sandi.</p>
            )}
            <div className="flex items-center gap-2 my-3"><span className="h-px flex-1 bg-line"/><span className="text-xs text-inksoft">atau kata sandi</span><span className="h-px flex-1 bg-line"/></div>
            <input type="password" value={pw} onChange={e=>setPw(e.target.value)}
              onKeyDown={e=>{ if(e.key==='Enter') verifyPassword() }}
              placeholder="Kata sandi Anda" className="w-full h-11 px-3 rounded-lg border border-line bg-surface text-ink text-sm outline-none" />
            <Button onClick={verifyPassword} disabled={busy} variant="outline" className="w-full h-11 mt-2 text-sm">Verifikasi dengan kata sandi</Button>
            {err && <p className="text-xs text-red mt-2">{err}</p>}
            <button onClick={()=>{ setVerifying(false); setErr(''); setPw(''); setBusy(false) }} className="w-full mt-2 text-xs text-inksoft hover:text-ink font-semibold py-1">Batal</button>
          </div>
        )}
      </Card>
      <Card className="p-5">
        <h3 className="font-disp font-semibold text-sm mb-2">Hadir hari ini ({todayAll.length}){sbMode ? ' · online' : ''}</h3>
        {sbMode && <p className="text-xs text-inksoft mb-2">Cara verifikasi di bawah ini dilaporkan oleh pengguna (self-reported) — bukan bukti biometrik yang diverifikasi server.</p>}
        {todayAll.map(a=>(
          <div key={a._attId || a.userId} className="flex gap-2 py-2 text-sm border-b border-line last:border-0">
            <b>{displayName(a)}</b>
            <span className="ml-auto text-inksoft text-xs">masuk {new Date(a.in).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}{methodLabel(a.methodIn) ? ` · ${methodLabel(a.methodIn)}` : ''}{a.out && ` · pulang ${new Date(a.out).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}${methodLabel(a.methodOut) ? ` · ${methodLabel(a.methodOut)}` : ''}`}</span>
          </div>
        ))}
        {todayAll.length===0 && <p className="text-inksoft text-[13px]">Belum ada yang absen.</p>}
      </Card>
    </div>
  )
}
