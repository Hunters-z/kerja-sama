import { useState } from 'react'
import { Link } from 'react-router-dom'
import { loadDB, currentUser } from '@/lib/db.js'
import { roleLabel } from '@/lib/format.js'
import { isSupabaseMode } from '@/lib/supabase'
import { Card } from '@/components/ui/card.jsx'
import { ArrowRight, Fingerprint, Moon, Puzzle, Sun } from 'lucide-react'

// Pengaturan sederhana: profil yang sudah ada, tema yang sama dengan tombol
// di sidebar (zk_dark), dan jalan ke modul tim serta fingerprint. Tidak ada
// fitur baru di balik halaman ini.
export default function Settings() {
  const user = currentUser()
  const db = loadDB()
  const team = db.teams.find(t => t.id === user.teamId)
  const [dark, setDark] = useState(() => localStorage.getItem('zk_dark') === '1')

  const setTema = gelap => {
    setDark(gelap)
    localStorage.setItem('zk_dark', gelap ? '1' : '0')
    document.documentElement.classList.toggle('dark', gelap)
    window.dispatchEvent(new Event('zk-dark-changed'))
  }

  const baris = [
    ['Nama', user.name],
    ['Nama pengguna', '@' + user.username],
    ['Peran', roleLabel(user.role)],
    ['Tim', team?.name || '—'],
    ['ID tim', user.teamId],
    ['Penyimpanan', isSupabaseMode() ? 'Tersimpan di Supabase' : 'Tersimpan di perangkat ini'],
  ]

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Pengaturan</h1>
        <p className="mt-0.5 text-[13px] text-inksoft">Profil akun, tampilan, dan modul tim.</p>
      </div>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-ink mb-3">Profil</h2>
        <dl className="divide-y divide-line">
          {baris.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
              <dt className="text-inksoft">{k}</dt>
              <dd className={'text-right font-medium text-ink ' + (k === 'ID tim' ? 'font-mono' : '')}>{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-ink mb-1">Tampilan</h2>
        <p className="text-[13px] text-inksoft mb-3">Tema tersimpan di perangkat ini.</p>
        <div className="flex gap-2" role="group" aria-label="Tema">
          <button onClick={() => setTema(false)} aria-pressed={!dark}
            className={'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors duration-150 ' + (!dark ? 'border-ink bg-subtle text-ink' : 'border-line text-inksoft hover:text-ink')}>
            <Sun className="h-4 w-4" strokeWidth={1.5} />Terang
          </button>
          <button onClick={() => setTema(true)} aria-pressed={dark}
            className={'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors duration-150 ' + (dark ? 'border-ink bg-subtle text-ink' : 'border-line text-inksoft hover:text-ink')}>
            <Moon className="h-4 w-4" strokeWidth={1.5} />Gelap
          </button>
        </div>
      </Card>

      <Card className="divide-y divide-line">
        <Link to="/fitur" className="flex items-center gap-3 p-5 hover:bg-canvas transition-colors duration-150 rounded-t-xl">
          <Puzzle className="h-[18px] w-[18px] text-inksoft" strokeWidth={1.5} />
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Modul tim</span>
            <span className="block text-[13px] text-inksoft">Pengumuman, absen, inventori, pengeluaran, dan diskusi</span>
          </span>
          <ArrowRight className="h-4 w-4 text-dim" strokeWidth={1.5} />
        </Link>
        <Link to="/tim" className="flex items-center gap-3 p-5 hover:bg-canvas transition-colors duration-150 rounded-b-xl">
          <Fingerprint className="h-[18px] w-[18px] text-inksoft" strokeWidth={1.5} />
          <span className="flex-1">
            <span className="block text-sm font-semibold text-ink">Fingerprint dan anggota</span>
            <span className="block text-[13px] text-inksoft">Daftarkan fingerprint dan kelola anggota di halaman Tim</span>
          </span>
          <ArrowRight className="h-4 w-4 text-dim" strokeWidth={1.5} />
        </Link>
      </Card>
    </div>
  )
}
