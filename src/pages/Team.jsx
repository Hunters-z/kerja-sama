import { useEffect, useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { saveCredId, supabase, isSupabaseMode } from '@/lib/supabase'
import { webauthnSupported, enroll } from '@/lib/webauthn.js'
import { Button } from '@/components/ui/button.jsx'
import { Card } from '@/components/ui/card.jsx'
import { Badge } from '@/components/ui/badge.jsx'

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
    if (sbMode) {
      const { data, error } = await supabase.rpc('admin_update_member', { p_member_id: id, p_status: 'active', p_role: null })
      if (error || data?.error) {
        setMsg('Gagal menyetujui: ' + (data?.error === 'not_admin' ? 'Anda bukan admin tim ini' : (error?.message || 'coba lagi')))
        setTimeout(()=>setMsg(''),4000)
        return
      }
      setSbMembers(ms => (ms || []).map(u => u.id === id ? { ...u, status: 'active' } : u))
    }
    refresh({...db, users:db.users.map(u=>u.id===id?{...u,status:'active'}:u)})
  }
  const reject = async id => {
    if (sbMode) {
      const { data, error } = await supabase.rpc('admin_remove_member', { p_member_id: id })
      if (error || data?.error) {
        setMsg('Gagal menolak: ' + (data?.error === 'not_admin' ? 'Anda bukan admin tim ini' : (error?.message || 'coba lagi')))
        setTimeout(()=>setMsg(''),4000)
        return
      }
      setSbMembers(ms => (ms || []).filter(u => u.id !== id))
    }
    refresh({...db, users:db.users.filter(u=>u.id!==id)})
  }
  const doEnroll = async () => {
    try {
      const credId = await enroll(user)
      refresh({...db, users:db.users.map(u=>u.id===user.id?{...u,credId}:u)})
      await saveCredId(user.id, credId)
      setMsg('✓ Fingerprint terdaftar — gunakan untuk login cepat')
    } catch(e) { setMsg(e.name==='NotAllowedError' ? 'Pendaftaran dibatalkan' : 'Gagal: '+(e.message||e.name)) }
    setTimeout(()=>setMsg(''),4000)
  }
  const regenTeamId = () => refresh({...db, teams:db.teams.map(t=>t.id===user.teamId?{...t, id:'T-'+Math.random().toString(36).slice(2,7).toUpperCase()}:t)})
  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-5">Tim</h1>
      {msg && <Card className="p-3.5 mb-4 text-[13px] font-bold">{msg}</Card>}
      <Card className="p-5 mb-4 flex flex-wrap items-center gap-3">
        <div>
          <div className="text-[11.5px] font-bold text-inksoft uppercase">ID Tim (bagikan ke anggota)</div>
          <div className="font-disp text-2xl font-extrabold text-blue tracking-wider">{team?.id}</div>
        </div>
        {user.role==='admin' && !sbMode && <Button onClick={regenTeamId} variant="secondary" size="sm" className="rounded-full ml-auto">Regenerate ID</Button>}
      </Card>
      <Card className="p-5">
        <h3 className="font-disp font-bold text-[14px] mb-3">Anggota ({members.filter(m=>m.status==='active').length} aktif)</h3>
        {members.map(m=>(
          <div key={m.id} className="flex items-center gap-3 py-2.5 border-b border-line last:border-0 text-[13.5px]">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-zinc to-zinc text-white grid place-items-center text-[11px] font-bold">{m.name.slice(0,2).toUpperCase()}</div>
            <div><b>{m.name}</b><div className="text-[11.5px] text-inksoft">@{m.username} · {m.role}</div></div>
            <div className="ml-auto flex gap-2">
              {m.status==='pending' ? <>
                <Badge variant="warning">Pending</Badge>
                {user.role==='admin' && <>
                  <Button onClick={()=>approve(m.id)} size="sm" className="rounded-full h-6 px-2.5 text-[10px] bg-green-soft text-emerald-700 hover:bg-green hover:text-white shadow-none">Setujui</Button>
                  <Button onClick={()=>reject(m.id)} size="sm" className="rounded-full h-6 px-2.5 text-[10px] bg-red-soft text-red hover:bg-red hover:text-white shadow-none">Tolak</Button>
                </>}
              </> : <>
                {m.credId && <Badge>👆 Fingerprint</Badge>}
                <Badge variant="success">Aktif</Badge>
              </>}
            </div>
          </div>
        ))}
      </Card>
      {webauthnSupported() && (
        <Button onClick={doEnroll} className="w-full h-12 mt-4">👆 Daftarkan fingerprint untuk akun ini</Button>
      )}
    </div>
  )
}
