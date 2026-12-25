import { useState, useEffect } from 'react'
import { Navigate } from 'react-router-dom'
import { useSearchParams } from 'react-router-dom'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { DOC_TEMPLATES } from '@/components/Shell.jsx'
import { fmtTimestamp } from '@/lib/format.js'
import { outgoingLinks, buildGraph, backlinks } from '@/lib/workspace.js'
import { FileText, BookOpen, Target, Briefcase, ClipboardList, Lightbulb, Layers, Folder, CheckSquare, CalendarDays, Compass, ShieldCheck, Bookmark, Award, Cpu, Users, Trash2, ChevronUp, ChevronDown, Info, Plus, Shapes, Check, X, Network, Table2, Link2, Search } from 'lucide-react'

const ICONS = ['file-text','book-open','target','briefcase','clipboard-list','lightbulb','layers','folder','check-square','calendar','compass','shield-check','bookmark','award','cpu']
const ICON_MAP = { 'file-text':FileText, 'book-open':BookOpen, 'target':Target, 'briefcase':Briefcase, 'clipboard-list':ClipboardList,
  'lightbulb':Lightbulb, 'layers':Layers, 'folder':Folder, 'check-square':CheckSquare, 'calendar':CalendarDays,
  'compass':Compass, 'shield-check':ShieldCheck, 'bookmark':Bookmark, 'award':Award, 'cpu':Cpu }
const TPL_ICON = { users:Users, 'book-open':BookOpen, target:Target, 'check-square':CheckSquare }

// Contoh tautan halaman sebagai chip rapi, bukan kurung mentah yang
// terlihat seperti teks rusak. Sintaks aslinya tetap [[Judul]] di editor.
function ContohTautan({judul='Judul Halaman'}) {
  return <span className="mx-0.5 inline-flex translate-y-0.5 items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-medium leading-none text-ink shadow-hairline">
    <Link2 className="h-3 w-3 text-inksoft" strokeWidth={1.5}/>{judul}</span>
}

export default function Documents() {
  const [sp, setSp] = useSearchParams()
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const docs = user ? (db.docs||[]).filter(d=>d.teamId===user.teamId) : []
  const [activeId, setActiveId] = useState(sp.get('id') || (sp.get('new') ? '' : docs[0]?.id || ''))
  const [tplOpen, setTplOpen] = useState(!!sp.get('new'))
  const [iconOpen, setIconOpen] = useState(false)
  const [mode, setMode] = useState(sp.get('view') || 'halaman') // halaman | graf | tabel
  const [cari, setCari] = useState('')
  const [urut, setUrut] = useState('baru')
  useEffect(() => { // sinkron query-param saat navigasi di halaman yang sama (cari-semua/sidebar)
    if (sp.get('id')) { setActiveId(sp.get('id')); setMode('halaman') }
    if (sp.get('new')) setTplOpen(true)
    if (['halaman','graf','tabel'].includes(sp.get('view'))) setMode(sp.get('view'))
  }, [sp])
  if (!user) return <Navigate to="/login" replace />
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
    persist(next); setTplOpen(false); setActiveId(d.id); setMode('halaman'); setSp({})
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

  // Tautan [[Judul]]: buka halaman tujuan, atau buat halamannya bila
  // belum ada (ala Obsidian) — judul persis seperti yang ditulis.
  const openLink = title => {
    const tujuan = docs.find(d => d.title.trim().toLowerCase() === title.trim().toLowerCase())
    if (tujuan) { setActiveId(tujuan.id); setMode('halaman'); return }
    const d = { id:'d'+Date.now(), teamId:user.teamId, icon:'file-text', title:title.trim(), category:'Umum',
      pic:user.name, updatedAt:new Date().toISOString(),
      blocks:[{ id:'b'+Date.now(), type:'paragraph', content:'' }] }
    const next = {...db, docs:[...(db.docs||[]), d]}
    log(next, 'membuat halaman "'+d.title+'" dari tautan')
    persist(next); setActiveId(d.id); setMode('halaman')
  }
  const modeBar = (
    <div className="flex w-full items-center gap-1 rounded-lg border border-line bg-subtle p-0.5 sm:w-auto sm:self-start">
      {[['halaman','Halaman'],['graf','Graf'],['tabel','Tabel']].map(([k,l])=>(
        <button key={k} onClick={()=>setMode(k)} className={'flex flex-1 items-center justify-center gap-1 rounded-md px-3 py-2 text-xs font-medium transition-colors duration-200 sm:flex-none sm:py-1.5 '+(mode===k?'bg-surface text-ink shadow-hairline':'text-inksoft hover:text-ink')}>
          {k==='graf' && <Network className="h-3.5 w-3.5" strokeWidth={1.5}/>}{k==='tabel' && <Table2 className="h-3.5 w-3.5" strokeWidth={1.5}/>}{l}</button>
      ))}
    </div>
  )
  if (mode==='graf') return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div><h1 className="text-xl font-semibold text-ink">Graf halaman</h1>
        <p className="text-xs leading-relaxed text-inksoft">Halaman yang saling ditautkan tampil terhubung di sini, contohnya<ContohTautan/>{'. Ketuk'} titik untuk membuka halamannya. Titik putus-putus berarti halamannya belum ada; ketuk untuk membuatnya.</p></div>
        {modeBar}
      </div>
      <GraphView docs={docs} onOpen={openLink} onOpenId={id=>{setActiveId(id);setMode('halaman')}}/>
      {tplOpen && <TemplateModal onClose={()=>setTplOpen(false)} onPick={createDoc}/>}
    </div>
  )
  if (mode==='tabel') {
    const q = cari.trim().toLowerCase()
    const rows = docs.filter(d=>!q || (d.title+' '+d.category+' '+d.pic).toLowerCase().includes(q))
      .slice().sort((a,b)=> urut==='judul' ? a.title.localeCompare(b.title) : String(b.updatedAt).localeCompare(String(a.updatedAt)))
    return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div><h1 className="text-xl font-semibold text-ink">Database halaman</h1>
        <p className="text-xs text-inksoft">Lihat semua halaman dalam tabel, lengkap dengan kategori, PIC, dan tautannya.</p></div>
        {modeBar}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-1 min-w-52 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
          <Search className="h-3.5 w-3.5 text-dim" strokeWidth={1.5}/>
          <input value={cari} onChange={e=>setCari(e.target.value)} placeholder="Saring halaman…" className="w-full bg-transparent text-xs focus:outline-none"/></label>
        <select value={urut} onChange={e=>setUrut(e.target.value)} className="field sm:!w-auto">
          <option value="baru">Terbaru diubah</option><option value="judul">Judul A–Z</option></select>
        <button onClick={()=>setTplOpen(true)} className="btn-dark w-full sm:w-auto"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Halaman baru</button>
      </div>
      <div className="rounded-xl border border-line bg-surface shadow-hairline overflow-hidden"><div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead><tr className="border-b border-line bg-canvas font-semibold text-dim">
            <th className="py-3 px-4">Judul</th><th className="py-3 px-3">Kategori</th><th className="py-3 px-3">PIC</th>
            <th className="py-3 px-3">Tautan keluar</th><th className="py-3 px-3">Disebut di</th><th className="py-3 px-4 text-right">Diperbarui</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map(d=>(<tr key={d.id} onClick={()=>{setActiveId(d.id); setMode('halaman')}} className="hover:bg-canvas cursor-pointer">
              <td className="py-3 px-4 font-medium text-ink">{d.title}</td>
              <td className="py-3 px-3 text-inksoft">{d.category}</td><td className="py-3 px-3 text-inksoft">{d.pic}</td>
              <td className="py-3 px-3 font-mono">{outgoingLinks(d).length}</td>
              <td className="py-3 px-3 font-mono">{backlinks(docs,d).length}</td>
              <td className="py-3 px-4 text-right font-mono text-inksoft">{/T\d{2}:\d{2}/.test(String(d.updatedAt||'')) ? fmtTimestamp(d.updatedAt) : (d.updatedAt||'—')}</td></tr>))}
          </tbody></table></div>
        {rows.length===0 && <p className="p-8 text-center text-xs text-dim">Tidak ada halaman yang cocok.</p>}
      </div>
      {tplOpen && <TemplateModal onClose={()=>setTplOpen(false)} onPick={createDoc}/>}
    </div>
    )
  }

  // Tanpa dokumen aktif (termasuk ?new=1 dan dokumen rusak): tampilkan daftar +
  // modal template, JANGAN render editor — editor membaca active.title/blocks.
  if (!active) return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold text-ink">Dokumen dan catatan</h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">{modeBar}
        <button onClick={()=>setTplOpen(true)} className="btn-dark w-full sm:w-auto"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>Dokumen baru</button></div>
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
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-3"><button onClick={()=>{setActiveId(''); setSp({})}} className="text-[13px] font-medium text-inksoft hover:text-ink">← Semua dokumen</button>{modeBar}</div>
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

            <div className="mt-6 rounded-lg border border-line bg-canvas p-3 text-xs space-y-3">
              <p className="flex items-center gap-1.5 font-semibold text-ink"><Link2 className="h-3.5 w-3.5" strokeWidth={1.5}/>Tautan halaman</p>
              <p className="leading-relaxed text-inksoft">Untuk menaut ke halaman lain, tulis judulnya di antara dua kurung siku di blok mana pun. Nanti tautannya tampil rapi seperti ini:<ContohTautan/>{'. Kalau'} halamannya belum ada, halaman itu dibuat saat tautannya diketuk.</p>
              <div>
                <p className="mb-1.5 font-medium text-dim">Menaut ke</p>
                {outgoingLinks(active).length===0 ? <p className="text-dim">Belum ada tautan keluar.</p> :
                <div className="flex flex-wrap gap-1.5">{outgoingLinks(active).map(l=>{
                  const ada = docs.some(d=>d.title.trim().toLowerCase()===l.title.trim().toLowerCase())
                  return <button key={l.title} onClick={()=>openLink(l.title)} title={ada?'Buka halaman':'Buat halaman ini'}
                    className={'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-colors duration-200 '+(ada?'border-line bg-surface text-ink hover:border-dim/60':'border-dashed border-line bg-transparent text-inksoft hover:text-ink')}><Link2 className="h-3 w-3" strokeWidth={1.5}/>{l.alias}{ada?'':' +'}</button>})}</div>}
              </div>
              <div>
                <p className="mb-1.5 font-medium text-dim">Disebut di halaman lain</p>
                {backlinks(docs,active).length===0 ? <p className="text-dim">Belum disebut di halaman mana pun.</p> :
                <div className="flex flex-wrap gap-1.5">{backlinks(docs,active).map(d=>(
                  <button key={d.id} onClick={()=>setActiveId(d.id)} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 font-medium text-ink hover:border-dim/60 transition-colors duration-200"><Link2 className="h-3 w-3" strokeWidth={1.5}/>{d.title}</button>))}</div>}
              </div>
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

function GraphView({docs, onOpen, onOpenId}) {
  const { nodes, edges } = buildGraph(docs)
  if (!nodes.length) return <div className="flex min-h-44 w-full flex-col items-center justify-center rounded-xl border border-dashed border-line px-6 py-10 text-center">
    <Network className="mb-3 h-6 w-6 text-dim" strokeWidth={1.5}/>
    <p className="mx-auto max-w-md text-balance text-xs leading-relaxed text-dim">Belum ada halaman. Buat halaman dulu, lalu tautkan ke halaman lain dari isinya. Tautannya tampil rapi seperti ini:<ContohTautan/>{', dan'} hubungannya muncul di graf ini.</p>
  </div>
  const W = 720, H = 440, cx = W/2, cy = H/2
  const R = Math.min(cx, cy) - 70
  const pos = new Map(nodes.map((n,i)=>{
    if (nodes.length===1) return [n.id, {x:cx, y:cy}]
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI/2
    return [n.id, { x: cx + Math.cos(a)*R, y: cy + Math.sin(a)*R }]
  }))
  const degree = id => edges.filter(e=>e.from===id||e.to===id).length
  return <div className="rounded-xl border border-line bg-surface shadow-hairline overflow-x-auto">
    <svg viewBox={'0 0 '+W+' '+H} className="min-w-[560px] w-full" role="img" aria-label="Graf hubungan halaman">
      {edges.map((e,i)=>{ const a=pos.get(e.from), b=pos.get(e.to); if(!a||!b) return null
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-line" strokeWidth="1.5"/> })}
      {nodes.map(n=>{ const p=pos.get(n.id); const r=7+Math.min(8, degree(n.id)*2)
        return <g key={n.id} onClick={()=>n.missing?onOpen(n.title):onOpenId(n.id)} className="cursor-pointer">
          <circle cx={p.x} cy={p.y} r={r} strokeWidth="1.5" strokeDasharray={n.missing?'4 3':undefined}
            className={n.missing ? 'fill-canvas stroke-dim' : 'fill-ink stroke-ink'}/>
          <text x={p.x} y={p.y+r+16} textAnchor="middle" fontSize="12"
            className={n.missing ? 'fill-dim' : 'fill-ink'}>{n.title.length>26 ? n.title.slice(0,25)+'…' : n.title}</text>
        </g> })}
    </svg>
    <p className="border-t border-line px-4 py-2.5 font-mono text-xs text-dim">{nodes.filter(n=>!n.missing).length} halaman · {edges.length} tautan · {nodes.filter(n=>n.missing).length} belum dibuat</p>
  </div>
}
