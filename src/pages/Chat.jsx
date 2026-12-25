import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Navigate } from 'react-router-dom'
import { loadDB, saveDB, currentUser, logAct } from '@/lib/db.js'
import { showToast } from '@/lib/toast.js'
import { isoLocalDate } from '@/lib/format.js'
import { Pin, Reply, BellPlus, Vote, MessageCircle, FileText, Hash, X, CornerDownRight, ArrowLeft, Send, User, Lock, Plus, Trash2, Pencil, MoreHorizontal } from 'lucide-react'

const MAX_FILE = 500 * 1024

// C1-F1 (KS-1): allowlist lampiran chat — file apa pun (HTML, SVG berskrip,
// JS) sebelumnya diterima lalu dirender sebagai data: URL; dibuka di tab baru
// bisa mengeksekusi skrip di luar origin aplikasi. text/html dan
// image/svg+xml selalu ditolak; yang diizinkan hanya gambar non-SVG, PDF,
// teks, dan dokumen Office umum (dicek MIME + ekstensi).
const ALLOWED_FILE_TYPES = [
  'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'application/pdf', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]
const ALLOWED_FILE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']
const isAllowedFile = f => {
  if (!f) return false
  if (f.type === 'text/html' || f.type === 'image/svg+xml') return false
  const ext = (f.name.split('.').pop() || '').toLowerCase()
  return ALLOWED_FILE_EXTS.includes(ext) && (!f.type || ALLOWED_FILE_TYPES.includes(f.type))
}

const fmtSize = n => n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B'

// Default channel setup based on mockup
const DEFAULT_CHANNELS = [
  { id: 'ch-umum', type: 'channel', name: 'umum', topic: 'Pengumuman lintas tim, pembaruan kebijakan, dan info harian' },
  { id: 'ch-koordinasi', type: 'channel', name: 'koordinasi-kerja', topic: 'Diskusi progres tugas, tindak lanjut rapat, dan kendala lapangan' },
  { id: 'ch-material', type: 'channel', name: 'material-logistik', topic: 'Permintaan barang, stok bahan, dan logistik proyek' },
  { id: 'ch-keuangan', type: 'channel', name: 'keuangan', topic: 'Persetujuan anggaran, rekap biaya, dan administrasi keuangan' },
]

// Nama tampil kanal bawaan; kanal lama di penyimpanan bisa masih bernama
// Inggris, yang tampil selalu Indonesia tanpa mengubah data tersimpan.
const NAMA_KANAL = { 'ch-material': 'material-logistik', 'ch-keuangan': 'keuangan' }
const namaKanal = ch => (ch && NAMA_KANAL[ch.id]) || ch?.name || ''

export default function Chat() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const [activeChannelId, setActiveChannelId] = useState(sp.get('ch') || 'ch-umum')
  const [mobileShowThread, setMobileShowThread] = useState(false)
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [pollMode, setPollMode] = useState(false)
  const [pollQ, setPollQ] = useState('')
  const [pollOpts, setPollOpts] = useState(['', ''])
  const [replyTo, setReplyTo] = useState(null)
  const [pinned, setPinned] = useState(null)
  const [addChannelOpen, setAddChannelOpen] = useState(false)
  const [newChName, setNewChName] = useState('')
  const [newChTopic, setNewChTopic] = useState('')
  const [editingChId, setEditingChId] = useState(null)
  const [editChName, setEditChName] = useState('')
  const [editChTopic, setEditChTopic] = useState('')
  const [deleteChId, setDeleteChId] = useState(null)
  const [aksiTerbuka, setAksiTerbuka] = useState(null)
  const bottomRef = useRef(null)
  const refresh = () => setDb(loadDB())
  // C1-F1: saveDB bisa melempar QuotaExceededError bila lampiran menumpuk —
  // beri tahu pengguna, jangan biarkan handler mati diam-diam.
  const persist = next => { if (!saveDB(next)) showToast('Gagal menyimpan — penyimpanan browser penuh. Hapus lampiran atau pesan lama lalu coba lagi.'); setDb(next) }

  // C2-F4: siapa boleh menutup voting — pembuat (byId, bukan display name)
  // atau admin. Poll lama tanpa byId fallback ke perbandingan nama.
  const canClosePoll = p => (p.byId ? p.byId === user.id : p.by === user.name) || user.role === 'admin'

  // Ensure channels exist in DB for this team
  useEffect(() => {
    const next = { ...db }
    let changed = false
    DEFAULT_CHANNELS.forEach(dc => {
      if (!next.channels) next.channels = []
      if (!next.channels.find(c => c.id === dc.id && c.teamId === user.teamId)) {
        next.channels.push({ ...dc, teamId: user.teamId, unread: 0 })
        changed = true
      }
    })
    if (changed) persist(next)
  }, [db.channels, user.teamId])

  const channels = db.channels?.filter(c => c.teamId === user.teamId) || []
  const activeChannel = channels.find(c => c.id === activeChannelId) || { id: 'ch-umum', name: 'umum', topic: 'Kanal umum', type: 'channel' }
  // KS3-IDOR-3: pesan & voting difilter tim JUGA kanal — id kanal
  // (ch-umum) dipakai bersama antar tim, jadi filter kanal saja
  // membocorkan pesan tim lain. teamId sudah dicap saat kirim/buat.
  const teamMsgs = db.messages.filter(m => m.channelId === activeChannelId && m.teamId === user.teamId)
  const teamPolls = db.polls.filter(p => p.channelId === activeChannelId && p.teamId === user.teamId)

  useEffect(() => {
    // KS3-IDOR-3: tandai terbaca hanya pesan tim sendiri.
    const marked = { ...db, messages: db.messages.map(m => m.channelId === activeChannelId && m.teamId === user.teamId ? { ...m, readBy: [...new Set([...(m.readBy || []), user.id])] } : m) }
    saveDB(marked)
    const t = setInterval(refresh, 3000)
    return () => clearInterval(t)
    // eslint-disable-next-line
  }, [activeChannelId])

  useEffect(() => {
    const t = setInterval(refresh, 3000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [teamMsgs.length, teamPolls.length, activeChannelId])

  const send = e => {
    e.preventDefault()
    if (pollMode) {
      const opts = [...new Set(pollOpts.map(o => o.trim()).filter(Boolean))]
      if (!pollQ.trim() || opts.length < 2) return
      const poll = { id: 'p' + Date.now(), teamId: user.teamId, channelId: activeChannelId, q: pollQ, options: opts, votes: {}, by: user.name, byId: user.id, closed: false }
      const next = { ...db, polls: [...(db.polls || []), poll], messages: [...db.messages, { id:'m'+Date.now()+'p', teamId:user.teamId, channelId:activeChannelId, userId:user.id, name:user.name, role:'Anggota', text:'', pollId:poll.id, file:null, at:new Date().toISOString(), replyTo:null, reactions:[], readBy:[user.id] }] }
      logAct(next, { name: user.name, teamId: user.teamId }, 'membuat voting di kanal #' + namaKanal(activeChannel), 'vote')
      persist(next); setPollQ(''); setPollOpts(['', '']); setPollMode(false)
      return
    }
    if (!text.trim() && !file) return
    if (file && !isAllowedFile(file)) { showToast('Jenis file tidak diizinkan. Lampiran yang diterima: gambar (PNG/JPG/GIF/WebP), PDF, TXT, dan dokumen Office (DOC/DOCX/XLS/XLSX/PPT/PPTX).'); return }
    const base = { id: 'm' + Date.now(), teamId: user.teamId, channelId: activeChannelId, userId: user.id, name: user.name, role: 'Anggota', text: text.trim(), file: null, at: new Date().toISOString(), replyTo: replyTo ? (replyTo.name + ': ' + replyTo.text.slice(0, 80)) : null, reactions: [], readBy: [user.id] }
    const finish = next => { persist(next); setText(''); setFile(null); setReplyTo(null); if (document.getElementById('zk-file')) document.getElementById('zk-file').value = '' }
    if (file) {
      if (file.size > MAX_FILE) { showToast('File maksimal 500 KB (mode demo).'); return }
      const reader = new FileReader()
      reader.onload = () => finish({ ...db, messages: [...db.messages, { ...base, file: { name: file.name, type: file.type, size: file.size, data: reader.result } }] })
      reader.readAsDataURL(file)
    } else finish({ ...db, messages: [...db.messages, base] })
  }

  const votePoll = (pollId, optIdx) => {
    const p = (db.polls || []).find(x => x.id === pollId)
    if (!p || p.teamId !== user.teamId || p.closed) return
    persist({ ...db, polls: db.polls.map(x => x.id === pollId ? { ...x, votes: { ...x.votes, [user.id]: optIdx } } : x) })
  }
  // C2-F4: penutupan voting diotorisasi di dalam fungsi (bukan hanya saat
  // render) — pembuat (byId) atau admin; display name yang sama tidak cukup.
  const closePoll = pollId => {
    const p = (db.polls || []).find(x => x.id === pollId)
    if (!p || !canClosePoll(p)) return
    const next = { ...db, polls: db.polls.map(x => x.id === pollId ? { ...x, closed: true } : x) }
    logAct(next, { name: user.name, teamId: user.teamId }, 'menutup voting', 'lock'); persist(next)
  }
  const pinMsg = m => {
    // Pin hanya dalam kanal+tim ini: pin tim/kanal lain tidak ikut lepas.
    const next = { ...db, messages: db.messages.map(msg => (msg.channelId === m.channelId && msg.teamId === user.teamId) ? { ...msg, pinned: msg.id === m.id ? !msg.pinned : false } : msg) }
    persist(next)
    setPinned(pinned?.id === m.id ? null : m)
  }
  const toTask = m => {
    const t = { id: 't' + Date.now(), teamId: user.teamId, createdBy: user.id, title: m.text.slice(0, 80) || ('Lampiran dari ' + m.name), assignee: user.id, status: 'To Do', priority: 'Sedang', project: 'Operasional', pinned: true, deadline: isoLocalDate(), note: 'Dibuat dari pesan diskusi #' + namaKanal(activeChannel) + ': ' + m.text, subtasks: [] }
    const next = { ...db, tasks: [t, ...db.tasks] }
    logAct(next, { name: user.name, teamId: user.teamId }, 'mengubah pesan diskusi menjadi pengingat pekerjaan', 'bell-plus')
    persist(next); showToast('Pesan dijadikan tugas hari ini')
    nav('/tugas?open=' + t.id)
  }
  const time = iso => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  const pinnedMessageInChannel = teamMsgs.find(m => m.pinned)

  const addChannel = () => {
    if (!newChName.trim()) return
    const ch = { id: 'ch-' + Date.now(), type: 'channel', name: newChName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'), topic: newChTopic.trim() || 'Kanal diskusi baru', teamId: user.teamId, unread: 0 }
    const next = { ...db, channels: [...(db.channels || []), ch] }
    logAct(next, { name: user.name, teamId: user.teamId }, 'menambahkan kanal diskusi #' + ch.name, 'hash')
    persist(next)
    setNewChName(''); setNewChTopic(''); setAddChannelOpen(false)
    setActiveChannelId(ch.id)
  }
  // C2-F2: hapus kanal hanya admin (dicek DI DALAM fungsi, bukan hanya di
  // UI) + konfirmasi berisi nama kanal dan jumlah yang ikut hilang.
  const deleteChannel = id => {
    if (user.role !== 'admin') { showToast('Hanya admin tim yang bisa menghapus kanal.'); return }
    const ch = channels.find(c => c.id === id)
    if (!ch) return
    // KS3-IDOR-3: hitung & hapus hanya pesan/voting tim sendiri — id kanal
    // (ch-umum) dipakai bersama antar tim, hapus berdasar kanal saja akan
    // ikut menghapus pesan tim lain.
    const nMsg = db.messages.filter(m => m.channelId === id && m.teamId === user.teamId).length
    const nPoll = (db.polls || []).filter(p => p.channelId === id && p.teamId === user.teamId).length
    if (!window.confirm(`Hapus kanal #${namaKanal(ch)}? ${nMsg} pesan dan ${nPoll} voting di dalamnya akan ikut terhapus permanen.`)) return
    // KS4-CH-2: hapus baris kanal hanya milik tim sendiri — id kanal
    // (ch-umum) dipakai bersama antar tim; filter id saja menghapus
    // baris kanal tim lain (baris dibuat ulang otomatis saat tim itu
    // membuka Chat).
    const next = { ...db, channels: (db.channels || []).filter(c => !(c.id === id && c.teamId === user.teamId)), messages: db.messages.filter(m => !(m.channelId === id && m.teamId === user.teamId)), polls: (db.polls || []).filter(p => !(p.channelId === id && p.teamId === user.teamId)) }
    persist(next)
    if (activeChannelId === id) setActiveChannelId('ch-umum')
  }
  const startEditChannel = ch => { setEditingChId(ch.id); setEditChName(ch.name); setEditChTopic(ch.topic || '') }
  const saveEditChannel = () => {
    // KS4-CH-1: rename hanya baris kanal tim sendiri — id kanal (ch-umum)
    // dipakai bersama antar tim, rename berdasar id saja ikut mengubah
    // nama kanal tim lain.
    const next = { ...db, channels: (db.channels || []).map(c => c.id === editingChId && c.teamId === user.teamId ? { ...c, name: editChName.trim() || c.name, topic: editChTopic.trim() } : c) }
    persist(next)
    setEditingChId(null)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="rounded-xl border border-line bg-surface shadow-hairline overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 h-[72vh] min-h-[540px]">

          {/* Left Channels & DMs */}
          <div className={(mobileShowThread ? 'hidden md:flex' : 'flex') + ' md:col-span-4 lg:col-span-3 flex-col border-r border-line bg-subtle'}>
            <div className="p-4 border-b border-line flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink">Kanal diskusi</span>
              <button onClick={() => setAddChannelOpen(true)} title="Tambah kanal" className="rounded p-1 text-inksoft hover:bg-subtle transition-colors duration-200">
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-4">
              {addChannelOpen && (
                <div className="mx-2 mb-2 rounded-lg border border-line bg-surface p-3 space-y-2">
                  <input value={newChName} onChange={e => setNewChName(e.target.value)} placeholder="Nama kanal (opsional)…"
                    className="w-full rounded-md border border-line bg-canvas px-2 py-1.5 text-xs focus:border-lapangan outline-none" />
                  <input value={newChTopic} onChange={e => setNewChTopic(e.target.value)} placeholder="Deskripsi singkat…"
                    className="w-full rounded-md border border-line bg-canvas px-2 py-1.5 text-xs focus:border-lapangan outline-none" />
                  <div className="flex items-center gap-2">
                    <button onClick={addChannel} className="flex-1 rounded-md bg-ink text-surface text-xs font-medium py-1.5 hover:opacity-90 transition-colors duration-200">Simpan</button>
                    <button onClick={() => setAddChannelOpen(false)} className="flex-1 rounded-md border border-line text-inksoft text-xs font-medium py-1.5 hover:bg-subtle transition-colors duration-200">Batal</button>
                  </div>
                </div>
              )}

              <div className="space-y-0.5">
                <div className="px-3 py-1 text-xs font-semibold text-inksoft">Saluran kerja</div>
                {channels.filter(c => c.type === 'channel').map(ch => (
                  <div key={ch.id} className="relative group/ch">
                    <button onClick={() => { setActiveChannelId(ch.id); setMobileShowThread(true); setPinned(null); setReplyTo(null) }}
                      className={(activeChannelId === ch.id ? 'bg-surface text-ink font-semibold shadow-hairline border border-line' : 'text-inksoft hover:bg-subtle') + ' flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors duration-200'}>
                      <span className="flex items-center gap-2 truncate">
                        <Hash className="h-3.5 w-3.5 text-dim shrink-0" strokeWidth={1.5} />
                        <span className="truncate">{namaKanal(ch)}</span>
                      </span>
                      {ch.unread > 0 && <span className="rounded-full bg-ink px-1.5 py-0.2 font-mono text-xs text-surface">{ch.unread}</span>}
                    </button>
                    <div className="absolute right-1 top-1 hidden group-hover/ch:flex items-center gap-1">
                      <button onClick={e => { e.stopPropagation(); startEditChannel(ch) }} className="p-1 rounded hover:bg-subtle text-dim hover:text-ink transition-colors duration-200">
                        <Pencil className="h-3 w-3" strokeWidth={1.5} />
                      </button>
                      {user.role === 'admin' && (
                      <button onClick={e => { e.stopPropagation(); deleteChannel(ch.id) }} className="p-1 rounded hover:bg-subtle text-dim hover:text-lapangan transition-colors duration-200">
                        <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                      </button>
                      )}
                    </div>
                    {editingChId === ch.id && (
                      <div className="mt-1 ml-1 space-y-1.5">
                        <input value={editChName} onChange={e => setEditChName(e.target.value)} onKeyDown={e => e.key === 'Enter' && saveEditChannel()}
                          className="w-full rounded-md border border-line bg-surface px-2 py-1 text-xs focus:border-lapangan outline-none" autoFocus />
                        <input value={editChTopic} onChange={e => setEditChTopic(e.target.value)} onKeyDown={e => e.key === 'Enter' && saveEditChannel()}
                          className="w-full rounded-md border border-line bg-surface px-2 py-1 text-xs focus:border-lapangan outline-none" placeholder="Topik…" />
                        <button onClick={saveEditChannel} className="w-full rounded-md bg-ink text-surface text-xs font-medium py-1 hover:opacity-90">Simpan kanal</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-0.5">
                <div className="px-3 py-1 text-xs font-semibold text-inksoft">Pesan langsung</div>
                {channels.filter(c => c.type === 'dm').map(ch => (
                  <button key={ch.id} onClick={() => { setActiveChannelId(ch.id); setMobileShowThread(true); setPinned(null); setReplyTo(null) }}
                    className={(activeChannelId === ch.id ? 'bg-surface text-ink font-semibold shadow-hairline border border-line' : 'text-inksoft hover:bg-subtle') + ' flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors duration-200'}>
                    <span className="flex items-center gap-2 truncate">
                      <span className={(ch.online ? 'bg-green-700' : 'bg-hairline') + ' h-1.5 w-1.5 rounded-full shrink-0'} />
                      <span className="truncate">{namaKanal(ch)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Conversation Feed */}
          <div className={(mobileShowThread ? 'flex' : 'hidden md:flex') + ' md:col-span-8 lg:col-span-9 flex-col bg-surface min-h-[540px]'}>
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <button onClick={() => setMobileShowThread(false)} className="md:hidden rounded-lg p-1.5 text-inksoft hover:bg-subtle transition-colors duration-200">
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5 truncate">
                    {activeChannel.type === 'dm' ? <User className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} /> : <Hash className="h-3.5 w-3.5 text-inksoft" strokeWidth={1.5} />}
                    <span>{namaKanal(activeChannel)}</span>
                  </h2>
                  <p className="text-[13px] text-inksoft truncate">{activeChannel.topic}</p>
                </div>
              </div>

              <button onClick={() => setPollMode(true)}
                className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-inksoft hover:text-ink transition-colors duration-200">
                <Vote className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Sisipkan voting</span>
              </button>
            </div>

            {/* Pinned Message Strip */}
            {pinnedMessageInChannel && (
              <div className="flex items-center justify-between gap-2 border-b border-line bg-subtle px-4 py-2 text-xs text-inksoft">
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="h-3.5 w-3.5 text-inksoft shrink-0" strokeWidth={1.5} />
                  <span className="font-medium text-ink shrink-0">Disematkan:</span>
                  <span className="truncate">{pinnedMessageInChannel.text}</span>
                </div>
                <button onClick={() => pinMsg(pinnedMessageInChannel)} title="Lepas sematan" className="text-dim hover:text-ink">
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}

            {/* Messages */}
            <div ref={bottomRef} className="flex-1 overflow-y-auto p-4 space-y-4">
              {teamMsgs.length === 0 && teamPolls.length === 0 && (
                <div className="text-center py-16">
                  <div className="mx-auto w-16 h-16 rounded-full bg-subtle border border-line flex items-center justify-center mb-3">
                    <MessageCircle className="w-8 h-8 text-dim" strokeWidth={1} />
                  </div>
                  <p className="text-sm font-medium text-inksoft">Belum ada pesan di kanal ini.</p>
                  <p className="text-xs text-dim mt-1">Mulai percakapan atau buat voting tim</p>
                </div>
              )}

              {teamMsgs.map(m => {
                return (
                  <div key={m.id} className="group relative flex items-start gap-3 rounded-lg p-2 -mx-2 hover:bg-subtle transition-colors duration-200">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-subtle font-mono text-xs font-semibold text-ink">
                      {m.name?.charAt(0) || 'A'}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-ink">{m.name}</span>
                        <span className="font-mono text-xs text-dim">{time(m.at)}</span>
                      </div>

                      {m.replyTo && (
                        <div className="mt-1 mb-1.5 flex items-center gap-1.5 border-l-2 border-line pl-3 text-xs text-dim">
                          <CornerDownRight className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                          <span className="truncate">{m.replyTo}</span>
                        </div>
                      )}

                      <p className="mt-0.5 text-sm text-ink/90 leading-relaxed whitespace-pre-line">{m.text}</p>

                      {m.file && (
                        <a href={/^data:(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain|application\/(msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.ms-(excel|powerpoint)));base64,/.test(m.file.data||'') ? m.file.data : '#'} download={m.file.name} className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold border border-line bg-subtle hover:bg-canvas transition-colors duration-200">
                          <FileText className="w-4 h-4" strokeWidth={1.5} />
                          {m.file.name}
                          {m.file.size != null && <span className="font-normal text-dim">· {fmtSize(m.file.size)}</span>}
                        </a>
                      )}

                      {/* Embedded Poll */}
                      {teamPolls.find(p => p.channelId === activeChannelId && p.id === m.pollId) && (() => {
                        const poll = teamPolls.find(p => p.id === m.pollId)
                        const totalVotes = Object.keys(poll.votes || {}).length
                        return (
                          <div className="mt-2 w-full max-w-sm sm:max-w-md rounded-xl border border-line bg-subtle p-4">
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-inksoft">
                                <Vote className="h-3 w-3" strokeWidth={1.5} /> Voting keputusan
                              </span>
                              <span className="font-mono text-xs text-dim">{poll.closed ? 'Final' : 'Aktif'}</span>
                            </div>
                            <p className="text-xs font-semibold text-ink mb-2">{poll.q}</p>
                            <div className="space-y-1.5">
                              {poll.options.map((opt, i) => {
                                const count = Object.values(poll.votes || {}).filter(v => v === i).length
                                const pc = totalVotes ? Math.round(count / totalVotes * 100) : 0
                                const mine = poll.votes?.[user.id] === i
                                return (
                                  <button key={i} disabled={poll.closed} onClick={() => votePoll(poll.id, i)}
                                    className="relative w-full overflow-hidden rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs transition-colors duration-200 hover:border-dim/60 disabled:opacity-50">
                                    <div className="absolute inset-y-0 left-0 bg-ink/10 transition-[width] duration-300 ease-out" style={{ width: pc + '%' }} />
                                    <div className="relative flex items-center justify-between gap-2">
                                      <span className="flex items-center gap-1.5 font-medium text-ink">
                                        {mine && <span className="text-inksoft text-xs">✓</span>}
                                        <span>{opt}</span>
                                      </span>
                                      <span className="font-mono text-xs text-inksoft">{count} suara</span>
                                    </div>
                                  </button>
                                )
                              })}
                            </div>
                            {!poll.closed && canClosePoll(poll) && (
                              <div className="flex justify-end mt-2">
                                <button onClick={() => closePoll(poll.id)} className="text-xs font-medium text-dim hover:text-lapangan flex items-center gap-1">
                                  <Lock className="h-3 w-3" strokeWidth={1.5} /> Tutup voting
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      {/* Aksi pesan: tenang, muncul saat hover/fokus atau tombol titik tiga */}
                      <button onClick={() => setAksiTerbuka(aksiTerbuka === m.id ? null : m.id)}
                        aria-expanded={aksiTerbuka === m.id} aria-label="Aksi pesan" title="Aksi pesan"
                        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-md text-dim opacity-70 hover:bg-subtle hover:text-ink focus:opacity-100 transition-colors duration-200">
                        <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                      <div className={'mt-2 flex-wrap items-center gap-2 ' + (aksiTerbuka === m.id ? 'flex' : 'hidden group-hover:flex group-focus-within:flex')}>
                        <button onClick={() => { setAksiTerbuka(null); toTask(m) }}
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-xs font-medium text-inksoft hover:border-dim/50 hover:text-ink transition-colors duration-200">
                          <BellPlus className="h-3 w-3" strokeWidth={1.5} />
                          <span>Jadikan tugas</span>
                        </button>
                        <button onClick={() => { setAksiTerbuka(null); setReplyTo(m) }} className="text-xs text-dim hover:text-ink flex items-center gap-1">
                          <Reply className="h-3 w-3" strokeWidth={1.5} /> Balas
                        </button>
                        <button onClick={() => { setAksiTerbuka(null); pinMsg(m) }} className="text-xs text-dim hover:text-ink flex items-center gap-1">
                          <Pin className="h-3 w-3" strokeWidth={1.5} /> Sematkan
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Reply Banner */}
            {replyTo && (
              <div className="flex items-center justify-between border-t border-line bg-subtle px-4 py-1.5 text-xs text-inksoft">
                <span className="truncate">Membalas <strong className="text-ink">{replyTo.name}</strong>: <span className="opacity-70">{replyTo.text.slice(0, 40)}</span></span>
                <button onClick={() => setReplyTo(null)} className="text-dim hover:text-ink"><X className="h-3.5 w-3.5" strokeWidth={1.5} /></button>
              </div>
            )}

            {/* File terpilih (pratinjau sebelum kirim) */}
            {file && (
              <div className="flex items-center justify-between border-t border-line bg-subtle px-4 py-2 text-xs text-inksoft">
                <span className="flex items-center gap-2 truncate">
                  <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span className="truncate font-medium text-ink">{file.name}</span>
                  <span className="text-dim shrink-0">· {fmtSize(file.size)}</span>
                </span>
                <button type="button" title="Hapus lampiran" onClick={() => { setFile(null); if (document.getElementById('zk-file')) document.getElementById('zk-file').value = '' }} className="text-dim hover:text-ink shrink-0 ml-2"><X className="h-3.5 w-3.5" strokeWidth={1.5} /></button>
              </div>
            )}

            {/* Composer */}
            <form onSubmit={send} className="border-t border-line p-3 flex items-center gap-2">
              <button type="button" onClick={() => setPollMode(true)} title="Buat voting"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-dim hover:border-dim/60 hover:text-ink transition-colors duration-200">
                <Vote className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <label title="Kirim file" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-dim hover:border-dim/60 hover:text-ink cursor-pointer transition-colors duration-200">
                <FileText className="w-4 h-4" strokeWidth={1.5} />
                <input id="zk-file" type="file" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" className="hidden" onChange={e => setFile(e.target.files[0])} />
              </label>
              <input value={text} onChange={e => setText(e.target.value)}
                placeholder={'Tulis pesan di #' + namaKanal(activeChannel) + '…'}
                className="w-full rounded-lg border border-line bg-subtle px-4 py-2 text-xs sm:text-sm text-ink placeholder-dim focus:border-lapangan focus:bg-surface focus:outline-none transition-colors duration-200" />
              <button type="submit" className="flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-medium text-surface hover:opacity-90 transition-colors duration-200 shrink-0">
                <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Kirim</span>
              </button>
            </form>

            {/* Poll Composer */}
            {pollMode && (
              <div className="border-t border-line p-3 space-y-2 bg-subtle">
                <div className="flex items-center justify-between text-xs font-semibold text-inksoft">
                  <span>Buat voting di #{namaKanal(activeChannel)}</span>
                  <button onClick={() => setPollMode(false)} className="text-dim hover:text-ink">Batal</button>
                </div>
                <input value={pollQ} onChange={e => setPollQ(e.target.value)} placeholder="Pertanyaan untuk tim…"
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium focus:border-lapangan focus:outline-none" />
                {pollOpts.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs font-mono text-dim w-4 text-center">{i + 1}.</span>
                    <input value={o} onChange={e => setPollOpts(pollOpts.map((x, j) => j === i ? e.target.value : x))}
                      placeholder={'Pilihan ' + (i + 1)}
                      className="flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] focus:border-lapangan focus:outline-none" />
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setPollOpts([...pollOpts, ''])} className="text-xs font-medium text-inksoft hover:underline">+ Pilihan baru</button>
                  <button type="submit" onClick={send} className="ml-auto px-4 py-2 rounded-lg bg-ink text-surface text-xs font-semibold hover:opacity-90 transition-colors duration-200">Publikasikan</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
