import { NavLink, Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { currentUser, logout, loadDB, saveDB, logAct } from '@/lib/db.js'
import { fmtDate, roleLabel, isoLocalDate } from '@/lib/format.js'
import { teamPct, PROGRES_JELAS } from '@/lib/progress.js'
import { searchAll } from '@/lib/workspace.js'
import { logout as sbLogout, isSupabaseMode, fingerprintLockNeeded, lockFingerprintVault, disableFingerprintVault } from '@/lib/supabase'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { AngkaMenghitung, BilahProgres, EASE_KELUAR, DURASI, SKALA_TEKAN, PEGAS_TOMBOL } from '@/components/animasi.jsx'
import { useScrollHalus } from '@/components/AnimasiHalus.jsx'
import { initialDark, applyTheme, applyThemeCircular } from '@/lib/theme.js'
import { flushSync } from 'react-dom'
import {
  Home, CalendarDays, ListChecks, FileText, Users, Megaphone, Clock, Package,
  Wallet, MessagesSquare, Puzzle, Plus, Search, PanelLeft, X, Menu, Moon, Sun,
  FolderKanban, Vote, BellPlus, Settings,
} from 'lucide-react'

const baseNav = [
  { to:'/', icon:Home, name:'Beranda' },
  { to:'/tugas', icon:ListChecks, name:'Tugas & tenggat' },
  { to:'/proyek', icon:FolderKanban, name:'Proyek & progres' },
  { to:'/dokumen', icon:FileText, name:'Dokumen' },
  { to:'/voting', icon:Vote, name:'Voting' },
  { to:'/laporan', icon:FileText, name:'Laporan' },
  { to:'/tim', icon:Users, name:'Tim' },
  { to:'/lainnya', icon:CalendarDays, name:'Kalender & lainnya' },
]
const moduleNav = [
  { key:'announcements', to:'/pengumuman', icon:Megaphone, name:'Pengumuman' },
  { key:'attendance', to:'/absen', icon:Clock, name:'Absen' },
  { key:'inventory', to:'/inventori', icon:Package, name:'Inventori' },
  { key:'expenses', to:'/pengeluaran', icon:Wallet, name:'Pengeluaran' },
  { key:'chat', to:'/chat', icon:MessagesSquare, name:'Diskusi' },
]
const bottomPaths = ['/', '/tugas', '/proyek', '/chat']

const DOC_TEMPLATES = [
  { icon:'users', name:'Catatan rapat dan tindak lanjut', category:'Rapat & Koordinasi',
    blocks:[{type:'h1',content:'Agenda dan peserta rapat'},{type:'paragraph',content:'Tuliskan konteks singkat dan tujuan utama pertemuan.'},{type:'h2',content:'Poin keputusan dan tindak lanjut'},{type:'todo',checked:false,content:'Tindak lanjut 1 — PIC dan tenggat'},{type:'todo',checked:false,content:'Tindak lanjut 2 — PIC dan tenggat'}] },
  { icon:'book-open', name:'SOP dan panduan kerja', category:'Operasional',
    blocks:[{type:'h1',content:'Tujuan dan ruang lingkup'},{type:'callout',content:'Pastikan setiap tahapan dilakukan berurutan.'},{type:'h2',content:'Langkah pelaksanaan'},{type:'todo',checked:false,content:'Tahap persiapan'},{type:'todo',checked:false,content:'Tahap eksekusi dan dokumentasi'}] },
  { icon:'target', name:'Ringkasan proyek', category:'Proyek',
    blocks:[{type:'h1',content:'Latar belakang dan sasaran'},{type:'paragraph',content:'Masalah yang diselesaikan dan hasil akhir yang diharapkan.'},{type:'h2',content:'Milestones'},{type:'bullet',content:'Minggu 1: Perencanaan'},{type:'bullet',content:'Minggu 2: Implementasi'}] },
  { icon:'check-square', name:'Daftar periksa harian', category:'Pribadi',
    blocks:[{type:'h1',content:'Prioritas utama hari ini'},{type:'todo',checked:false,content:'Selesaikan pekerjaan paling krusial'},{type:'todo',checked:false,content:'Tinjau pesan masuk dan tindak lanjuti'}] },
  { icon:'book-open', name:'Catatan harian tim', category:'Harian',
    blocks:[{type:'h1',content:'Hari ini'},{type:'paragraph',content:'Yang dikerjakan hari ini, tautkan halaman terkait dengan [[Judul Halaman]].'},{type:'h2',content:'Besok'},{type:'todo',checked:false,content:'Rencana besok'}] },
  { icon:'layers', name:'Wiki tim', category:'Pengetahuan',
    blocks:[{type:'h1',content:'Tentang topik ini'},{type:'paragraph',content:'Penjelasan utama. Hubungkan ke [[SOP dan panduan kerja]] atau halaman lain yang relevan.'},{type:'h2',content:'Tautan terkait'},{type:'bullet',content:'[[Ringkasan proyek]]'}] },
  { icon:'target', name:'Catatan keputusan', category:'Keputusan',
    blocks:[{type:'h1',content:'Keputusan'},{type:'paragraph',content:'Apa yang diputuskan dan alasannya.'},{type:'h2',content:'Dampak dan tindak lanjut'},{type:'todo',checked:false,content:'Tindak lanjut keputusan — PIC dan tenggat'}] },
]

export { DOC_TEMPLATES }

export default function Shell() {
  const user = currentUser()
  const nav2 = useNavigate()
  const loc = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('zk_sidebar_collapsed') === '1')
  const [drawer, setDrawer] = useState(false)
  const [dark, setDark] = useState(initialDark)
  const [searchOpen, setSearchOpen] = useState(false)
  const [asalCari, setAsalCari] = useState(null)
  const [searchQ, setSearchQ] = useState('')
  const [quick, setQuick] = useState('')
  const [quickWhen, setQuickWhen] = useState('') // tanggal+jam pengingat (datetime-local)
  const [quickOpen, setQuickOpen] = useState(false)
  const searchRef = useRef(null)
  const mainRef = useRef(null)
  useScrollHalus(mainRef, loc.pathname)
  const [, force] = useState(0)
  const [toast, setToast] = useState('')

  useEffect(() => { applyTheme(dark) }, [dark])
  // Lingkaran menyebar dari tombol tema; state diperbarui di dalam transisi
  // (flushSync) supaya snapshot baru sudah memakai ikon tema tujuan.
  const gantiTema = e => {
    const next = !dark
    applyThemeCircular(next, e, () => flushSync(() => setDark(next)))
  }
  // Panel pencarian tumbuh dari tombol yang membukanya.
  const bukaCari = e => {
    const r = e?.currentTarget?.getBoundingClientRect?.()
    setAsalCari(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null)
    setSearchOpen(true)
  }
  useEffect(() => { setDrawer(false); window.scrollTo(0,0) }, [loc.pathname])
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAsalCari({ x: window.innerWidth / 2, y: 72 }); setSearchOpen(v=>!v) }
      if (e.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { if (searchOpen) setTimeout(()=>searchRef.current?.focus(), 50) }, [searchOpen])
  useEffect(() => {
    let t
    const onToast = e => { setToast(e.detail); clearTimeout(t); t = setTimeout(()=>setToast(''), 4500) }
    const onDark = () => setDark(document.documentElement.classList.contains('dark'))
    const onFeat = () => force(v=>v+1)
    window.addEventListener('zk-toast', onToast)
    window.addEventListener('zk-dark-changed', onDark)
    window.addEventListener('zk-features-changed', onFeat)
    return () => { clearTimeout(t); window.removeEventListener('zk-toast', onToast); window.removeEventListener('zk-dark-changed', onDark); window.removeEventListener('zk-features-changed', onFeat) }
  }, [])

  const sync = () => force(v=>v+1)
  const db = loadDB()
  const feats = db.features
  const nav = [...baseNav, ...moduleNav.filter(m=>feats[m.key]), { to:'/fitur', icon:Puzzle, name:'Fitur' }, { to:'/pengaturan', icon:Settings, name:'Pengaturan' }]
  const pending = user ? db.users.filter(u=>u.status==='pending' && u.teamId===user.teamId).length : 0
  const team = user ? db.teams.find(t=>t.id===user.teamId) : null
  const teamTasks = user ? db.tasks.filter(t=>t.teamId===user.teamId) : []
  const openCount = teamTasks.filter(t=>t.status!=='Done').length
  const unread = user ? db.messages.filter(m=>m.teamId===user.teamId && m.userId!==user.id && !m.readBy?.includes(user.id)).length : 0
  const activePolls = user ? db.polls.filter(p=>p.teamId===user.teamId && !p.closed).length : 0

  const badges = {
    '/tugas': openCount, '/chat': unread, '/voting': activePolls,
    '/tim': pending, '/proyek': teamTasks.length ? teamPct(teamTasks) + '%' : '',
  }

  const persist = next => { saveDB(next); sync() }

  const quickAdd = e => {
    e.preventDefault()
    const title = quick.trim(); if (!title) return
    // Tanpa pilihan waktu = hari ini (perilaku lama). Dengan pilihan,
    // tanggal jadi tenggat dan jamnya disimpan sebagai jam pengingat.
    const deadline = quickWhen ? quickWhen.slice(0, 10) : isoLocalDate()
    const remindTime = quickWhen ? quickWhen.slice(11, 16) : ''
    const next = { ...db, tasks:[{ id:'t'+Date.now(), teamId:user.teamId, createdBy:user.id, title, assignee:user.id, status:'To Do', priority:'Sedang', project:'Operasional', pinned: deadline <= isoLocalDate(), deadline, remindTime, note:'Dicatat cepat dari quick capture.', subtasks:[] }, ...db.tasks] }
    logAct(next, user, 'menambahkan tugas cepat "' + title + '"', 'bell-plus')
    persist(next); setQuick(''); setQuickWhen(''); setQuickOpen(false)
  }

  const results = useMemo(() => {
    const q = searchQ.toLowerCase().trim()
    if (!q) return { pages: [], items: [] }
    return {
      pages: nav.filter(n=>n.name.toLowerCase().includes(q)).slice(0,5),
      // Cari semua: tugas, isi halaman, proyek, voting, diskusi,
      // pengumuman, laporan, snippet, anggota — selalu satu tim.
      items: user ? searchAll(db, user.teamId, q) : [],
    }
    // eslint-disable-next-line
  }, [searchQ, searchOpen])

  // Jangan pernah blank: bila user tidak ketemu (mis. sesi tidak konsisten),
  // arahkan ke login — Guard sudah menjaga, ini lapis kedua. Sesudah semua
  // hook (useMemo hasil pencarian di atas) agar urutan hook tidak berubah.
  if (!user) return <Navigate to="/login" replace/>

  const sidebarBtn = (item, isActive, onClick, extra) => (
    <button key={item.to} onClick={onClick}
      className={'flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[13px] transition-colors duration-200 ' +
        (isActive ? 'bg-subtle text-ink font-semibold' : 'text-inksoft hover:bg-subtle/70 hover:text-ink') +
        (collapsed ? ' justify-center px-0 lg:px-0' : '')}>
      <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5}/>
      {!collapsed && <span className="truncate flex-1 text-left">{item.name}</span>}
      {!collapsed && extra}
    </button>
  )

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex h-[100dvh] w-full overflow-hidden bg-canvas">
      {drawer && <div onClick={()=>setDrawer(false)} className="fixed inset-0 z-40 bg-zinc-950/30 animate-overlay-in lg:hidden" />}
      {/* Sidebar */}
      <aside className={'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-surface transition-transform duration-300 ease-out lg:static ' +
        (drawer ? 'translate-x-0' : '-translate-x-full lg:translate-x-0') + (collapsed ? ' lg:w-16' : '')}>
        <div className={'flex items-center border-b border-line ' + (collapsed ? 'flex-col justify-center gap-1 px-0 py-2' : 'h-14 justify-between px-4')}>
          <div className={'flex items-center gap-2 overflow-hidden' + (collapsed ? ' justify-center' : '')}>
            <img src="/icon-192.png" alt="Kerja Sama" className="h-7 w-7 shrink-0 rounded-lg bg-white object-cover ring-1 ring-line" />
            {!collapsed && <div className="truncate">
              <div className="font-semibold text-sm">Kerja Sama</div>
              <p className="truncate text-xs text-dim">{team?.name||'Tim'}</p>
            </div>}
          </div>
          <button onClick={()=>{setCollapsed(v=>!v); localStorage.setItem('zk_sidebar_collapsed', !collapsed?'1':'0')}} title="Perkecil/Perluas"
            className="hidden lg:grid h-7 w-7 place-items-center rounded-md text-inksoft hover:bg-subtle">
            <PanelLeft className="h-4 w-4" strokeWidth={1.5}/></button>
          <button onClick={()=>setDrawer(false)} className="grid lg:hidden h-8 w-8 place-items-center rounded-lg text-inksoft hover:bg-subtle">
            <X className="h-4 w-4" strokeWidth={1.5}/></button>
        </div>

        <div className="p-3 space-y-2">
          <button onClick={bukaCari}
            className={'flex w-full items-center rounded-lg border border-line bg-canvas py-1.5 text-xs text-inksoft hover:bg-subtle transition-colors duration-200 ' + (collapsed?'justify-center px-0':'justify-between px-3')}>
            <span className="flex items-center gap-2"><Search className="h-3.5 w-3.5 text-dim" strokeWidth={1.5}/>{!collapsed && 'Cari semua…'}</span>
            {!collapsed && <kbd className="rounded border border-line bg-surface px-1.5 font-mono text-xs text-dim">Ctrl K</kbd>}
          </button>
          <button onClick={()=>nav2('/dokumen?new=1')}
            className={'flex w-full items-center rounded-lg bg-ink py-2 text-xs font-medium text-surface hover:opacity-90 transition-colors duration-200 ' + (collapsed?'justify-center px-0':'justify-center gap-1.5')}>
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5}/>{!collapsed && 'Catatan / Halaman'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-3">
          <div>
            {!collapsed && <div className="px-3 pb-2 pt-4 text-xs font-medium text-dim">Navigasi</div>}
            <nav className="space-y-1">
              {nav.filter(it=>it.to!=='/pengaturan').map(it => sidebarBtn(it, loc.pathname===it.to, ()=>nav2(it.to),
                badges[it.to] ? <span className="font-mono text-xs text-dim">{badges[it.to]}</span> : null
              ))}
            </nav>
          </div>
        </div>

        <div className="border-t border-line p-3 space-y-2">
          {sidebarBtn({ to:'/pengaturan', icon:Settings, name:'Pengaturan' }, loc.pathname==='/pengaturan', ()=>nav2('/pengaturan'), null)}
          {!collapsed && <div className="rounded-lg border border-line bg-canvas px-3 py-2">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-inksoft">Progres pekerjaan</span>
              <AngkaMenghitung value={teamPct(teamTasks)} suffix="%" className="font-mono font-semibold text-ink" />
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-hairline">
              <BilahProgres value={teamPct(teamTasks)} />
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-dim">{PROGRES_JELAS}</p>
          </div>}
          <div className="flex items-center justify-between gap-1">
            {!collapsed && <span className="flex items-center gap-2 text-xs text-inksoft"><span className="h-1.5 w-1.5 rounded-full bg-green-700"/>{isSupabaseMode() ? 'Sebagian tersimpan di Supabase' : 'Tersimpan di perangkat ini'}</span>}
            <div className={'flex items-center gap-1 ' + (collapsed?'w-full justify-center':'')}>
              <button onClick={async ()=>{
                if (isSupabaseMode()) {
                  // Sesudah halaman dimuat ulang kunci brankas sidik jari
                  // tidak di memori: minta sidik jari sekali untuk mengunci
                  // sesi terbaru sebelum keluar. Dibatalkan = login sidik
                  // jari dimatikan (brankas dihapus), keluar tetap jalan.
                  if (fingerprintLockNeeded()) {
                    const locked = await lockFingerprintVault().catch(() => false)
                    if (!locked) disableFingerprintVault()
                  }
                  try { await sbLogout() } catch {}
                }
                logout(); nav2('/login')
              }} title="Keluar" className="rounded-lg p-1.5 text-inksoft hover:bg-subtle hover:text-ink">
                <svg className="h-4 w-4" strokeWidth={1.5} viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              </button>
              <button onClick={gantiTema} title="Tema" aria-label="Ganti tema terang/gelap" className="grid place-items-center rounded-lg p-1.5 text-inksoft hover:bg-subtle hover:text-ink">
                {dark ? <Sun className="h-4 w-4" strokeWidth={1.5}/> : <Moon className="h-4 w-4" strokeWidth={1.5}/>}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-1 flex-col min-w-0 bg-canvas">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/85 backdrop-blur px-4">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={()=>setDrawer(true)} className="grid lg:hidden h-8 w-8 place-items-center rounded-lg border border-line text-inksoft">
              <Menu className="h-4 w-4" strokeWidth={1.5}/></button>
            <span className="min-w-0 truncate text-[13px] text-inksoft lg:hidden">{team?.name || 'Kerja Sama'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={bukaCari} className="grid sm:hidden h-8 w-8 place-items-center rounded-lg text-inksoft hover:bg-subtle">
              <Search className="h-4 w-4" strokeWidth={1.5}/></button>
            <span className="hidden md:block text-[13px] text-inksoft"><span className="font-medium text-ink">{user.name}</span>{' · ' + roleLabel(user.role)}</span>
            <NavLink to="/chat" className="tombol-pegas hidden md:flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-inksoft hover:text-ink">
              <MessagesSquare className="h-3.5 w-3.5" strokeWidth={1.5}/>Diskusi
            </NavLink>
            <button onClick={quickAddPrefill} className="btn-dark"><Plus className="h-3.5 w-3.5" strokeWidth={1.5}/><span className="hidden sm:inline">Tugas / Pengingat</span></button>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 overflow-y-auto pb-44 lg:pb-28"><motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DURASI.masuk, ease: EASE_KELUAR }}><Outlet/></motion.div></main>

        {/* Quick capture: icon kecil yang melebar jadi text field */}
        <div className="fixed bottom-[4.75rem] lg:bottom-6 left-0 right-0 z-20 px-3 sm:px-6 pointer-events-none">
          <AnimatePresence mode="wait" initial={false}>
            {quickOpen ? (
              <motion.form
                key="quick-field"
                initial={{ opacity: 0, scale: SKALA_TEKAN, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: SKALA_TEKAN, y: 10 }}
                transition={{ duration: DURASI.masuk, ease: EASE_KELUAR }}
                onSubmit={quickAdd}
                style={{ transformOrigin: 'right bottom' }}
                className="mx-auto max-w-2xl pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 pl-3 shadow-float"
              >
                <BellPlus className="h-4 w-4 text-inksoft shrink-0" strokeWidth={1.5}/>
                <input autoFocus value={quick} onChange={e=>setQuick(e.target.value)} placeholder="Catat tugas atau pengingat…" className="min-w-0 flex-1 basis-40 bg-transparent text-sm text-ink placeholder-dim focus:outline-none"/>
                <label className="order-3 flex w-full items-center gap-2 text-xs text-inksoft sm:order-none sm:w-auto">
                  <span className="shrink-0 font-medium">Waktu pengingat</span>
                  <input type="datetime-local" value={quickWhen} onChange={e=>setQuickWhen(e.target.value)} aria-label="Tanggal dan jam pengingat"
                    className="min-w-0 flex-1 rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-xs text-ink focus:outline-none sm:flex-none"/>
                </label>
                <button type="submit" className="btn-dark order-4 ml-auto shrink-0 sm:order-none sm:ml-0">Simpan</button>
                <button type="button" onClick={() => { setQuick(''); setQuickWhen(''); setQuickOpen(false) }} title="Tutup tanpa menyimpan"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-dim hover:bg-subtle hover:text-ink transition-colors duration-200">
                  <X className="h-4 w-4" strokeWidth={1.5}/>
                </button>
              </motion.form>
            ) : (
              <motion.button
                key="quick-fab"
                data-pegas-motion=""
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                whileTap={{ scale: SKALA_TEKAN }}
                transition={PEGAS_TOMBOL}
                onClick={() => setQuickOpen(true)}
                title="Catat tugas / pengingat"
                className="pointer-events-auto ml-auto mr-1 flex h-12 w-12 items-center justify-center rounded-full bg-lapangan text-white dark:text-stone-950 shadow-float hover:opacity-90 transition-colors duration-200"
              >
                <BellPlus className="h-5 w-5" strokeWidth={1.5}/>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile bottom nav */}
        <nav className="fixed bottom-0 inset-x-0 z-30 flex lg:hidden h-14 items-center justify-around border-t border-line bg-surface">
          {nav.filter(n=>bottomPaths.includes(n.to)).map(it=>(
            <NavLink key={it.to} to={it.to} end={it.to==='/'} className={({isActive})=>'tombol-pegas relative flex flex-col items-center gap-0.5 px-3 py-1 text-xs '+(isActive?'text-ink font-semibold':'text-dim')}>
              {({isActive}) => <>
                {isActive && <motion.span layoutId="penanda-nav-bawah" transition={PEGAS_TOMBOL} className="absolute -top-[9px] h-[3px] w-8 rounded-full bg-lapangan" />}
                <it.icon className="h-4 w-4" strokeWidth={1.5}/>{it.name.split(' ')[0]}
              </>}
            </NavLink>
          ))}
        </nav>
      </div>

      <AnimatePresence>
        {toast && <motion.div key="toast" role="status"
          initial={{ opacity: 0, y: 12, scale: SKALA_TEKAN, x: '-50%' }}
          animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }}
          exit={{ opacity: 0, y: 8, scale: SKALA_TEKAN, x: '-50%' }}
          transition={PEGAS_TOMBOL}
          className="fixed bottom-36 lg:bottom-24 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-ink px-4 py-3 text-[13px] leading-snug text-surface shadow-float">{toast}</motion.div>}
      </AnimatePresence>

      {/* Search modal: panel tumbuh dari tombol pencari (asalCari),
          hasil muncul bergantian stagger 50ms. */}
      <AnimatePresence>
      {searchOpen && <div key="cari" className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4">
        <motion.div onClick={()=>setSearchOpen(false)}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: DURASI.keluar, ease: EASE_KELUAR }}
          className="fixed inset-0 bg-zinc-950/30"/>
        <motion.div
          initial={{ opacity: 0, scale: SKALA_TEKAN, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: SKALA_TEKAN, y: -6 }}
          transition={{ duration: DURASI.masuk, ease: EASE_KELUAR }}
          style={{ transformOrigin: asalCari
            ? `${asalCari.x - (window.innerWidth - Math.min(512, window.innerWidth - 32)) / 2}px ${asalCari.y - (window.innerWidth >= 640 ? 96 : 64)}px`
            : 'center top' }}
          className="relative z-10 w-full max-w-lg rounded-xl border border-line bg-surface shadow-float overflow-hidden">
          <div className="flex items-center border-b border-line px-4 py-3">
            <Search className="h-4 w-4 text-dim mr-3" strokeWidth={1.5}/>
            <input ref={searchRef} value={searchQ} onChange={e=>setSearchQ(e.target.value)} placeholder="Cari semua: tugas, halaman, proyek, diskusi…" className="w-full bg-transparent text-sm focus:outline-none"/>
            <button onClick={()=>setSearchOpen(false)} className="font-mono text-xs text-dim hover:text-ink">ESC</button>
          </div>
          <div className="max-h-72 overflow-y-auto p-2 space-y-1">
            {results.pages.length>0 && <><div className="px-3 py-1 text-xs font-medium text-dim">Halaman</div>
              {results.pages.map((p,i)=><motion.button key={p.to} data-pegas-motion="" whileTap={{ scale: SKALA_TEKAN, transition: PEGAS_TOMBOL }}
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: DURASI.masuk, ease: EASE_KELUAR, delay: Math.min(i, 6) * 0.05 }}
                onClick={()=>{nav2(p.to); setSearchOpen(false)}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-subtle">
                <p.icon className="h-4 w-4 text-inksoft" strokeWidth={1.5}/><span className="font-medium">{p.name}</span></motion.button>)}</>}
            {results.items.length>0 && [...new Set(results.items.map(r=>r.kind))].map(kind=>(
              <div key={kind}>
                <div className="px-3 pt-2 pb-1 text-xs font-medium text-dim">{kind}</div>
                {results.items.filter(r=>r.kind===kind).map((r,i)=><motion.button key={kind+i+r.to+r.label} data-pegas-motion="" whileTap={{ scale: SKALA_TEKAN, transition: PEGAS_TOMBOL }}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: DURASI.masuk, ease: EASE_KELUAR, delay: Math.min(i, 6) * 0.05 }}
                  onClick={()=>{nav2(r.to); setSearchOpen(false)}} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs hover:bg-subtle">
                  <span className="font-medium truncate">{r.label}</span>
                  {r.sub && <span className="shrink-0 max-w-[45%] truncate text-dim">{r.sub}</span>}</motion.button>)}
              </div>
            ))}
            {searchQ && !results.pages.length && !results.items.length &&
              <p className="p-6 text-center text-xs text-dim">Tidak ada hasil untuk "{searchQ}"</p>}
          </div>
        </motion.div>
      </div>}
      </AnimatePresence>
    </div>
    </MotionConfig>
  )

  function quickAddPrefill() { nav2('/tugas?new=1') }
}
