import { useState } from 'react'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { fmtDate } from '@/lib/format.js'
import { taskPct, teamPct, PROGRES_JELAS } from '@/lib/progress.js'
import { Plus, CalendarDays, ListChecks } from 'lucide-react'
import { showToast } from '@/lib/toast.js'
import { motion } from 'motion/react'
import { AngkaMenghitung, BilahProgres, wadahBergantian, itemBergantian } from '@/components/animasi.jsx'

export default function Projects() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ name:'', description:'', deadline:'' })

  const persist = next => { saveDB(next); setDb(next) }
  const projects = (db.projects||[]).filter(p=>p.teamId===user.teamId)
  const tasks = db.tasks.filter(t=>t.teamId===user.teamId)

  const list = projects.map(p => {
    const pt = tasks.filter(t=>(t.project||'Operasional')===p.name)
    return { ...p, tasks:pt, total:pt.length, completed:pt.filter(t=>t.status==='Done').length,
      percent: teamPct(pt) }
  })
  const overall = teamPct(tasks)

  const addProject = e => {
    e.preventDefault(); if (!form.name.trim()) return
    // Tugas menunjuk proyek lewat NAMA: nama ganda (atau "Operasional")
    // membuat progres/hapus proyek tercampur antarproyek.
    if (form.name.trim().toLowerCase() === 'operasional' || projects.some(p => p.name.toLowerCase() === form.name.trim().toLowerCase())) {
      showToast('Nama proyek sudah dipakai di tim ini — pakai nama lain.'); return
    }
    const next = { ...db, projects:[...(db.projects||[]), { id:'p'+Date.now(), teamId:user.teamId, name:form.name.trim(), description:form.description, deadline:form.deadline }] }
    logAct(next, {name:user.name, teamId:user.teamId}, 'membuat proyek "'+form.name.trim()+'"', 'folder-plus')
    persist(next); setModal(false); setForm({ name:'', description:'', deadline:'' })
  }
  const delProject = p => {
    if (user.role !== 'admin') { showToast('Hanya admin tim yang bisa menghapus proyek.'); return }
    if (!confirm('Hapus proyek "'+p.name+'"? Tugas di dalamnya menjadi Operasional.')) return
    const next = { ...db, projects: db.projects.filter(x=>!(x.id===p.id && x.teamId===user.teamId)),
      tasks: db.tasks.map(t=>(t.teamId===user.teamId && (t.project||'')===p.name)?{...t,project:'Operasional'}:t) }
    logAct(next, {name:user.name, teamId:user.teamId}, 'menghapus proyek "'+p.name+'"', 'trash-2')
    persist(next)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div data-reveal className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div>
          <h1 className="text-xl font-semibold text-ink">Proyek dan progres</h1>
          <p className="text-[13px] text-inksoft mt-0.5">Persen di halaman ini sama rumusnya dengan dashboard dan sidebar.</p>
        </div>
        <button onClick={()=>setModal(true)} className="btn-dark self-start sm:self-auto !px-4 !py-2"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Proyek baru</button>
      </div>

      <div className="rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3">
          <div>
            <span className="text-[13px] font-semibold text-inksoft">Seluruh ruang kerja</span>
            <div className="mt-1 flex items-baseline gap-2">
              <AngkaMenghitung value={overall} suffix="%" className="font-mono text-2xl sm:text-3xl font-semibold text-ink" />
              <span className="text-[13px] text-inksoft"><AngkaMenghitung value={tasks.filter(t=>t.status==='Done').length} /> dari <AngkaMenghitung value={tasks.length} /> pekerjaan tuntas</span>
            </div>
          </div>
          <p className="max-w-xs text-xs leading-snug text-dim">{PROGRES_JELAS}, bukan hanya tugas yang sudah tuntas.</p>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-hairline">
          <BilahProgres value={overall} />
        </div>
      </div>

      <motion.div className="grid grid-cols-1 md:grid-cols-2 gap-4" variants={wadahBergantian} initial="hidden" animate="show">
        {list.map(p=>(
          <motion.div key={p.id} variants={itemBergantian} className="flex flex-col justify-between rounded-xl border border-line bg-surface p-5 shadow-hairline">
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-ink">{p.name}</h3>
                    {p.percent===100 && p.total>0 && <span className="cap border-green/40 bg-green-soft text-green">Tuntas</span>}
                  </div>
                  <p className="mt-0.5 text-xs text-inksoft">{p.description}</p>
                </div>
                <AngkaMenghitung value={p.percent} suffix="%" className="font-mono text-base font-semibold text-ink shrink-0" />
              </div>
              <div className="mt-3 mb-2 h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                <BilahProgres value={p.percent} className={p.percent===100 && p.total>0?'bg-green-700':'bg-ink'} />
              </div>
              <div className="flex items-center justify-between text-xs text-inksoft mb-4">
                <span><span className="font-mono"><AngkaMenghitung value={p.completed} />/<AngkaMenghitung value={p.total} /></span> tuntas · persen termasuk langkah tugas</span>
                {p.deadline ? <span className="flex items-center gap-1 font-mono text-xs text-dim"><CalendarDays className="h-3.5 w-3.5" strokeWidth={1.5}/>{fmtDate(p.deadline)}</span> : <span/>}
              </div>
              <div className="border-t border-line pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[13px] font-semibold text-inksoft">Daftar pekerjaan</span>
                  <button onClick={()=>delProject(p)} className="text-xs font-medium text-dim hover:text-lapangan">Hapus proyek</button>
                </div>
                <div className="space-y-1.5">
                  {p.tasks.map(t=>(
                    <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-canvas">
                      <span className={'text-xs truncate '+(t.status==='Done'?'line-through text-dim':'text-ink')}>{t.title}</span>
                      {t.status!=='Done' && <span className="font-mono text-xs text-dim shrink-0" title="Progres tugas ini, termasuk langkahnya">{taskPct(t)}%</span>}
                    </div>
                  ))}
                  {p.tasks.length===0 && <p className="py-3 text-center text-xs text-dim">Belum ada pekerjaan di proyek ini.</p>}
                </div>
              </div>
            </div>
          </motion.div>
        ))}
        {list.length===0 && <div className="md:col-span-2 rounded-xl border border-dashed border-line p-10 text-center text-xs text-dim">
          <ListChecks className="h-6 w-6 mx-auto mb-2" strokeWidth={1.5}/>Belum ada proyek. Buat proyek pertama untuk melacak progres tim.</div>}
      </motion.div>

      {modal && <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
        <div onClick={()=>setModal(false)} className="fixed inset-0 bg-zinc-950/30 animate-overlay-in"/>
        <form onSubmit={addProject} className="dari-tombol relative z-10 w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-float space-y-4">
          <h3 className="text-sm font-semibold text-ink">Proyek baru</h3>
          <input required autoFocus value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Nama proyek..." className="field !text-sm font-medium"/>
          <textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} rows={2} placeholder="Deskripsi singkat..." className="field"/>
          <label className="space-y-1 block"><span className="text-xs font-medium text-inksoft">Tenggat proyek</span>
            <input type="date" value={form.deadline} onChange={e=>setForm({...form,deadline:e.target.value})} className="field font-mono"/></label>
          <button type="submit" className="btn-dark w-full !py-2">Buat proyek</button>
        </form>
      </div>}
    </div>
  )
}
