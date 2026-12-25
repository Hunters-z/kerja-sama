import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { fmtTimestamp, isoLocalDate } from '@/lib/format.js'
import { showToast } from '@/lib/toast.js'
import { CalendarClock, Copy, Plus, Trash2, StickyNote, History } from 'lucide-react'

export default function Extras() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [sp] = useSearchParams()
  const [tab, setTab] = useState(sp.get('tab')==='snippets'?'snippets':sp.get('tab')==='activity'?'activity':'calendar')
  const persist = next => { saveDB(next); setDb(next) }
  const log = (next, action, icon) => logAct(next, {name:user.name, teamId:user.teamId}, action, icon)

  const navigate = useNavigate()
  const tasks = db.tasks.filter(t=>t.teamId===user.teamId)
  const pad = n => String(n).padStart(2,'0')
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
  const today = isoOf(new Date())
  const [cursor, setCursor] = useState(() => { const d=new Date(); return { y:d.getFullYear(), m:d.getMonth() } })
  const [selected, setSelected] = useState(today)
  const [filterProject, setFilterProject] = useState('ALL')
  const [filterPriority, setFilterPriority] = useState('ALL')

  // Tanda kalender dari data bertanggal yang sudah ada: tenggat tugas
  // (pengingat), tenggat proyek, tenggat voting. Pengumuman/absen adalah
  // cap waktu kejadian lewat, bukan tenggat — tidak ditandai.
  const statusLabel = { 'To Do':'Belum mulai','On Progress':'Dikerjakan','Review':'Ditinjau','Done':'Selesai' }
  const events = useMemo(() => {
    const map = {}
    const add = (date, ev) => { if (!date) return; const k=String(date).slice(0,10); (map[k] ||= []).push(ev) }
    for (const t of tasks.filter(t=>(filterProject==='ALL'||(t.project||'Operasional')===filterProject)&&(filterPriority==='ALL'||(t.priority||'Sedang')===filterPriority))) add(t.deadline, {
      kind:'tugas', title:t.title, route:'/tugas?open='+t.id,
      sub:`${t.remindTime ? 'Pengingat '+t.remindTime.replace(':','.')+' · ' : ''}PIC ${db.users.find(u=>u.id===t.assignee)?.name||'—'} · ${statusLabel[t.status]||t.status}`,
      urgent: t.status!=='Done' && String(t.deadline).slice(0,10) <= today,
      done: t.status==='Done',
    })
    for (const pr of (db.projects||[]).filter(x=>x.teamId===user.teamId)) add(pr.deadline, {
      kind:'proyek', title:`Tenggat proyek ${pr.name}`, route:'/proyek', sub:'Proyek', urgent:false, done:false,
    })
    for (const poll of (db.polls||[]).filter(x=>x.teamId===user.teamId && !x.closed)) add(poll.deadline, {
      kind:'voting', title:`Voting: ${poll.q}`, route:'/voting', sub:'Tenggat voting', urgent:false, done:false,
    })
    return map
  }, [db, user.teamId, today, filterProject, filterPriority])

  const BULAN_PANJANG = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
  const first = new Date(cursor.y, cursor.m, 1)
  const startOffset = (first.getDay() + 6) % 7 // Senin = kolom pertama
  const cells = Array.from({length:42}, (_,i) => {
    const d = new Date(cursor.y, cursor.m, 1 - startOffset + i)
    return { date:d, iso:isoOf(d), inMonth:d.getMonth()===cursor.m }
  })
  const moveMonth = delta => setCursor(c => { const d=new Date(c.y, c.m+delta, 1); return { y:d.getFullYear(), m:d.getMonth() } })
  const goToday = () => { const d=new Date(); setCursor({y:d.getFullYear(), m:d.getMonth()}); setSelected(today) }
  const dotClass = ev => ev.done ? 'bg-dim/50' : ev.urgent ? 'bg-lapangan' : ev.kind==='proyek' ? 'border border-gold bg-transparent' : ev.kind==='voting' ? 'bg-green' : 'bg-ink'
  const kindLabel = { tugas:'Tugas', proyek:'Proyek', voting:'Voting' }
  const selectedEvents = events[selected] || []
  const selectedLabel = new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(selected+'T00:00:00'))
  const fmt = iso => new Intl.DateTimeFormat('id-ID',{weekday:'short',day:'numeric',month:'short'}).format(new Date(String(iso).slice(0,10)+'T00:00:00'))
  const roadmap = [
    { period:'Hari ini dan prioritas', tag:'',
      entries: tasks.filter(t=>t.deadline && String(t.deadline).slice(0,10)<=today && t.status!=='Done').map(t=>`${t.title} · PIC ${db.users.find(u=>u.id===t.assignee)?.name||'—'}`) },
    { period:'Minggu ini', tag:'',
      entries: tasks.filter(t=>t.deadline>today && t.deadline<=isoLocalDate(7) && t.status!=='Done').map(t=>`${fmt(t.deadline)} — ${t.title}`) },
    { period:'Mendatang dan tanpa tenggat', tag:'',
      entries: tasks.filter(t=>!t.deadline || t.deadline>isoLocalDate(7)).filter(t=>t.status!=='Done').map(t=>t.title) },
  ]

  const snippets = (db.snippets||[]).filter(s=>s.teamId===user.teamId)
  const addSnippet = () => { const next={...db, snippets:[...(db.snippets||[]), { id:'s'+Date.now(), teamId:user.teamId, title:'Catatan baru', content:'' }]}; log(next,'menambahkan catatan tempel','sticky-note'); persist(next) }
  const delSnippet = s => { const next={...db, snippets:(db.snippets||[]).filter(x=>!(x.id===s.id&&x.teamId===user.teamId))}; persist(next) }
  const copy = async s => { try { await navigator.clipboard.writeText(s.content); showToast('Catatan tersalin') } catch { showToast('Gagal menyalin — salin manual dari kotak catatan') } }

  const activity = (db.activity||[]).filter(a=>a.teamId===user.teamId).slice(0,40)

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div>
          <h1 className="text-xl font-semibold text-ink">Tenggat, catatan tempel, dan riwayat</h1>
          <p className="text-xs text-inksoft mt-0.5">Referensi cepat tenggat tim, catatan tempel, dan log aktivitas pekerjaan.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-subtle p-0.5 self-start sm:self-auto">
          {[['calendar','Kalender'],['snippets','Catatan tempel'],['activity','Riwayat']].map(([k,l])=>(
            <button key={k} onClick={()=>setTab(k)} className={'rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-200 '+(tab===k?'bg-surface text-ink shadow-hairline':'text-inksoft')}>{l}</button>
          ))}
        </div>
      </div>

      {tab==='calendar' && <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <select value={filterProject} onChange={e=>setFilterProject(e.target.value)} aria-label="Saring proyek" className="field sm:w-52">
            <option value="ALL">Semua proyek</option>
            {[...new Set(tasks.map(t=>t.project||'Operasional'))].map(n=><option key={n} value={n}>{n}</option>)}
          </select>
          <select value={filterPriority} onChange={e=>setFilterPriority(e.target.value)} aria-label="Saring prioritas" className="field sm:w-52">
            <option value="ALL">Semua prioritas</option>
            {['Tinggi','Sedang','Rendah'].map(n=><option key={n} value={n}>{n}</option>)}
          </select>
          <button onClick={()=>navigate('/tugas?new=1')} className="btn-dark sm:ml-auto"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Tugas baru</button>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-hairline">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-ink">{BULAN_PANJANG[cursor.m]} <span className="font-light text-inksoft">{cursor.y}</span></h2>
              <p className="mt-0.5 text-xs text-inksoft">{Object.entries(events).filter(([k])=>k.startsWith(`${cursor.y}-${pad(cursor.m+1)}`)).reduce((n,[,v])=>n+v.length,0)} tenggat dan pengingat bulan ini</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={goToday} className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-inksoft hover:text-ink hover:bg-subtle transition-colors duration-200">Hari ini</button>
              <button onClick={()=>moveMonth(-1)} aria-label="Bulan lalu" className="grid h-8 w-8 place-items-center rounded-full border border-line text-inksoft hover:text-ink hover:bg-subtle transition-colors duration-200">‹</button>
              <button onClick={()=>moveMonth(1)} aria-label="Bulan depan" className="grid h-8 w-8 place-items-center rounded-full border border-line text-inksoft hover:text-ink hover:bg-subtle transition-colors duration-200">›</button>
            </div>
          </div>
          <div key={`${cursor.y}-${cursor.m}`} className="animate-enter mt-4">
            <div className="grid grid-cols-7 gap-1">
              {['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map((d,i)=>(
                <div key={d} className={'py-1 text-center text-xs font-medium '+(i>=5?'text-lapangan':'text-inksoft')}>{d}</div>
              ))}
              {cells.map((cell,i)=>{
                const evs=events[cell.iso]||[]; const isToday=cell.iso===today; const isSelected=cell.iso===selected; const weekend=i%7>=5
                return (
                  <button key={cell.iso} onClick={()=>setSelected(cell.iso)} aria-label={`${cell.date.getDate()} ${BULAN_PANJANG[cell.date.getMonth()]}${evs.length?`, ${evs.length} isi`:''}`}
                    className={'flex h-14 sm:h-16 flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-200 hover:bg-subtle '+(weekend&&cell.inMonth?'bg-lapangan/5 ':'')+(isSelected&&!isToday?'ring-1 ring-line bg-subtle ':'')+(cell.inMonth?'':'opacity-35')}>
                    <span className={isToday?'grid h-8 w-8 place-items-center rounded-full bg-lapangan text-sm font-semibold text-white':'text-sm '+(weekend?'font-medium text-lapangan':'text-ink')}>{cell.date.getDate()}</span>
                    <span className="flex h-1.5 items-center gap-1">{evs.slice(0,3).map((ev,j)=><span key={j} className={'h-1.5 w-1.5 rounded-full '+dotClass(ev)}/>)}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-inksoft">
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-lapangan"/>Tenggat hari ini / lewat</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ink"/>Tenggat tugas</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full border border-gold"/>Tenggat proyek</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-green"/>Tenggat voting</span>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-hairline">
          <h3 className="text-sm font-semibold text-ink">{selectedLabel}{selected===today?' · hari ini':''}</h3>
          <p className="text-xs text-dim mt-0.5">{selectedEvents.length ? `${selectedEvents.length} isi pada tanggal ini` : 'Tidak ada tenggat atau pengingat.'}</p>
          <ul className="mt-2 space-y-1">
            {selectedEvents.map((ev,i)=>(
              <li key={i}><button onClick={()=>navigate(ev.route)} className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-subtle transition-colors duration-200">
                <span className={'mt-1.5 h-2 w-2 shrink-0 rounded-full '+dotClass(ev)}/>
                <span className="min-w-0 flex-1"><span className={'block text-[13px] font-medium '+(ev.done?'text-dim line-through':'text-ink')}>{ev.title}</span><span className="block text-xs text-inksoft">{ev.sub}</span></span>
                <span className="cap shrink-0 border-line text-inksoft">{kindLabel[ev.kind]}</span>
              </button></li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {roadmap.map(slot=>(
          <div key={slot.period} className="rounded-xl border border-line bg-surface p-4 shadow-hairline">
            <div className="flex items-center justify-between border-b border-line pb-2 mb-3"><span className="text-[13px] font-semibold text-ink">{slot.period}</span><span className="font-mono text-xs text-dim">{slot.entries.length}</span></div>
            <ul className="space-y-2 text-xs text-inksoft">
              {slot.entries.map((e,i)=><li key={i} className="flex items-start gap-2"><CalendarClock className="h-3.5 w-3.5 text-dim mt-0.5 shrink-0" strokeWidth={1.5}/><span>{e}</span></li>)}
              {slot.entries.length===0 && <li className="text-dim">Tidak ada tenggat.</li>}
            </ul>
          </div>
        ))}
        </div>

        {tasks.filter(t=>!t.deadline && t.status!=='Done').length>0 && <div className="rounded-xl border border-line bg-surface p-4 shadow-hairline">
          <p className="mb-2 text-[13px] font-semibold text-ink">Tugas tanpa tenggat ({tasks.filter(t=>!t.deadline && t.status!=='Done').length})</p>
          <div className="flex flex-wrap gap-1.5">{tasks.filter(t=>!t.deadline && t.status!=='Done').map(t=>(
            <button key={t.id} onClick={()=>navigate('/tugas?open='+t.id)} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-inksoft hover:text-ink transition-colors duration-200">{t.title}</button>))}</div>
        </div>}
      </div>}

      {tab==='snippets' && <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-inksoft">Catatan tempel dan template salin cepat</span>
          <button onClick={addSnippet} className="text-xs font-medium text-ink hover:underline">+ Tambah catatan</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {snippets.map(s=>(
            <div key={s.id} className="rounded-xl border border-line bg-surface p-4 shadow-hairline space-y-2">
              <div className="flex items-center justify-between gap-2">
                <input value={s.title} onChange={e=>persist({...db, snippets:(db.snippets||[]).map(x=>x.id===s.id&&x.teamId===user.teamId?{...x,title:e.target.value}:x)})}
                  className="w-full bg-transparent text-xs font-semibold text-ink focus:outline-none"/>
                <div className="flex items-center gap-1">
                  <button onClick={()=>copy(s)} title="Salin" className="rounded-md border border-line p-1.5 text-inksoft hover:text-ink"><Copy className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
                  <button onClick={()=>delSnippet(s)} className="rounded-md p-1.5 text-dim hover:text-lapangan"><Trash2 className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
                </div>
              </div>
              <textarea value={s.content} onChange={e=>persist({...db, snippets:(db.snippets||[]).map(x=>x.id===s.id&&x.teamId===user.teamId?{...x,content:e.target.value}:x)})}
                rows={3} className="w-full resize-none bg-transparent font-mono text-xs leading-relaxed text-inksoft focus:outline-none"/>
            </div>
          ))}
          {snippets.length===0 && <div className="md:col-span-2 rounded-xl border border-dashed border-line p-8 text-center text-xs text-dim">
            <StickyNote className="h-5 w-5 mx-auto mb-2" strokeWidth={1.5}/>Belum ada catatan tempel.</div>}
        </div>
      </div>}

      {tab==='activity' && <div className="rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div className="space-y-3">
          {activity.map(a=>(
            <div key={a.id} className="flex items-start gap-3 border-b border-line pb-3 last:border-0 last:pb-0">
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-canvas text-inksoft">
                <History className="h-3.5 w-3.5" strokeWidth={1.5}/>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-ink"><strong className="font-semibold">{a.actor}</strong>{' '}{a.action}</p>
                <span className="font-mono text-xs text-dim">{fmtTimestamp(a.at)}</span>
              </div>
            </div>
          ))}
          {activity.length===0 && <p className="py-6 text-center text-xs text-dim">Belum ada aktivitas tercatat.</p>}
        </div>
      </div>}
    </div>
  )
}
