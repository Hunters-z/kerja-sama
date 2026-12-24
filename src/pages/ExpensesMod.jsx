import { useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Card } from '@/components/ui/card.jsx'

export default function ExpensesMod() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const [form, setForm] = useState({desc:'', amount:''})
  const items = db.expenses.filter(x=>x.teamId===user.teamId)
  const total = items.reduce((s,x)=>s+(+x.amount||0),0)
  const add = e => {
    e.preventDefault()
    if (!form.desc.trim() || !Number.isFinite(+form.amount) || +form.amount <= 0) return
    const next = {...db, expenses:[{id:'x'+Date.now(), teamId:user.teamId, userId:user.id, desc:form.desc.trim(), amount:+form.amount, at:new Date().toISOString()}, ...db.expenses]}
    saveDB(next); setDb(next); setForm({desc:'', amount:''})
  }
  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <h1 className="text-xl font-semibold text-ink mb-5">Pengeluaran tim</h1>
      <form onSubmit={add} className="card p-5 mb-4 flex flex-wrap gap-2 items-end">
        <div className="flex flex-col gap-1"><Label>Keterangan</Label>
          <Input required value={form.desc} onChange={e=>setForm({...form,desc:e.target.value})} className="w-56" placeholder="mis. BBM survey"/></div>
        <div className="flex flex-col gap-1"><Label>Jumlah (Rp)</Label>
          <Input required type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} className="w-32"/></div>
        <Button type="submit">Catat</Button>
      </form>
      <Card className="p-5">
        <div className="flex justify-between font-semibold mb-2"><span>Total</span><span className="font-mono text-ink">{new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(total)}</span></div>
        {items.map(x=>(
          <div key={x.id} className="flex gap-2 py-2 text-sm border-b border-line last:border-0">
            <b>{x.desc}</b><span className="text-xs text-inksoft">{db.users.find(u=>u.id===x.userId)?.name}</span>
            <span className="ml-auto font-mono font-medium">{new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(x.amount)}</span>
          </div>
        ))}
        {items.length===0 && <p className="text-inksoft text-[13px]">Belum ada pengeluaran.</p>}
      </Card>
    </div>
  )
}
