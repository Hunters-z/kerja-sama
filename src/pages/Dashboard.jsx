import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { supabase, getCurrentUser, repairDemoAssignees, isSupabaseMode } from '@/lib/supabase'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { fmtDeadline, isoLocalDate } from '@/lib/format.js'
import { showToast } from '@/lib/toast.js'
import { taskPct, teamPct, PROGRES_JELAS } from '@/lib/progress.js'
import { Card } from '@/components/ui/card.jsx'
import { AngkaMenghitung, BilahProgres, PapanSkeleton, wadahBergantian, itemBergantian, EASE_KELUAR, DURASI, SKALA_TEKAN, PEGAS_TOMBOL } from '@/components/animasi.jsx'
import { ArrowRight, BellRing, Vote, FolderKanban, FileText, FilePlus, Pin, Users, PlusCircle, Clock } from 'lucide-react'

// Signature: cap status gaya stempel karet — mono kecil berbingkai tipis, hanya untuk status.
export function StatusPill({ s }) {
  const map = {
    'To Do': 'border-line bg-surface text-inksoft',
    'On Progress': 'border-lapangan/50 bg-lapangan-soft text-lapangan-dark',
    'Review': 'border-gold/50 bg-gold-soft text-gold',
    'Done': 'border-green/40 bg-green-soft text-green',
  }
  const label = { 'To Do': 'Belum mulai', 'On Progress': 'Dikerjakan', 'Review': 'Ditinjau', 'Done': 'Selesai' }
  return <span className={'cap ' + (map[s] || map['To Do'])}>{label[s] || s}</span>
}
export function PriorityDot({ p }) {
  const c = { 'Tinggi': 'bg-lapangan', 'Sedang': 'bg-amber-600', 'Rendah': 'bg-dim/60' }
  return <span className={'h-1.5 w-1.5 rounded-full ' + (c[p] || 'bg-dim/60')} title={'Prioritas ' + (p || 'Sedang')} />
}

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
  const [loadErr, setLoadErr] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const supabaseMode = isSupabaseMode()

  useEffect(() => {
    async function loadSupabase(u) {
      const hasil = await Promise.all([
        supabase.from('tasks').select('*').eq('team_id', u.team_id),
        supabase.from('projects').select('*').eq('team_id', u.team_id),
        supabase.from('docs').select('*').eq('team_id', u.team_id),
        supabase.from('polls').select('*').eq('team_id', u.team_id),
        supabase.from('users').select('*').eq('team_id', u.team_id),
        supabase.from('teams').select('*').eq('id', u.team_id),
      ])
      const gagal = hasil.find(r => r.error)
      if (gagal) setLoadErr('Sebagian data gagal dimuat dari server: ' + gagal.error.message + ' — papan di bawah bisa tidak lengkap, muat ulang halaman.')
      const [t, pjs, dcs, pls, us, tms] = hasil.map(r => r.data)
      return { t: t || [], pjs: pjs || [], dcs: dcs || [], pls: pls || [], us: us || [], tms: tms || [] }
    }
    function applyData(d) {
      setTasks(d.t); setProjects(d.pjs); setDocs(d.dcs); setPolls(d.pls); setUsers(d.us); setTeams(d.tms)
    }
    async function load() {
      let u = await getCurrentUser()
      if (!u && !supabaseMode) {
        const local = currentUser()
        if (local) u = { ...local, team_id: local.teamId }
      }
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

      const d = await loadSupabase(u)
      // Dummy seed lama (persis id+judul) disembunyikan langsung dan
      // dihapus di latar; data asli user tidak disentuh.
      const dummyTugas = { t1:'Survey lokasi proyek Cibinong', t2:'Kirim laporan mingguan', t3:'Sinkronisasi data sensor' }
      const dummyAda = d.t.filter(t => dummyTugas[t.id] === t.title)
      d.t = d.t.filter(t => dummyTugas[t.id] !== t.title)
      const dummyDoc = d.dcs.filter(x => x.id==='d1' && x.title==='Catatan Rapat Kick-off')
      d.dcs = d.dcs.filter(x => !(x.id==='d1' && x.title==='Catatan Rapat Kick-off'))
      const dummyProyek = d.pjs.filter(x => x.id==='p1' && x.name==='Proyek Demo')
      d.pjs = d.pjs.filter(x => !(x.id==='p1' && x.name==='Proyek Demo'))
      if (dummyAda.length) supabase.from('tasks').delete().in('id', dummyAda.map(t=>t.id)).then(()=>{},()=>{})
      if (dummyDoc.length) supabase.from('docs').delete().in('id', dummyDoc.map(x=>x.id)).then(()=>{},()=>{})
      if (dummyProyek.length) supabase.from('projects').delete().in('id', dummyProyek.map(x=>x.id)).then(()=>{},()=>{})
      applyData(d)
      setLoading(false)
      // Perbaiki artefak demo lama (tugas/dokumen atas nama u1/u2 / 'Admin
      // Lapangan') bila masih ada di tim ini — alihkan ke pengguna saat ini.
      if (u.team_id) {
        repairDemoAssignees(u.team_id, u.id, u.name).then(rep => {
        if (rep.repaired > 0) {
          setTasks(ts => ts.map(x => (x.assignee === 'u1' || x.assignee === 'u2') ? { ...x, assignee: u.id } : x))
          setDocs(ds => ds.map(x => x.pic === 'Admin Lapangan' ? { ...x, pic: u.name || '' } : x))
        }
        }).catch(() => {})
      }
    }
    load()
  }, [])

  if (loading) return <PapanSkeleton />

  const saveNote = async e => {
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
      if (!saveDB(db)) { showToast('Catatan gagal disimpan — penyimpanan browser penuh.'); return }
      setDocs(d => [doc, ...d])
    } else {
      // Kolom tabel docs hanya id/team_id/title/category/pic/blocks:
      // mengirim teamId/content/updatedAt/at membuat PostgREST menolak
      // insert (kolom tidak dikenal) dan catatan hilang saat dimuat ulang.
      const row = { id: doc.id, team_id: doc.team_id, title: doc.title, category: doc.category, pic: doc.pic, blocks: doc.blocks }
      const { error } = await supabase.from('docs').insert([row])
      if (error) { showToast('Catatan gagal disimpan ke server: ' + error.message); return }
      setDocs(d => [doc, ...d])
    }
    setNoteText(''); setNoteOpen(false)
  }

  // Tunda tenggat tugas: Besok (+1 hari) / +3 Hari. Menulis balik ke sumber
  // data yang sama dengan yang dibaca (Supabase di mode Supabase, localDB bila tidak).
  const bumpDeadline = async (t, days) => {
    const d = isoLocalDate(days)
    if (supabaseMode) {
      const { error } = await supabase.from('tasks').update({ deadline: d }).eq('id', t.id)
      if (error) { showToast('Tenggat gagal diubah di server: ' + error.message); return }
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
          <div className="mx-auto w-16 h-16 rounded-full bg-subtle border border-line flex items-center justify-center">
            <Users className="w-8 h-8 text-inksoft" strokeWidth={1.5} />
          </div>
          <h2 className="text-xl font-semibold text-ink">Masuk untuk membuka papan tim</h2>
          <p className="text-sm text-inksoft">
            Tugas, tenggat, dan laporan tim ada di dalam. Masuk atau daftar untuk membukanya.
          </p>
          <button
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-ink hover:opacity-90 text-surface text-sm font-medium transition-colors duration-200"
          >
            <PlusCircle className="w-4 h-4" strokeWidth={2} />
            Masuk
          </button>
        </div>
      </div>
    )
  }

  const today = isoLocalDate()
  const team = teams.find(t => t.id === user.team_id) || null
  const due = tasks.filter(t => t.deadline && t.deadline <= today && t.status !== 'Done')
  const upcoming = tasks.filter(t => t.deadline && t.deadline > today && t.deadline <= isoLocalDate(7) && t.status !== 'Done')
  const pinned = tasks.filter(t => t.pinned && t.status !== 'Done')
  const done = tasks.filter(t => t.status === 'Done').length
  const overall = teamPct(tasks)
  const dateStr = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  const nameOf = id => users.find(u => u.id === id)?.name || 'Belum ada PIC'

  // Prioritize active reminders (due/upcoming) & highlight main focus
  const focusTask = tasks.find(t => t.status === 'On Progress' && t.priority === 'Tinggi') || tasks.find(t => t.status === 'On Progress') || tasks.find(t => t.status !== 'Done')
  const activeReminderList = tasks.filter(t => t.status !== 'Done' && (!focusTask || t.id !== focusTask.id))
    .sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1)
    .slice(0, 5)

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-10 sm:px-6 lg:px-8 lg:pb-12 space-y-6">
      {loadErr && <p role="alert" className="rounded-xl border border-red/30 bg-red-soft px-4 py-3 text-[13px] font-medium text-red">{loadErr}</p>}
      {/* Kepala halaman: konteks, bukan sapaan */}
      <div data-reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-dim mb-1">{dateStr}</p>
          <h1 className="text-2xl font-semibold text-ink">Fokus hari ini</h1>
          <p className="mt-1 text-sm text-inksoft">
            {team?.name || 'Ruang kerja'} · <AngkaMenghitung value={due.length} /> tenggat hari ini atau lewat
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => navigate('/proyek')} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink hover:bg-subtle transition-colors duration-200">
            <FolderKanban className="h-4 w-4 text-inksoft" strokeWidth={1.5} />Proyek
          </button>
          <button onClick={() => navigate('/dokumen?new=1')} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink hover:bg-subtle transition-colors duration-200">
            <FileText className="h-4 w-4 text-inksoft" strokeWidth={1.5} />Catatan baru
          </button>
        </div>
      </div>

      {/* Papan Fokus hari ini: satu blok utama yang membawa warna */}
      <Card data-reveal className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <span className="text-sm font-semibold text-ink">Papan hari ini</span>
        </div>
        {tasks.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm font-semibold text-ink">Belum ada tugas di tim ini</p>
            <p className="mt-1 text-[13px] text-inksoft">Mulai dengan membuat tugas pertama untuk tim ini.</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button onClick={() => navigate('/tugas?new=1')} className="rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-surface hover:opacity-90 transition-colors duration-200">Buat tugas pertama</button>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3">
            <div className="p-5 lg:col-span-2 lg:border-r lg:border-line">
              <p className="text-xs font-medium text-dim">Fokus utama</p>
              {focusTask && <>
                <h2 className="mt-2 text-xl font-semibold leading-snug text-ink">{focusTask.title}</h2>
                <p className="mt-1 text-sm text-inksoft">{focusTask.note || 'Tugas prioritas yang sedang dikerjakan tim.'}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 text-[13px] text-inksoft">
                  <span>PIC <span className="font-medium text-ink">{nameOf(focusTask.assignee)}</span></span>
                  <span>{focusTask.project || 'Operasional'}</span>
                  <span className={'font-mono text-xs ' + (focusTask.deadline && focusTask.deadline <= today && focusTask.status !== 'Done' ? 'font-medium text-lapangan' : '')}>
                    {['Hari ini','Besok'].includes(fmtDeadline(focusTask.deadline, focusTask.remindTime)) ? 'Tenggat ' + fmtDeadline(focusTask.deadline, focusTask.remindTime).toLowerCase() : 'Tenggat ' + fmtDeadline(focusTask.deadline)}
                  </span>
                  <span className="ml-auto"><StatusPill s={focusTask.status} /></span>
                </div>
              </>}
            </div>
            <div className="border-t border-line p-5 lg:border-t-0">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-dim">Progres tim</span>
                <AngkaMenghitung value={overall} suffix="%" className="font-mono text-3xl font-medium text-ink" />
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                <BilahProgres value={overall} />
              </div>
              <p className="mt-2 text-xs leading-snug text-dim">{PROGRES_JELAS}. <AngkaMenghitung value={done} /> dari <AngkaMenghitung value={tasks.length} /> tugas tuntas.</p>
              <dl className="mt-4 space-y-2 text-[13px]">
                <div className="flex items-center justify-between"><dt className="text-inksoft">Jatuh tempo & hari ini</dt><dd className="font-mono font-medium text-lapangan"><AngkaMenghitung value={due.length} /></dd></div>
                <div className="flex items-center justify-between"><dt className="text-inksoft">Tenggat 7 hari ke depan</dt><dd className="font-mono text-ink"><AngkaMenghitung value={upcoming.length} /></dd></div>
                <div className="flex items-center justify-between"><dt className="text-inksoft">Disematkan</dt><dd className="font-mono text-ink"><AngkaMenghitung value={pinned.length} /></dd></div>
                <div className="flex items-center justify-between"><dt className="text-inksoft">Sedang berjalan</dt><dd className="font-mono text-ink"><AngkaMenghitung value={tasks.filter(x => x.status === 'On Progress' || x.status === 'Review').length} /></dd></div>
              </dl>
              <button onClick={() => navigate('/tugas')} className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-ink hover:underline">
                Tinjau semua tugas<ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-inksoft" strokeWidth={1.5} />
                <h2 className="text-sm font-semibold text-ink">Pengingat dan tenggat lain</h2>
              </div>
              <button onClick={() => navigate('/tugas?new=1')} className="text-xs font-medium text-inksoft hover:text-ink">Tambah pengingat</button>
            </div>
            <motion.div className="divide-y divide-line" variants={wadahBergantian} initial="hidden" animate="show">
            {activeReminderList.map(t => (
              <motion.div key={t.id} variants={itemBergantian} className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 hover:bg-canvas transition-colors duration-200 cursor-default">
                <div className="flex items-start gap-3 min-w-0">
                  <div className={'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ' + (t.pinned ? 'bg-ink border-ink text-surface' : 'border-line')}>
                    {t.pinned && <Pin className="h-2.5 w-2.5" strokeWidth={2} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className={'text-xs sm:text-sm font-medium truncate ' + (t.status === 'Done' ? 'line-through text-dim' : 'text-ink')}>{t.title}</p>
                      {t.pinned && <Pin className="h-3 w-3 text-inksoft shrink-0" strokeWidth={1.5} />}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-inksoft">
                      <span>{t.project || 'Operasional'}</span>
                      <span className={'flex items-center gap-1 font-mono text-xs ' + (t.deadline <= today ? 'text-lapangan' : 'text-inksoft')}>
                        <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />{fmtDeadline(t.deadline, t.remindTime)}
                      </span>
                      <span className="text-dim">• PIC: <span className="text-inksoft">{nameOf(t.assignee)}</span></span>
                      {t.subtasks?.length > 0 && <span className="font-mono text-xs text-inksoft">• {t.subtasks.filter(s => s.done).length}/{t.subtasks.length} langkah</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                  {t.deadline && t.deadline <= today && <>
                  <button onClick={() => bumpDeadline(t, 1)} className="rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-inksoft hover:border-dim/50 hover:text-ink transition-colors duration-200 cursor-pointer">Besok</button>
                  <button onClick={() => bumpDeadline(t, 3)} className="rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-inksoft hover:border-dim/50 hover:text-ink transition-colors duration-200 cursor-pointer">+3 hari</button>
                  </>}
                  <StatusPill s={t.status} />
                </div>
              </motion.div>
            ))}
            {activeReminderList.length === 0 && <p className="p-8 text-center text-xs text-dim">Tidak ada pengingat lain. Semua sudah selesai.</p>}
          </motion.div>
          </Card>
        </div>

        {/* Right column */}
        <div className="lg:col-span-4 space-y-5">
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-inksoft">Catatan dan dokumen</h2>
            </div>
            <motion.div className="space-y-2" variants={wadahBergantian} initial="hidden" animate="show">
              {docs.slice(0, 4).map(d => (
                <motion.button type="button" key={d.id} variants={itemBergantian} onClick={() => navigate('/dokumen?id=' + d.id)} className="flex w-full items-center justify-between rounded-lg border border-line bg-canvas p-3 text-left hover:border-dim/50 transition-colors duration-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="grid h-7 w-7 place-items-center rounded-md border border-line bg-surface text-inksoft">
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </div>
                    <div className="truncate">
                      <p className="text-xs font-medium text-ink truncate">{d.title}</p>
                      <p className="text-xs text-dim">{d.category}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-dim shrink-0" strokeWidth={1.5} />
                </motion.button>
              ))}
              {docs.length === 0 && <p className="py-3 text-center text-xs text-dim">Belum ada dokumen.</p>}
            </motion.div>

            {/* Quick note: icon toggles to text field */}
            <div className="mt-3 border-t border-line pt-3">
              <AnimatePresence mode="wait" initial={false}>
                {noteOpen ? (
                  <motion.form
                    key="note-field"
                    initial={{ opacity: 0, y: 6, scale: SKALA_TEKAN }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: SKALA_TEKAN }}
                    transition={{ duration: DURASI.masuk, ease: EASE_KELUAR }}
                    style={{ transformOrigin: 'center top' }}
                    onSubmit={saveNote}
                    className="space-y-2"
                  >
                    <textarea
                      autoFocus
                      value={noteText}
                      onChange={e => setNoteText(e.target.value)}
                      placeholder="Tulis catatan cepat…"
                      rows={3}
                      className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder-dim focus:border-lapangan focus:outline-none transition-colors duration-200"
                    />
                    <div className="flex items-center gap-2">
                      <button type="submit" className="rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-surface hover:opacity-90 transition-colors duration-200">Simpan</button>
                      <button type="button" onClick={() => { setNoteOpen(false); setNoteText('') }} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-inksoft hover:bg-subtle transition-colors duration-200">Batal</button>
                    </div>
                  </motion.form>
                ) : (
                  <motion.button
                    key="note-icon"
                    data-pegas-motion=""
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    whileTap={{ scale: SKALA_TEKAN }}
                    transition={PEGAS_TOMBOL}
                    onClick={() => setNoteOpen(true)}
                    title="Tambah catatan"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-xs font-medium text-dim hover:border-dim/60 hover:text-ink transition-colors duration-200"
                  >
                    <FilePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Tambah catatan</span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </Card>

          {polls.length > 0 && (() => { const p = polls[polls.length - 1]; const total = Object.keys(p.votes || {}).length; return (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink"><Vote className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} />Keputusan tim</span>
                <button type="button" onClick={() => navigate('/voting')} className="text-xs font-medium text-inksoft hover:underline">Semua</button>
              </div>
              <p className="text-xs font-medium text-ink leading-snug mb-3">{p.q}</p>
              <div className="space-y-1.5">
                {p.options.map((o, i) => { const count = Object.values(p.votes || {}).filter(v => v === i).length
                  const pc = total ? Math.round(count / total * 100) : 0
                  return <div key={i} className="relative block w-full overflow-hidden rounded-lg border border-line bg-canvas px-3 py-2 text-left text-xs hover:border-dim/50 cursor-default">
                    <div className="absolute inset-y-0 left-0 bg-ink/10" style={{ width: pc + '%' }} />
                    <div className="relative flex items-center justify-between gap-2">
                      <span className="font-medium text-ink truncate">{o}</span>
                      <span className="font-mono text-xs text-inksoft">{count} suara</span>
                    </div></div> })}
              </div>
            </Card>
          )})()}
        </div>
      </div>
    </div>
  )
}
