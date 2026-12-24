import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { DOC_TEMPLATES } from '@/components/Shell.jsx'
import { fmtTimestamp } from '@/lib/format.js'
import { FileText, BookOpen, Target, Briefcase, ClipboardList, Lightbulb, Layers, Folder, CheckSquare, CalendarDays, Compass, ShieldCheck, Bookmark, Award, Cpu, Users, Trash2, ChevronUp, ChevronDown, Info, Plus, Shapes, Check, X } from 'lucide-react'

const ICONS = ['file-text','book-open','target','briefcase','clipboard-list','lightbulb','layers','folder','check-square','calendar','compass','shield-check','bookmark','award','cpu']
const ICON_MAP = { 'file-text':FileText, 'book-open':BookOpen, 'target':Target, 'briefcase':Briefcase, 'clipboard-list':ClipboardList,
  'lightbulb':Lightbulb, 'layers':Layers, 'folder':Folder, 'check-square':CheckSquare, 'calendar':CalendarDays,
  'compass':Compass, 'shield-check':ShieldCheck, 'bookmark':Bookmark, 'award':Award, 'cpu':Cpu }
const TPL_ICON = { users:Users, 'book-open':BookOpen, target:Target, 'check-square':CheckSquare }

export default function Documents() {
  const [sp, setSp] = useSearchParams()
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const docs = (db.docs||[]).filter(d=>d.teamId===user.teamId)
  const [activeId, setActiveId] = useState(sp.get('id') || (sp.get('new') ? '' : docs[0]?.id || ''))
  const [tplOpen, setTplOpen] = useState(!!sp.get('new'))
  const [iconOpen, setIconOpen] = useState(false)
  const active = docs.find(d=>d.id===activeId) || null
  // Dokumen lama tanpa blocks (mis. Quick Note versi lama) dinormalisasi di loadDB,
  // tapi tetap dijaga di sini: editor tidak pernah membaca .blocks/.title dari null.
  const blocks = active?.blocks ?? []

  const persist = next => { saveDB(next); setDb(next) }
  const log = (next, action) => logAct(next, {name:user.name, teamId:user.teamId}, action, 'file-text')

  const createDoc = tpl => {
    const d = { id:'d'+Date.now(), teamId:user.teamId, icon:tpl.icon||'file-text', title:tpl.name, category:tpl.category||'Umum',
      pic:user.name, updatedAt:new Date().toISOString(), blocks:(tpl.blocks||[]).map((b,i)=>({...b, id:'b'+Date.now()+'-'+i})) }
    const next = {...db, docs:[...(db.docs||[]), d]}
    log(next, 'membuat dokumen "'+d.title+'"')
    persist(next); setTplOpen(false); setActiveId(d.id); setSp({})
  }
  const updateDoc = patch => {
    if (!active) return
    const next = { ...db, docs:(db.docs||[]).map(d=>d.id===active.id&&d.teamId===user.teamId?{...d,...patch, updatedAt:new Date().toISOString()}:d) }
    persist(next)
  }
  const delDoc = () => { if (!active) return; if (!confirm('Hapus dokumen ini?')) return
    const next = {...db, docs:(db.docs||[]).filter(d=>!(d.id===active.id&&d.teamId===user.teamId))}
    log(next, 'menghapus dokumen "'+active.title+'"')
    persist(next); setActiveId(docs.find(d=>d.id!==active.id)?.id || ''); }

  const addBlock = type => updateDoc({ blocks:[...blocks, { id:'b'+Date.now()+Math.random(), type, content:'', checked:false }] })
  const setBlock = (idx, patch) => updateDoc({ blocks:blocks.map((b,i)=>i===idx?{...b,...patch}:b) })
  const removeBlock = idx => updateDoc({ blocks:blocks.filter((_,i)=>i!==idx) })
  const moveBlock = (idx, dir) => { const t = idx+dir; if (t<0 || t>=blocks.length) return
    const nb=[...blocks]; [nb[idx],nb[t]]=[nb[t],nb[idx]]; updateDoc({blocks:nb}) }

  // Tanpa dokumen aktif (termasuk ?new=1 dan dokumen rusak): tampilkan daftar +
  // modal template, JANGAN render editor — editor membaca active.title/blocks.
  if (!active) return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-ink">Dokumen dan catatan</h1>
        <button onClick={()=>setTplOpen(true)} className="btn-dark"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Dokumen baru</button>
      </div>
      {docs.length===0 ? <div className="rounded-xl border border-dashed border-line p-10 text-center text-xs text-dim">
        <FileText className="h-6 w-6 mx-auto mb-2" strokeWidth={1.5}/>Belum ada dokumen. Buat dari template untuk mulai.</div> :
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {docs.map(d=>{ const DocIcon = ICON_MAP[d.icon] || FileText; return <button key={d.id} onClick={()=>setActiveId(d.id)} className="rounded-xl border border-line bg-surface p-4 text-left shadow-hairline hover:border-dim/50 transition-colors duration-200">
          <DocIcon className="h-4 w-4 text-inksoft mb-2" strokeWidth={1.5}/>
          <p className="text-sm font-semibold text-ink">{d.title}</p>
          <p className="text-xs text-dim mt-0.5">{d.category} • {d.pic}</p>
        </button>})}
      </div>}
      {tplOpen && <TemplateModal onClose={()=>setTplOpen(false)} onPick={createDoc}/>}
    </div>
  )

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mx-auto max-w-3xl">
        <div className="rounded-xl border border-line bg-surface shadow-hairline overflow-hidden">
          <div className="p-5 sm:p-8 lg:p-10">
            <div className="flex items-center justify-between gap-2 mb-5 text-xs">
              <button onClick={()=>{setActiveId(''); setSp({})}} className="text-[13px] font-medium text-inksoft hover:text-ink">← Semua dokumen</button>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-dim flex items-center gap-1"><Check className="h-3 w-3 text-green-700" strokeWidth={2}/> Tersimpan</span>
                <button onClick={delDoc} className="text-dim hover:text-lapangan"><Trash2 className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
              </div>
            </div>
            <div className="relative flex items-center gap-3 mb-5">
              <button onClick={()=>setIconOpen(v=>!v)} title="Ganti ikon dokumen" className="grid h-10 w-10 place-items-center rounded-lg border border-line bg-canvas text-ink hover:border-dim/60 transition-colors duration-200">
                {(() => { const ActiveIcon = ICON_MAP[active.icon] || Shapes; return <ActiveIcon className="h-4 w-4" strokeWidth={1.5}/> })()}</button>
              {iconOpen && <div style={{ transformOrigin: 'top left' }} className="animate-pop-in absolute left-0 top-12 z-20 grid grid-cols-5 gap-1.5 rounded-xl border border-line bg-surface p-3 shadow-float w-48">
                {ICONS.map(ic=>{ const Ic = ICON_MAP[ic] || FileText; return <button key={ic} onClick={()=>{updateDoc({icon:ic}); setIconOpen(false)}} className={'grid h-8 w-8 place-items-center rounded-lg hover:bg-subtle transition-colors duration-200 '+(active.icon===ic?'bg-subtle text-ink':'text-inksoft')}><Ic className="h-4 w-4" strokeWidth={1.5}/></button> })}
              </div>}
              <input value={active.title} onChange={e=>updateDoc({title:e.target.value})} placeholder="Judul dokumen…"
                className="w-full bg-transparent text-xl sm:text-2xl font-semibold tracking-tight text-ink placeholder-dim focus:outline-none"/>
            </div>
            <div className="mb-6 rounded-lg border border-line bg-canvas p-3 text-xs space-y-2">
              <div className="grid grid-cols-3 sm:grid-cols-4 items-center gap-2">
                <span className="text-dim">Kategori</span>
                <input value={active.category} onChange={e=>updateDoc({category:e.target.value})} className="col-span-2 sm:col-span-3 bg-transparent font-medium text-ink focus:outline-none"/>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 items-center gap-2">
                <span className="text-dim">Penanggung jawab</span>
                <input value={active.pic} onChange={e=>updateDoc({pic:e.target.value})} className="col-span-2 sm:col-span-3 bg-transparent font-medium text-ink focus:outline-none"/>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 items-center gap-2">
                <span className="text-dim">Diperbarui</span>
                <span className="col-span-2 sm:col-span-3 font-mono text-xs text-inksoft">{/T\d{2}:\d{2}/.test(String(active.updatedAt||'')) ? fmtTimestamp(active.updatedAt) : (active.updatedAt || '—')}</span>
              </div>
            </div>

            <div className="space-y-2">
              {blocks.length === 0 && <p className="py-4 text-center text-xs text-dim">Dokumen ini masih kosong. Tambahkan blok di bawah.</p>}
              {blocks.map((b,idx)=>(
                <div key={b.id} className="group relative flex items-start gap-2 rounded-lg p-1 hover:bg-canvas">
                  <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 group-hover:opacity-100 pt-1 shrink-0">
                    <button onClick={()=>moveBlock(idx,-1)} disabled={idx===0} className="p-0.5 text-dim hover:text-ink disabled:opacity-25"><ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
                    <button onClick={()=>moveBlock(idx,1)} disabled={idx===blocks.length-1} className="p-0.5 text-dim hover:text-ink disabled:opacity-25"><ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
                  </div>
                  <div className="flex-1 min-w-0">
                    {b.type==='h1' && <input value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} placeholder="Judul bagian…" className="w-full bg-transparent text-lg font-semibold text-ink focus:outline-none"/>}
                    {b.type==='h2' && <input value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} placeholder="Sub-judul..." className="w-full bg-transparent text-sm font-semibold text-ink focus:outline-none mt-1"/>}
                    {b.type==='paragraph' && <textarea value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} rows={2} placeholder="Tulis paragraf..." className="w-full resize-none bg-transparent text-xs sm:text-sm leading-relaxed text-inksoft focus:outline-none"/>}
                    {b.type==='todo' && <div className="flex items-center gap-2 py-0.5">
                      <input type="checkbox" checked={!!b.checked} onChange={e=>setBlock(idx,{checked:e.target.checked})} className="h-4 w-4 rounded cursor-pointer accent-ink"/>
                      <input value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} placeholder="Item daftar periksa…" className={'w-full bg-transparent text-xs sm:text-sm focus:outline-none '+(b.checked?'line-through text-dim':'text-ink')}/>
                    </div>}
                    {b.type==='bullet' && <div className="flex items-center gap-2 py-0.5">
                      <span className="text-dim">•</span>
                      <input value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} placeholder="Poin catatan..." className="w-full bg-transparent text-xs sm:text-sm text-ink focus:outline-none"/>
                    </div>}
                    {b.type==='callout' && <div className="flex items-start gap-2 rounded-lg border border-line bg-canvas p-3">
                      <Info className="h-4 w-4 text-inksoft mt-0.5 shrink-0" strokeWidth={1.5}/>
                      <textarea value={b.content} onChange={e=>setBlock(idx,{content:e.target.value})} rows={2} placeholder="Sorotan informasi penting..." className="w-full resize-none bg-transparent text-xs sm:text-sm text-ink focus:outline-none"/>
                    </div>}
                    {b.type==='divider' && <hr className="my-2 border-line"/>}
                  </div>
                  <button onClick={()=>removeBlock(idx)} className="opacity-100 sm:opacity-0 group-hover:opacity-100 p-1 text-dim hover:text-lapangan shrink-0"><Trash2 className="h-3.5 w-3.5" strokeWidth={1.5}/></button>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-4 border-t border-dashed border-line">
              <div className="flex flex-wrap gap-1.5">
                {[['h2','+ Sub-judul'],['paragraph','+ Paragraf'],['todo','+ Daftar periksa'],['bullet','+ Poin'],['callout','+ Sorotan'],['divider','+ Garis']].map(([t,l])=>(
                  <button key={t} onClick={()=>addBlock(t)} className="rounded-md border border-line bg-canvas px-3 py-1 text-xs font-medium text-inksoft hover:text-ink">{l}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {tplOpen && <TemplateModal onClose={()=>setTplOpen(false)} onPick={createDoc}/>}
    </div>
  )
}

function TemplateModal({onClose, onPick}) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
    <div onClick={onClose} className="fixed inset-0 bg-zinc-950/30 animate-overlay-in"/>
    <div className="dari-tombol relative z-10 w-full max-w-lg rounded-xl border border-line bg-surface p-5 shadow-float space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-ink">Buat dokumen baru</h3>
          <p className="text-xs text-inksoft">Pilih struktur template universal sesuai kebutuhan.</p>
        </div>
        <button onClick={onClose} className="text-dim hover:text-ink" aria-label="Tutup"><X className="h-4 w-4" strokeWidth={1.5}/></button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {DOC_TEMPLATES.map(tpl=>{
          const Icon = TPL_ICON[tpl.icon] || FileText
          return (
          <button key={tpl.name} onClick={()=>onPick(tpl)} className="flex items-start gap-3 rounded-lg border border-line bg-canvas p-3 text-left hover:border-dim/60">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line bg-surface text-ink">
              <Icon className="h-4 w-4" strokeWidth={1.5}/>
            </div>
            <div>
              <p className="text-xs font-semibold text-ink">{tpl.name}</p>
              <p className="mt-0.5 text-xs text-inksoft leading-snug">{tpl.category}</p>
            </div>
          </button>
        )})}
      </div>
    </div>
  </div>
}
