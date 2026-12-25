// Lapisan workspace ala Obsidian/Notion untuk Kerja Sama.
// Murni fungsi (tanpa DOM/localStorage) agar bisa dites di Node:
// tautan [[Judul]] / [[Judul|alias]], graf halaman, backlink,
// dan pencarian menyeluruh satu tim.

const norm = s => String(s || '').trim().toLowerCase()

/** Ambil semua tautan [[Judul]] / [[Judul|alias]] dari teks. */
export function parseLinks(text) {
  const out = []
  const seen = new Set()
  const re = /\[\[([^\[\]|]+)(?:\|([^\[\]]+))?\]\]/g
  let m
  while ((m = re.exec(String(text || '')))) {
    const title = m[1].trim()
    if (!title) continue
    const key = norm(title)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ title, alias: (m[2] || '').trim() || title })
  }
  return out
}

/** Teks isi satu dokumen (semua blok) untuk parsing tautan + pencarian. */
export function docText(doc) {
  return (doc?.blocks || []).map(b => b?.content || '').join('\n')
}

/** Tautan keluar dari satu dokumen. */
export function outgoingLinks(doc) {
  return parseLinks(docText(doc))
}

/**
 * Graf halaman: node = dokumen tim + halaman tujuan yang belum dibuat
 * (missing:true, ala Obsidian — ketuk untuk membuat halamannya).
 * Edge dari tautan [[...]] di isi blok. Tautan ke diri sendiri diabaikan.
 */
export function buildGraph(docs) {
  const list = Array.isArray(docs) ? docs : []
  const byTitle = new Map(); for (const d of list) { const k = norm(d.title); if (k && !byTitle.has(k)) byTitle.set(k, d) }
  const nodes = list.map(d => ({ id: d.id, title: d.title || 'Tanpa judul', missing: false }))
  const nodeIds = new Set(nodes.map(n => n.id))
  const edges = []
  const edgeSeen = new Set()
  for (const d of list) {
    for (const link of outgoingLinks(d)) {
      const target = byTitle.get(norm(link.title))
      const targetId = target ? target.id : 'missing:' + norm(link.title)
      if (targetId === d.id) continue
      if (!target && !nodeIds.has(targetId)) {
        nodes.push({ id: targetId, title: link.title, missing: true })
        nodeIds.add(targetId)
      }
      const key = d.id + '->' + targetId
      if (edgeSeen.has(key)) continue
      edgeSeen.add(key)
      edges.push({ from: d.id, to: targetId })
    }
  }
  return { nodes, edges }
}

/** Dokumen lain yang menaut ke judul dokumen ini (backlink / linked mentions). */
export function backlinks(docs, doc) {
  if (!doc) return []
  const key = norm(doc.title)
  return (docs || []).filter(d => d.id !== doc.id &&
    outgoingLinks(d).some(l => norm(l.title) === key))
}

const includes = (hay, q) => norm(hay).includes(q)
const snippet = (text, q) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  const i = norm(s).indexOf(q)
  if (i < 0) return s.slice(0, 90)
  const start = Math.max(0, i - 30)
  return (start ? '…' : '') + s.slice(start, i + q.length + 50)
}

/**
 * Cari semua isi workspace satu tim: tugas, halaman/dokumen (judul + isi
 * blok), proyek, voting, diskusi, pengumuman, laporan, snippet, anggota.
 * Semua difilter teamId — hasil tim lain tidak pernah ikut.
 * Mengembalikan [{kind, label, sub, to}] terurut per jenis.
 */
export function searchAll(db, teamId, query, limitPerKind = 5) {
  const q = norm(query)
  if (!q || !db || !teamId) return []
  const out = []
  const mine = arr => (Array.isArray(arr) ? arr : []).filter(x => x && x.teamId === teamId)
  const push = (kind, items) => items.slice(0, limitPerKind).forEach(it => out.push({ kind, ...it }))

  push('Tugas', mine(db.tasks)
    .filter(t => includes(t.title, q) || includes(t.note, q) || includes(t.project, q))
    .map(t => ({ label: t.title || 'Tanpa judul', sub: (t.project || 'Operasional') + (t.deadline ? ' · ' + t.deadline : ''), to: '/tugas?open=' + t.id })))
  push('Halaman', mine(db.docs)
    .filter(d => includes(d.title, q) || includes(d.category, q) || includes(docText(d), q))
    .map(d => ({ label: d.title || 'Tanpa judul', sub: snippet(docText(d), q) || d.category || '', to: '/dokumen?id=' + d.id })))
  push('Proyek', mine(db.projects)
    .filter(p => includes(p.name, q) || includes(p.description, q))
    .map(p => ({ label: p.name || 'Tanpa nama', sub: p.deadline || '', to: '/proyek' })))
  push('Voting', mine(db.polls)
    .filter(p => includes(p.q || p.title || p.question, q))
    .map(p => ({ label: p.q || p.title || p.question || 'Voting', sub: (p.locked || p.closed) ? 'Sudah dikunci' : 'Masih terbuka', to: '/voting?open=' + p.id })))
  if (db.features?.chat !== false) push('Diskusi', mine(db.messages)
    .filter(m => includes(m.text, q))
    .map(m => ({ label: snippet(m.text, q), sub: m.name || m.authorName || m.by || '', to: '/chat?ch=' + encodeURIComponent(m.channelId || 'umum') })))
  if (db.features?.announcements !== false) push('Pengumuman', mine(db.announcements)
    .filter(a => includes(a.text, q))
    .map(a => ({ label: snippet(a.text, q), sub: a.by || '', to: '/pengumuman' })))
  push('Laporan', mine(db.reports)
    .filter(r => includes(r.title, q) || includes(r.body, q))
    .map(r => ({ label: r.title || 'Laporan', sub: snippet(r.body, q), to: '/laporan' })))
  push('Snippet', mine(db.snippets)
    .filter(s => includes(s.title, q) || includes(s.text, q) || includes(s.content, q))
    .map(s => ({ label: s.title || snippet(s.text || s.content, q), sub: 'Catatan tempel', to: '/lainnya?tab=snippets' })))
  push('Anggota', (Array.isArray(db.users) ? db.users : [])
    .filter(u => u && u.teamId === teamId && (includes(u.name, q) || includes(u.username, q)))
    .map(u => ({ label: u.name || u.username, sub: '@' + (u.username || ''), to: '/tim' })))
  return out
}
