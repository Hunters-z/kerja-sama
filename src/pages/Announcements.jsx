import { useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Card } from '@/components/ui/card.jsx'
import { Megaphone } from 'lucide-react'

export default function Announcements() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [text, setText] = useState('')
  const teamAnn = db.announcements.filter(a=>a.teamId===user.teamId)
  const post = e => {
    e.preventDefault()
    if (user.role !== 'admin' || !text.trim()) return
    const next = {...db, announcements:[{id:'a'+Date.now(), teamId:user.teamId, by:user.name, text:text.trim(), at:new Date().toISOString()}, ...db.announcements]}
    saveDB(next); setDb(next); setText('')
  }
  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <h1 className="text-xl font-semibold text-ink mb-5">Pengumuman</h1>
      {user.role==='admin' && (
        <form onSubmit={post} className="card p-5 mb-4 flex gap-2">
          <Input required value={text} onChange={e=>setText(e.target.value)} placeholder="Tulis pengumuman untuk tim…" className="flex-1"/>
          <Button type="submit">Kirim</Button>
        </form>
      )}
      {teamAnn.length===0 && <p className="text-inksoft text-[13px]">Belum ada pengumuman.</p>}
      {teamAnn.map(a=>(
        <Card key={a.id} className="p-5 mb-3 flex gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-subtle text-inksoft"><Megaphone className="h-4 w-4" strokeWidth={1.5}/></span>
          <div><b className="text-sm">{a.by}</b> <span className="text-xs text-inksoft">· {new Date(a.at).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</span>
          <p className="text-sm mt-1">{a.text}</p></div>
        </Card>
      ))}
    </div>
  )
}
