import { useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Card } from '@/components/ui/card.jsx'

export default function Reports() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [form, setForm] = useState({title:'', body:''})
  const teamReports = db.reports.filter(r=>r.teamId===user.teamId)
  const add = e => {
    e.preventDefault()
    const next = {...db, reports:[{id:'r'+Date.now(), teamId:user.teamId, userId:user.id, ...form, at:new Date().toISOString()}, ...db.reports]}
    saveDB(next); setDb(next); setForm({title:'', body:''})
  }
  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-xl font-semibold text-ink dark:text-white mb-5">Laporan</h1>
      <form onSubmit={add} className="card p-5 mb-4">
        <h3 className="font-semibold text-sm mb-3">Tulis laporan lapangan</h3>
        <Input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Judul laporan" className="mb-2"/>
        <Textarea required value={form.body} onChange={e=>setForm({...form,body:e.target.value})} placeholder="Isi laporan: progress, kendala, hasil…" rows={4}/>
        <Button type="submit" className="mt-3">Kirim laporan</Button>
      </form>
      {teamReports.length===0 && <p className="text-inksoft text-[13px]">Belum ada laporan.</p>}
      {teamReports.map(r=>(
        <Card key={r.id} className="p-5 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-zinc-800 text-white grid place-items-center text-xs font-semibold">{db.users.find(u=>u.id===r.userId)?.name.slice(0,2).toUpperCase()}</div>
            <b className="text-sm">{r.title}</b>
            <span className="ml-auto text-xs text-inksoft">{new Date(r.at).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</span>
          </div>
          <p className="text-sm text-inksoft mt-2 whitespace-pre-wrap">{r.body}</p>
        </Card>
      ))}
    </div>
  )
}
