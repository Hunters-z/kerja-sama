import { useEffect, useRef, useState } from 'react'
import { animate, motion, useReducedMotion } from 'framer-motion'

// Animasi pilihan paduka (18 Des 2026): angka statistik menghitung,
// skeleton berkilau saat memuat, kartu muncul bergantian (stagger).
// Semua ringan: satu helper bersama, tanpa paket baru (framer-motion
// sudah terpasang untuk transisi halaman), dan menghormati
// prefers-reduced-motion — angka langsung final, bilah tanpa gerak,
// kilau skeleton mati (CSS), stagger tinggal fade singkat lewat
// MotionConfig reducedMotion="user" di Shell.

const EASE = [0.22, 1, 0.36, 1]

// Angka menghitung dari nilai sebelumnya (0 saat pertama tampil) ke
// nilai baru. Pembaca layar mendengar nilai final, bukan hitungannya.
export function AngkaMenghitung({ value = 0, suffix = '', className = '' }) {
  const kurangiGerak = useReducedMotion()
  const tujuan = Number.isFinite(Number(value)) ? Number(value) : 0
  const [tampil, setTampil] = useState(0)
  const sebelumnya = useRef(0)

  useEffect(() => {
    if (kurangiGerak) {
      sebelumnya.current = tujuan
      setTampil(tujuan)
      return undefined
    }
    const dari = sebelumnya.current
    if (dari === tujuan) {
      setTampil(tujuan)
      return undefined
    }
    const kontrol = animate(dari, tujuan, {
      duration: 0.65,
      ease: EASE,
      onUpdate: v => setTampil(Math.round(v)),
      onComplete: () => { sebelumnya.current = tujuan },
    })
    return () => { kontrol.stop(); sebelumnya.current = tujuan }
  }, [tujuan, kurangiGerak])

  return (
    <span className={'tabular-nums ' + className} aria-label={tujuan + suffix}>
      <span aria-hidden="true">{tampil}{suffix}</span>
    </span>
  )
}

// Bilah progres yang mengisi mengikuti angka menghitung.
export function BilahProgres({ value = 0, className = 'bg-ink' }) {
  const kurangiGerak = useReducedMotion()
  const persen = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <motion.div
      className={'h-full rounded-full ' + className}
      initial={{ width: kurangiGerak ? persen + '%' : '0%' }}
      animate={{ width: persen + '%' }}
      transition={{ duration: kurangiGerak ? 0 : 0.65, ease: EASE }}
    />
  )
}

// Stagger: pasang wadahBergantian di induk (initial="hidden"
// animate="show") dan itemBergantian di tiap kartu/baris anaknya.
// Jeda dibatasi lewat staggerChildren kecil (45ms) agar daftar
// panjang tidak terasa lambat; transform mati saat reduced motion.
export const wadahBergantian = {
  hidden: {},
  show: { transition: { staggerChildren: 0.045, delayChildren: 0.02 } },
}
export const itemBergantian = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } },
}

// Satu balok skeleton berkilau (kilau CSS .skeleton-shimmer di index.css).
export function BalokSkeleton({ className = '' }) {
  return <div aria-hidden="true" className={'skeleton-shimmer rounded-md ' + className} />
}

// Skeleton papan tim (Dashboard) selama data dimuat — bentuknya
// meniru susunan aslinya: kepala halaman, papan fokus + statistik,
// lalu baris pengingat. Teks status tetap terbaca pembaca layar.
export function PapanSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-10 sm:px-6 lg:px-8 space-y-6" aria-busy="true">
      <p role="status" className="text-sm text-dim">Memuat papan tim…</p>
      <div className="space-y-2">
        <BalokSkeleton className="h-3 w-40" />
        <BalokSkeleton className="h-7 w-52" />
        <BalokSkeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="rounded-xl border border-line bg-surface p-5 shadow-hairline">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <BalokSkeleton className="h-3 w-24" />
            <BalokSkeleton className="h-6 w-4/5" />
            <BalokSkeleton className="h-4 w-3/5" />
            <BalokSkeleton className="h-4 w-2/5" />
          </div>
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <BalokSkeleton className="h-3 w-20" />
              <BalokSkeleton className="h-8 w-16" />
            </div>
            <BalokSkeleton className="h-1.5 w-full rounded-full" />
            <BalokSkeleton className="h-4 w-full" />
            <BalokSkeleton className="h-4 w-5/6" />
            <BalokSkeleton className="h-4 w-4/6" />
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-line bg-surface shadow-hairline">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 last:border-b-0">
            <div className="min-w-0 flex-1 space-y-2">
              <BalokSkeleton className="h-4 w-3/5" />
              <BalokSkeleton className="h-3 w-2/5" />
            </div>
            <BalokSkeleton className="h-5 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  )
}
