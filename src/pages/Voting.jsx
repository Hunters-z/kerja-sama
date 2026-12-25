import { useState, useEffect } from 'react'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { fmtDate } from '@/lib/format.js'
import { Plus, Vote, Lock, Unlock } from 'lucide-react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { showToast } from '@/lib/toast.js'
import { isoLocalDate } from '@/lib/format.js'

export default function Voting() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ q:'', options:['',''], deadline:'' })

  const [sp] = useSearchParams()
  if (!user) return <Navigate to="/login" replace />
  const persist = next => { saveDB(next); setDb(next) }
  const polls = (db.polls||[]).filter(p=>p.teamId===user.teamId).slice().reverse()

  const vote = (pollId, optIdx) => {
    const target = (db.polls||[]).find(p=>p.id===pollId)
    if (!target || target.teamId!==user.teamId || target.closed || (target.deadline && String(target.deadline).slice(0,10) < isoLocalDate())) { if (target?.deadline) showToast('Voting sudah lewat batas waktu.'); return }
    const next = { ...db, polls:db.polls.map(p=>p.id===pollId ? {...p, votes:{...p.votes, [user.id]:optIdx}} : p) }
    logAct(next, {name:user.name, teamId:user.teamId}, 'memberikan suara pada voting', 'vote')
    persist(next)
  }
  const toggleClose = p => {
    // C2-F4: hanya pembuat (byId, bukan display name) atau admin yang boleh
    // mengunci/membuka — dicek di dalam fungsi, bukan hanya saat render.
    // Poll lama tanpa byId fallback ke perbandingan nama.
    const isOwner = p.byId ? p.byId === user.id : p.by === user.name
    if (p.teamId!==user.teamId) return
    const next = { ...db, polls:db.polls.map(x=>x.id===p.id?{...x, closed: isOwner || user.role==='admin' ? !p.closed : p.closed}:x) }
    persist(next)
  }
  const create = e => {
    e.preventDefault()
    const opts = [...new Set(form.options.map(o=>o.trim()).filter(Boolean))]
    if (!form.q.trim() || opts.length<2) { showToast('Isi pertanyaan dan minimal 2 pilihan berbeda.'); return }
    const next = { ...db, polls:[...(db.polls||[]), { id:'p'+Date.now(), teamId:user.teamId, q:form.q.trim(), options:opts, votes:{}, by:user.name, byId:user.id, closed:false, deadline:form.deadline }] }
    logAct(next, {name:user.name, teamId:user.teamId}, 'membuat voting "'+form.q.trim()+'"', 'vote')
    persist(next); setModal(false); setForm({ q:'', options:['',''], deadline:'' })
  }

  useEffect(()=>{ const t=setInterval(()=>setDb(loadDB()),2500); return ()=>clearInterval(t) },[])

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div>
          <h1 className="text-xl font-semibold text-ink">Voting dan keputusan tim</h1>
          <p className="text-[13px] text-inksoft mt-0.5">Kesepakatan kerja, jadwal rapat, dan prioritas proyek diputuskan di sini.</p>
        </div>
        <button onClick={()=>setModal(true)} className="btn-dark self-start sm:self-auto !px-4 !py-2"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Buat voting</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {polls.map(p=>{
          const total = Object.keys(p.votes||{}).length
          const mine = p.votes?.[user.id]
          return (
          <div key={p.id} className={'flex flex-col justify-between rounded-xl border bg-surface p-5 shadow-hairline '+(sp.get('open')===p.id?'border-lapangan ring-1 ring-lapangan':'border-line')}>
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className={'cap '+(p.closed?'border-line bg-surface text-inksoft':'border-green/40 bg-green-soft text-green')}>{p.closed?'Keputusan final':'Aktif'}</span>
                {p.deadline && <span className="font-mono text-xs text-dim">{fmtDate(p.deadline)}</span>}
              </div>
              <h3 className="text-sm font-semibold text-ink leading-snug mb-1">{p.q}</h3>
              <p className="text-xs text-dim mb-4">Oleh <span className="text-inksoft">{p.by}</span> • <span className="font-mono">{total}</span> suara</p>
              <div className="space-y-2">
                {p.options.map((o,i)=>{
                  const count = Object.values(p.votes||{}).filter(v=>v===i).length
                  const pc = total?Math.round(count/total*100):0
                  return (
                    <button key={i} disabled={p.closed} onClick={()=>vote(p.id,i)}
                      className={'relative w-full overflow-hidden rounded-lg border bg-canvas p-3 text-left transition-colors duration-200 hover:border-dim/60 disabled:cursor-default '+(mine===i?'border-dim/60':'border-line')}>
                      {total>0 && <div className="absolute inset-y-0 left-0 bg-ink/10" style={{width:pc+'%'}}/>}
                      <div className="relative flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 font-medium text-ink">
                          {mine===i
                            ? <svg className="h-3.5 w-3.5 text-inksoft shrink-0" strokeWidth={1.5} viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
                            : <span className="h-3.5 w-3.5 rounded-full border border-dim shrink-0"/>}
                          {o}
                        </span>
                        {total>0 && <span className="font-mono text-xs text-inksoft shrink-0">{count} suara</span>}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-line flex items-center justify-end text-xs">
              {((p.byId ? p.byId === user.id : p.by === user.name) || user.role === 'admin') && (
                <button onClick={()=>toggleClose(p)} className="inline-flex items-center gap-1 text-xs font-medium text-inksoft hover:text-ink">
                  {p.closed ? <Unlock className="h-3 w-3" strokeWidth={1.5}/> : <Lock className="h-3 w-3" strokeWidth={1.5}/>}
                  {p.closed?'Buka kembali':'Kunci keputusan'}</button>)}
            </div>
          </div>
        )})}
        {polls.length===0 && <div className="md:col-span-2 rounded-xl border border-dashed border-line p-10 text-center text-xs text-dim">
          <Vote className="h-6 w-6 mx-auto mb-2" strokeWidth={1.5}/>Belum ada voting. Buat voting pertama untuk mengambil keputusan tim.</div>}
      </div>

      {modal && <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
        <div onClick={()=>setModal(false)} className="fixed inset-0 bg-zinc-950/30 animate-overlay-in"/>
        <form onSubmit={create} className="dari-tombol relative z-10 w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-float space-y-4">
          <h3 className="text-sm font-semibold text-ink">Buat voting</h3>
          <input required autoFocus value={form.q} onChange={e=>setForm({...form,q:e.target.value})} placeholder="Pertanyaan voting..." className="field !text-sm font-medium"/>
          {form.options.map((o,i)=>(
            <input key={i} value={o} onChange={e=>setForm({...form,options:form.options.map((x,j)=>j===i?e.target.value:x)})} placeholder={'Pilihan '+(i+1)} className="field"/>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={()=>setForm({...form,options:[...form.options,'']})} className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-inksoft hover:bg-subtle">+ Pilihan</button>
            {form.options.length>2 && <button type="button" onClick={()=>setForm({...form,options:form.options.slice(0,-1)})} className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-dim hover:text-lapangan">− Pilihan</button>}
          </div>
          <label className="space-y-1 block"><span className="text-xs font-medium text-inksoft">Batas waktu (opsional)</span>
            <input type="date" value={form.deadline} onChange={e=>setForm({...form,deadline:e.target.value})} className="field font-mono"/></label>
          <button type="submit" className="btn-dark w-full !py-2">Publikasikan voting</button>
        </form>
      </div>}
    </div>
  )
}
