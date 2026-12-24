import { useEffect, useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { enrollFingerprint, supabase, isSupabaseMode } from '@/lib/supabase'
import { webauthnSupported, enroll } from '@/lib/webauthn.js'
import { roleLabel } from '@/lib/format.js'
import { Button } from '@/components/ui/button.jsx'
import { Card } from '@/components/ui/card.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Fingerprint } from 'lucide-react'

export default function Team() {
  const [db, setDb] = useState(loadDB())
  const [msg, setMsg] = useState('')
  const [sbMembers, setSbMembers] = useState(null)
  const [sbTeam, setSbTeam] = useState(null)
  const user = currentUser()
  const sbMode = isSupabaseMode()
  // Mode Supabase: anggota & tim dibaca dari Supabase (pendaftar yang masih
  // pending hidup di sana, bukan di localStorage). Mode lokal: dari localDB.
  useEffect(() => {
    if (!sbMode) return
    let alive = true
    ;(async () => {
      const { data: ms } = await supabase.from('users').select('*').eq('team_id', user.teamId)
      // .limit(1) (bukan .maybeSingle()): 0 baris pada .maybeSingle() = 406 + console error.
      const { data: tms } = await supabase.from('teams').select('*').eq('id', user.teamId).limit(1)
      const tm = (tms || [])[0]
      if (!alive) return
      setSbMembers(ms || [])
      setSbTeam(tm || null)
    })()
    return () => { alive = false }
  }, [user.teamId])
  const team = sbMode ? sbTeam : db.teams.find(t=>t.id===user.teamId)
  const members = sbMode ? (sbMembers || []) : db.users.filter(u=>u.teamId===user.teamId)
  const refresh = next => { saveDB(next); setDb({...next}) }
  // Persetujuan/penolakan anggota (mode Supabase) lewat RPC admin (§1.2e):
  // update/delete langsung ke users ditolak RLS (tidak ada policy tulis) —
  // RPC memeriksa pemanggil adalah admin AKTIF dari tim yang sama. Bila RPC
  // gagal (mis. bukan admin), tampilkan pesan dan JANGAN ubah state optimistis.
  const approve = async id => {
    if (user.role !== 'admin') { setMsg('Hanya admin tim yang bisa menyetujui anggota.'); return }
    if (sbMode) {
      const { data, error } = await supabase.rpc('admin_update_member', { p_member_id: id, p_status: 'active', p_role: null })
      if (error || data?.error) {
        setMsg('Gagal menyetujui: ' + (data?.error === 'not_admin' ? 'Anda bukan admin tim ini' : (error?.message || 'coba lagi')))
        setTimeout(()=>setMsg(''),4000)
        return
      }
      setSbMembers(ms => (ms || []).map(u => u.id === id ? { ...u, status: 'active' } : u))
    }
    refresh({...db, users:db.users.map(u=>u.id===id&&u.teamId===user.teamId?{...u,status:'active'}:u)})
  }
  const reject = async id => {
    if (user.role !== 'admin') { setMsg('Hanya admin tim yang bisa menolak anggota.'); return }
    if (id === user.id) { setMsg('Tidak bisa menolak akun sendiri.'); return }
    if (sbMode) {
      const { data, error } = await supabase.rpc('admin_remove_member', { p_member_id: id })
      if (error || data?.error) {
        setMsg('Gagal menolak: ' + (data?.error === 'not_admin' ? 'Anda bukan admin tim ini' : (error?.message || 'coba lagi')))
        setTimeout(()=>setMsg(''),4000)
        return
      }
      setSbMembers(ms => (ms || []).filter(u => u.id !== id))
    }
    refresh({...db, users:db.users.filter(u=>!(u.id===id&&u.teamId===user.teamId))})
  }
  const doEnroll = async () => {
    try {
      if (sbMode) {
        // Sekalian buat brankas sesi terenkripsi kunci sidik jari (PRF)
        // agar login fingerprint tetap bisa sesudah keluar/logout.
        const r = await enrollFingerprint(user)
        if (r.credId) refresh({...db, users:db.users.map(u=>u.id===user.id?{...u,credId:r.credId}:u)})
        setMsg(r.sessionDead
          ? 'Sesi masuk sudah tidak berlaku di server, jadi fingerprint belum didaftarkan. Keluar, masuk lagi dengan kata sandi, lalu daftarkan ulang fingerprint di sini.'
          : r.verifyFailed
          ? 'Sesi belum bisa diverifikasi ke server (gangguan jaringan) — fingerprint belum didaftarkan, coba lagi sebentar lagi.'
          : r.vault
          ? 'Fingerprint terdaftar. Sekarang bisa masuk dengan sidik jari juga sesudah keluar.'
          : 'Fingerprint terdaftar untuk verifikasi absen, tapi perangkat ini tidak mendukung kunci sidik jari (PRF) — masuk sesudah keluar tetap memakai kata sandi.')
      } else {
        const { credId } = await enroll(user)
        refresh({...db, users:db.users.map(u=>u.id===user.id?{...u,credId}:u)})
        setMsg('Fingerprint terdaftar. Gunakan untuk masuk cepat.')
      }
    } catch(e) { setMsg(e.name==='NotAllowedError' ? 'Pendaftaran dibatalkan' : 'Gagal: '+(e.message||e.name)) }
    setTimeout(()=>setMsg(''),6000)
  }
  // C2-F3 (KS-1): tombol Regenerate ID DIHAPUS — dulu hanya menulis ulang
  // teams[].id tanpa memperbarui users[].teamId (dan channel/tugas/dokumen
  // yang difilter teamId), sehingga satu klik mengasingkan seluruh tim tanpa
  // jalan pulih di UI. ID tim tidak lagi bisa diubah.
  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-xl font-semibold text-ink mb-5">Tim</h1>
      {msg && <Card className="p-4 mb-4 text-[13px] font-semibold">{msg}</Card>}
      <Card className="p-5 mb-4 flex flex-wrap items-center gap-3">
        <div>
          <div className="text-xs font-medium text-inksoft">ID tim, bagikan ke anggota baru</div>
          <div className="mt-1 font-mono text-xl font-medium text-ink">{team?.id}</div>
        </div>
      </Card>
      <Card className="p-5">
        <h3 className="font-semibold text-sm mb-3">Anggota ({members.filter(m=>m.status==='active').length} aktif)</h3>
        {members.map(m=>(
          <div key={m.id} className="flex items-center gap-3 py-2 border-b border-line last:border-0 text-sm">
            <div className="w-9 h-9 rounded-full bg-ink text-surface grid place-items-center text-xs font-semibold">{String(m.name||'?').slice(0,2).toUpperCase()}</div>
            <div><b>{m.name}</b><div className="text-xs text-inksoft">@{m.username} · {roleLabel(m.role)}</div></div>
            <div className="ml-auto flex gap-2">
              {m.status==='pending' ? <>
                <Badge variant="warning">Menunggu persetujuan</Badge>
                {user.role==='admin' && <>
                  <Button onClick={()=>approve(m.id)} size="sm" className="h-8 rounded-lg px-3 text-xs border border-green/40 bg-green-soft text-green hover:bg-green-soft shadow-none">Setujui</Button>
                  <Button onClick={()=>reject(m.id)} size="sm" className="h-8 rounded-lg px-3 text-xs border border-red/40 bg-red-soft text-red hover:bg-red-soft shadow-none">Tolak</Button>
                </>}
              </> : <>
                {(m.credId || m.cred_id) && <Badge>Fingerprint</Badge>}
              </>}
            </div>
          </div>
        ))}
      </Card>
      {webauthnSupported() && (
        <Button onClick={doEnroll} variant="outline" className="mt-4 h-10"><Fingerprint className="h-[18px] w-[18px]" strokeWidth={1.5}/>{user.credId ? 'Daftarkan ulang fingerprint untuk akun ini' : 'Daftarkan fingerprint untuk akun ini'}</Button>
      )}
    </div>
  )
}
