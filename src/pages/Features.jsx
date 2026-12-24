import { useState } from 'react'
import { loadDB, saveDB, currentUser } from '@/lib/db.js'
import { Button } from '@/components/ui/button.jsx'
import { Card } from '@/components/ui/card.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Megaphone, Clock, Package, Wallet, MessagesSquare } from 'lucide-react'

const CATALOG = [
  { key:'announcements', icon:Megaphone, name:'Pengumuman', desc:'Admin kirim pengumuman ke seluruh tim' },
  { key:'attendance', icon:Clock, name:'Absen hadir', desc:'Anggota absen masuk/pulang dengan waktu tercatat' },
  { key:'inventory', icon:Package, name:'Inventori lapangan', desc:'Catat peralatan & stok barang tim' },
  { key:'expenses', icon:Wallet, name:'Pengeluaran tim', desc:'Catat biaya operasional lapangan' },
  { key:'chat', icon:MessagesSquare, name:'Diskusi tim', desc:'Pesan, voting, dan kirim file dalam tim' },
]
export default function Features() {
  const [db, setDb] = useState(loadDB())
  const user = currentUser()
  const toggle = key => {
    if (user.role !== 'admin') return
    const next = {...db, features:{...db.features, [key]:!db.features[key]}}
    saveDB(next); setDb(next)
    window.dispatchEvent(new Event('zk-features-changed'))
  }
  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-xl font-semibold text-ink mb-1">Modul tim</h1>
      <p className="text-inksoft text-[13px] mb-5">{user.role==='admin' ? 'Aktifkan modul yang tim butuhkan, menu muncul otomatis.' : 'Modul aktif di tim Anda, dikelola admin.'}</p>
      <div className="grid md:grid-cols-2 gap-4">
        {CATALOG.map(f=>(
          <Card key={f.key} className="p-5 flex gap-4">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-subtle text-inksoft"><f.icon className="h-[18px] w-[18px]" strokeWidth={1.5}/></div>
            <div className="min-w-0">
              <b className="text-sm">{f.name}</b>
              <p className="text-[13px] text-inksoft mt-0.5">{f.desc}</p>
              <div className="mt-2">
                {user.role==='admin'
                  ? <Button onClick={()=>toggle(f.key)} size="sm" variant="ghost" aria-pressed={!!db.features[f.key]} title={db.features[f.key]?'Klik untuk menonaktifkan modul':'Klik untuk mengaktifkan modul'} className={'h-8 rounded-lg border px-3 text-xs font-medium '+(db.features[f.key]?'border-green/40 bg-green-soft text-green hover:bg-green-soft':'border-line bg-subtle text-inksoft hover:bg-card2')}>{db.features[f.key]?'Aktif':'Nonaktif'}</Button>
                  : <Badge variant={db.features[f.key]?'success':'secondary'}>{db.features[f.key]?'Aktif':'Nonaktif'}</Badge>}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
