import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { supabase, getCurrentUser, seedDemoData, repairDemoAssignees, isSupabaseMode } from '@/lib/supabase'
import { loadDB, saveDB } from '@/lib/db.js'
import { Card } from '@/components/ui/card.jsx'
import { TrendingUp, ArrowRight, CalendarDays, BellRing, Vote, FolderKanban, FileText, FilePlus, Pin, Users, MessageSquare, PlusCircle, Clock } from 'lucide-react'

export function StatusPill({ s }) {
  const map = { 'To Do': 'bg-subtle text-inksoft', 'On Progress': 'bg-zinc-50 text-zinc-700', 'Review': 'bg-amber-50 text-amber-700', 'Done': 'bg-emerald-50 text-emerald-700' }
  const dot = { 'To Do': 'bg-zinc-400', 'On Progress': 'bg-zinc-600', 'Review': 'bg-amber-500', 'Done': 'bg-emerald-600' }
  return <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ' + (map[s] || map['To Do'])}>
    <span className={'h-1.5 w-1.5 rounded-full ' + (dot[s] || 'bg-zinc-400')} />{s === 'To Do' ? 'Belum Mulai' : s === 'On Progress' ? 'Dikerjakan' : s}
  </span>
}
export function PriorityDot({ p }) {
  const c = { 'Tinggi': 'bg-rose-600', 'Sedang': 'bg-amber-500', 'Rendah': 'bg-zinc-400' }
  return <span className={'h-1.5 w-1.5 rounded-full ' + (c[p] || 'bg-zinc-400')} title={'Prioritas ' + (p || 'Sedang')} />
}
export function taskPct(t) {
  if (!t) return 0
  if (t.status === 'Done') return 100
  if (t.subtasks?.length) return Math.round(t.subtasks.filter(s => s.done).length / t.subtasks.length * 100)
  if (t.status === 'Review') return 75
  if (t.status === 'On Progress') return 40
  return 0
}
const pct = t => taskPct(t)

export default function Dashboard() {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [tasks, setTasks] = useState([])
  const [projects, setProjects] = useState([])
  const [docs, setDocs] = useState([])
  const [polls, setPolls] = useState([])
  const [users, setUsers] = useState([])
  const [teams, setTeams] = useState([])
  const [loading, setLoading] = useState(true)
  const [seeding, setSeeding] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const supabaseMode = isSupabaseMode()

  useEffect(() => {
    async function loadSupabase(u) {
      const { data: t } = await supabase.from('tasks').select('*').eq('team_id', u.team_id)
      const { data: pjs } = await supabase.from('projects').select('*').eq('team_id', u.team_id)
      const { data: dcs } = await supabase.from('docs').select('*').eq('team_id', u.team_id)
      const { data: pls } = await supabase.from('polls').select('*').eq('team_id', u.team_id)
      const { data: us } = await supabase.from('users').select('*').eq('team_id', u.team_id)
      const { data: tms } = await supabase.from('teams').select('*').eq('id', u.team_id)
      return { t: t || [], pjs: pjs || [], dcs: dcs || [], pls: pls || [], us: us || [], tms: tms || [] }
    }
    function applyData(d) {
      setTasks(d.t); setProjects(d.pjs); setDocs(d.dcs); setPolls(d.pls); setUsers(d.us); setTeams(d.tms)
    }
    async function load() {
      const u = await getCurrentUser()
      setUser(u)

      if (!u) {
        setLoading(false)
        return
      }

      // Fallback ke localDB jika Supabase URL belum diset (mode dev)
      if (!supabaseMode) {
        const db = loadDB()
        setTasks(db.tasks.filter(x => x.teamId === u.team_id))
        setProjects(db.projects.filter(x => x.teamId === u.team_id))
        setDocs(db.docs.filter(x => x.teamId === u.team_id))
        setPolls(db.polls.filter(x => x.teamId === u.team_id))
        setUsers(db.users.filter(x => x.teamId === u.team_id))
        setTeams(db.teams.filter(x => x.id === u.team_id))
        setLoading(false)
        return
      }

      let d = await loadSupabase(u)
      // Tim kosong: isi data demo lewat API (sekali), lalu baca ulang — TANPA
      // window.location.reload() (pola lama me-reload tanpa henti bila seed gagal).
      // Tugas demo ditulis atas nama pendiri tim (u), bukan akun demo.
      if (d.t.length === 0 && u.team_id) {
        const r = await seedDemoData(u.team_id, u)
        if (r.seeded) d = await loadSupabase(u)
      }
      applyData(d)
      // Perbaiki artefak demo lama (tugas/dokumen atas nama u1/u2 / 'Admin
      // Lapangan') bila masih ada di tim ini — alihkan ke pengguna saat ini.
      if (u.team_id) {
        const rep = await repairDemoAssignees(u.team_id, u.id, u.name)
        if (rep.repaired > 0) {
          setTasks(ts => ts.map(x => (x.assignee === 'u1' || x.assignee === 'u2') ? { ...x, assignee: u.id } : x))
          setDocs(ds => ds.map(x => x.pic === 'Admin Lapangan' ? { ...x, pic: u.name || '' } : x))
        }
      }
      setLoading(false)
    }
    load()
  }, [])

  const seedNow = async () => {
    if (!user || seeding) return
    setSeeding(true)
    const r = await seedDemoData(user.team_id, user)
    if (r.seeded) {
      const { data: t } = await supabase.from('tasks').select('*').eq('team_id', user.team_id)
      const { data: pjs } = await supabase.from('projects').select('*').eq('team_id', user.team_id)
      const { data: dcs } = await supabase.from('docs').select('*').eq('team_id', user.team_id)
      const { data: pls } = await supabase.from('polls').select('*').eq('team_id', user.team_id)
      setTasks(t || []); setProjects(pjs || []); setDocs(dcs || []); setPolls(pls || [])
    }
    setSeeding(false)
  }

  if (loading) return <div className="p-8 text-sm text-zinc-400">Memuat data dari Supabase...</div>

  const saveNote = e => {
    e.preventDefault()
    if (!noteText.trim()) return
    const isPlaceholder = !supabaseMode
    // Dokumen SELALU punya blocks (editor membaca active.blocks) — Quick Note
    // lama yang hanya menyimpan `content` membuat /dokumen layar putih.
    const doc = { id: 'D' + Date.now(), team_id: user.team_id, teamId: user.team_id, title: noteText.trim().slice(0, 60), category: 'Catatan', content: noteText.trim(), pic: user.name || '', updatedAt: 'Baru saja',
      blocks: [{ id: 'b' + Date.now(), type: 'paragraph', content: noteText.trim() }], at: new Date().toISOString() }
    if (isPlaceholder) {
      const db = loadDB()
      db.docs = [doc, ...(db.docs || [])]
      localStorage.setItem('zona_kerja_db_v1', JSON.stringify(db))
      setDocs(d => [doc, ...d])
    } else {
      supabase.from('docs').insert([doc]).then(() => setDocs(d => [doc, ...d]))
    }
    setNoteText(''); setNoteOpen(false)
  }

  // Tunda tenggat tugas: Besok (+1 hari) / +3 Hari. Menulis balik ke sumber
  // data yang sama dengan yang dibaca (Supabase di mode Supabase, localDB bila tidak).
  const bumpDeadline = async (t, days) => {
    const d = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
    if (supabaseMode) {
      await supabase.from('tasks').update({ deadline: d }).eq('id', t.id)
    } else {
      const db = loadDB()
      db.tasks = db.tasks.map(x => x.id === t.id ? { ...x, deadline: d } : x)
      saveDB(db)
    }
    setTasks(ts => ts.map(x => x.id === t.id ? { ...x, deadline: d } : x))
  }

  if (!user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center space-y-4 max-w-md px-4">
          <div className="mx-auto w-16 h-16 rounded-full bg-subtle dark:bg-zinc-800 border border-line dark:border-zinc-700 flex items-center justify-center">
            <Users className="w-8 h-8 text-zinc-600 dark:text-zinc-300" strokeWidth={1.5} />
          </div>
          <h2 className="text-xl font-semibold text-ink dark:text-white">Selamat Datang di Zona Kerja</h2>
          <p className="text-sm text-inksoft dark:text-zinc-400">
            Silakan masuk atau daftar akun untuk memulai mengelola proyek dan tugas tim Anda.
          </p>
          <button
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-ink dark:bg-zinc-100 hover:opacity-90 dark:text-zinc-900 text-white dark:text-zinc-900 text-sm font-medium transition"
          >
            <PlusCircle className="w-4 h-4" strokeWidth={2} />
            Masuk Sekarang
          </button>
        </div>
      </div>
    )
  }

  const today = new Date().toISOString().slice(0, 10)
  const team = teams.find(t => t.id === user.team_id) || null
  const due = tasks.filter(t => t.deadline && t.deadline <= today && t.status !== 'Done')
  const upcoming = tasks.filter(t => t.deadline && t.deadline > today && t.deadline <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) && t.status !== 'Done')
  const pinned = tasks.filter(t => t.pinned && t.status !== 'Done')
  const done = tasks.filter(t => t.status === 'Done').length
  const wsum = tasks.reduce((a, t) => a + taskPct(t), 0)
  const overall = tasks.length ? Math.round(wsum / tasks.length) : 0
  const dateStr = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  const nameOf = id => users.find(u => u.id === id)?.name || '—'

  // Prioritize active reminders (due/upcoming) & highlight main focus
  const focusTask = tasks.find(t => t.status === 'On Progress' && t.priority === 'Tinggi') || tasks.find(t => t.status === 'On Progress') || tasks[0]
  const activeReminderList = tasks.filter(t => t.status !== 'Done' && (!focusTask || t.id !== focusTask.id))
    .sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1)
    .slice(0, 5)

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-10 sm:px-6 lg:px-8 lg:pb-12 space-y-6">
      {/* Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5 dark:border-zinc-800">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-dim mb-1">{dateStr}</p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink dark:text-white">Fokus Pekerjaan & Pengingat Hari Ini</h1>
          <p className="mt-1 text-xs sm:text-sm text-inksoft dark:text-zinc-400">
            {team?.name || 'Ruang Kerja'} — semua tenggat waktu, catatan rapat, dan keputusan tim tersusun rapi agar tidak ada detail yang terlewat.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 transition cursor-default">
            <FolderKanban className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} />
            <span className="hidden sm:inline">Proyek & Progres</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 transition cursor-default">
            <FileText className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} />
            <span className="hidden sm:inline">Catatan Baru</span>
          </div>
        </div>
      </div>

      {/* Progress strip */}
      {tasks.length === 0 && (
        <Card className="p-6 text-center">
          <p className="text-sm font-semibold text-ink dark:text-white">Belum ada tugas di tim ini</p>
          <p className="mt-1 text-xs text-inksoft dark:text-zinc-400">Mulai dengan membuat tugas pertama, atau muat data demo bila memakai Supabase.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button onClick={() => navigate('/tugas?new=1')} className="rounded-lg bg-ink px-4 py-2 text-xs font-medium text-white hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900">+ Buat Tugas Pertama</button>
            {supabaseMode && <button onClick={seedNow} disabled={seeding} className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-subtle disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200">{seeding ? 'Memuat…' : 'Muat Data Demo'}</button>}
          </div>
        </Card>
      )}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-inksoft" strokeWidth={1.5} />
            <span className="text-xs font-semibold text-ink dark:text-white">Progres Penyelesaian Keseluruhan</span>
            <span className="text-[11px] text-dim">({done} dari {tasks.length} pekerjaan selesai)</span>
          </div>
          <span className="font-mono text-sm font-semibold text-ink dark:text-white">{overall}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline dark:bg-zinc-800">
          <div className="h-full rounded-full bg-ink dark:bg-zinc-100 transition-all duration-300" style={{ width: overall + '%' }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-inksoft">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />Selesai: <strong className="font-mono text-ink dark:text-zinc-200">{done}</strong></span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-zinc-600" />Berjalan: <strong className="font-mono text-ink dark:text-zinc-200">{tasks.filter(t => t.status === 'On Progress' || t.status === 'Review').length}</strong></span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />Menunggu: <strong className="font-mono text-ink dark:text-zinc-200">{tasks.filter(t => t.status === 'To Do').length}</strong></span>
          </div>
          <button onClick={() => navigate('/proyek')} className="text-[11px] font-medium text-ink hover:underline dark:text-zinc-200">Lihat Progres per Proyek →</button>
        </div>
      </Card>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {[
          { label: 'Jatuh Tempo & Hari Ini', v: due.length, tone: 'rose', chip: 'Perlu Segera' },
          { label: 'Tenggat Mendatang', v: upcoming.length, tone: 'amber', chip: 'Terjadwal' },
          { label: 'Pengingat Disematkan', v: pinned.length, tone: 'emerald', chip: 'Aktif' },
        ].map((c, i) => (
          <div key={i} className="group rounded-xl border border-line bg-surface p-4 shadow-hairline hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 transition cursor-default">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-inksoft dark:text-zinc-400">{c.label}</span>
              <span className={'flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ' +
                (c.tone === 'rose' ? 'bg-rose-50 text-rose-700' : c.tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                <span className={'h-1.5 w-1.5 rounded-full ' + (c.tone === 'rose' ? 'bg-rose-600' : c.tone === 'amber' ? 'bg-amber-600' : 'bg-emerald-600')} />{c.chip}</span>
            </div>
            <div className="mt-3 flex items-baseline justify-between">
              <span className="font-mono text-2xl font-semibold text-ink dark:text-white">{c.v}</span>
              <button onClick={() => navigate('/tugas')} className="text-[11px] text-dim group-hover:text-ink transition flex items-center gap-1">Tinjau<ArrowRight className="h-3 w-3" strokeWidth={1.5} /></button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Priority reminders & Focus banner */}
        <div className="lg:col-span-8 space-y-4">
          {focusTask && (
            <div className="rounded-xl border border-line bg-subtle p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-inksoft">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" /> Fokus Utama Tim Saat Ini
                </span>
                <span className="font-mono text-[10px] text-dim">Tenggat: {focusTask.deadline || 'Fleksibel'}</span>
              </div>
              <h3 className="text-base font-semibold text-ink dark:text-white mb-1">{focusTask.title}</h3>
              <p className="text-xs text-inksoft dark:text-zinc-400 mb-3">{focusTask.note || 'Tugas prioritas utama yang sedang dikerjakan.'}</p>
              <div className="flex items-center justify-between pt-2 border-t border-line dark:border-zinc-800">
                <div className="flex items-center gap-2 text-[11px] text-inksoft">
                  <span>PIC: <strong className="text-ink dark:text-zinc-200">{nameOf(focusTask.assignee)}</strong></span>
                  <span>• Proyek: <strong className="text-ink dark:text-zinc-200">{focusTask.project || 'Operasional'}</strong></span>
                </div>
                <StatusPill s={focusTask.status} />
              </div>
            </div>
          )}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-inksoft" strokeWidth={1.5} />
                <h2 className="text-sm font-semibold text-ink dark:text-white">Pengingat & Tenggat Lainnya</h2>
              </div>
              <button onClick={() => navigate('/tugas?new=1')} className="text-xs font-medium text-zinc-600 hover:text-zinc-700 dark:text-zinc-400">+ Tambah Pengingat</button>
            </div>
            <div className="divide-y divide-line dark:divide-zinc-800">
            {activeReminderList.map(t => (
              <div key={t.id} className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-canvas dark:hover:bg-zinc-800/40 transition cursor-default">
                <div className="flex items-start gap-3 min-w-0">
                  <div className={'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ' + (t.pinned ? 'bg-ink dark:bg-zinc-100 border-ink text-white dark:text-zinc-900' : 'border-zinc-300 dark:border-zinc-600')}>
                    {t.pinned && <Pin className="h-2.5 w-2.5" strokeWidth={2} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className={'text-xs sm:text-sm font-medium truncate ' + (t.status === 'Done' ? 'line-through text-dim' : 'text-ink dark:text-zinc-100')}>{t.title}</p>
                      {t.pinned && <Pin className="h-3 w-3 text-zinc-600 dark:text-zinc-300 shrink-0" strokeWidth={1.5} />}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-inksoft">
                      <span className="rounded border border-line bg-subtle px-1.5 dark:border-zinc-700 dark:bg-zinc-800">{t.project || 'Operasional'}</span>
                      <span className={'flex items-center gap-1 font-mono text-[10px] ' + (t.deadline <= today ? 'text-rose-600' : 'text-inksoft')}>
                        <Clock className="h-3 w-3" strokeWidth={1.5} />{t.deadline || 'Tanpa Tenggat'}
                      </span>
                      <span className="text-dim">• PIC: <span className="text-inksoft dark:text-zinc-300">{nameOf(t.assignee)}</span></span>
                      {t.subtasks?.length > 0 && <span className="font-mono text-[10px] text-inksoft">• {t.subtasks.filter(s => s.done).length}/{t.subtasks.length} langkah</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                  <button onClick={() => bumpDeadline(t, 1)} className="rounded-md border border-line bg-surface px-2 py-1 text-[10px] font-medium text-inksoft hover:border-zinc-300 hover:text-ink dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 transition cursor-pointer">Besok</button>
                  <button onClick={() => bumpDeadline(t, 3)} className="rounded-md border border-line bg-surface px-2 py-1 text-[10px] font-medium text-inksoft hover:border-zinc-300 hover:text-ink dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 transition cursor-pointer">+3 Hari</button>
                  <StatusPill s={t.status} />
                </div>
              </div>
            ))}
            {activeReminderList.length === 0 && <p className="p-8 text-center text-xs text-dim">Semua pengingat prioritas telah selesai.</p>}
          </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="lg:col-span-4 space-y-5">
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-inksoft dark:text-zinc-400">Catatan & Dokumen</h2>
            </div>
            <div className="space-y-2">
              {docs.slice(0, 4).map(d => (
                <div key={d.id} className="flex w-full items-center justify-between rounded-lg border border-line bg-canvas p-2.5 text-left hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/50 transition cursor-default">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="grid h-7 w-7 place-items-center rounded-md border border-line bg-surface text-inksoft dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </div>
                    <div className="truncate">
                      <p className="text-xs font-medium text-ink dark:text-zinc-100 truncate">{d.title}</p>
                      <p className="text-[10px] text-dim">{d.category}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-dim shrink-0" strokeWidth={1.5} />
                </div>
              ))}
              {docs.length === 0 && <p className="py-3 text-center text-[11px] text-dim">Belum ada dokumen.</p>}
            </div>

            {/* Quick note: icon toggles to text field */}
            <div className="mt-3 border-t border-line dark:border-zinc-800 pt-3">
              <AnimatePresence mode="wait" initial={false}>
                {noteOpen ? (
                  <motion.form
                    key="note-field"
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    onSubmit={saveNote}
                    className="space-y-2"
                  >
                    <textarea
                      autoFocus
                      value={noteText}
                      onChange={e => setNoteText(e.target.value)}
                      placeholder="Tulis catatan cepat..."
                      rows={3}
                      className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder-dim focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white transition"
                    />
                    <div className="flex items-center gap-2">
                      <button type="submit" className="rounded-md bg-ink px-3 py-1.5 text-[11px] font-medium text-white hover:opacity-90 transition dark:bg-zinc-100 dark:text-zinc-900">Simpan</button>
                      <button type="button" onClick={() => { setNoteOpen(false); setNoteText('') }} className="rounded-md border border-line px-3 py-1.5 text-[11px] font-medium text-inksoft hover:bg-subtle dark:border-zinc-700 dark:text-zinc-300 transition">Batal</button>
                    </div>
                  </motion.form>
                ) : (
                  <motion.button
                    key="note-icon"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    whileTap={{ scale: 0.92 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    onClick={() => setNoteOpen(true)}
                    title="Tambah catatan"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-[11px] font-medium text-dim hover:border-zinc-400 hover:text-ink dark:border-zinc-700 dark:hover:text-zinc-200 transition"
                  >
                    <FilePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Tambah Catatan</span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </Card>

          {polls.length > 0 && (() => { const p = polls[polls.length - 1]; const total = Object.keys(p.votes || {}).length; return (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-2.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white"><Vote className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} />Keputusan Tim</span>
                <div className="text-[11px] font-medium text-zinc-600 hover:underline dark:text-zinc-400 cursor-default">Semua</div>
              </div>
              <p className="text-xs font-medium text-ink dark:text-zinc-100 leading-snug mb-3">{p.q}</p>
              <div className="space-y-1.5">
                {p.options.map((o, i) => { const count = Object.values(p.votes || {}).filter(v => v === i).length
                  const pc = total ? Math.round(count / total * 100) : 0
                  return <div key={i} className="relative block w-full overflow-hidden rounded-lg border border-line bg-canvas px-3 py-2 text-left text-[11px] hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/60 cursor-default">
                    <div className="absolute inset-y-0 left-0 bg-zinc-500/10" style={{ width: pc + '%' }} />
                    <div className="relative flex items-center justify-between gap-2">
                      <span className="font-medium text-ink dark:text-zinc-200 truncate">{o}</span>
                      <span className="font-mono text-[10px] text-inksoft">{pc}%</span>
                    </div></div> })}
              </div>
            </Card>
          )})()}
        </div>
      </div>
    </div>
  )
}
