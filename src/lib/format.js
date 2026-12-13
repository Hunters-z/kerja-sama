// Format tampilan saja (data tetap ISO di penyimpanan).
const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']

// "2026-12-14" -> "14 Des" (tahun ditambah bila bukan tahun berjalan)
export function fmtDate(iso) {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso))
  if (!m) return String(iso)
  const [, y, mo, d] = m
  const base = `${Number(d)} ${BULAN[Number(mo) - 1] || mo}`
  return Number(y) === new Date().getFullYear() ? base : `${base} ${y}`
}

// Label tenggat relatif yang jujur: lewat / hari ini / besok / tanggal biasa.
export function fmtDeadline(iso) {
  if (!iso) return 'Tanpa tenggat'
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const due = new Date(String(iso).slice(0, 10) + 'T00:00:00')
  if (Number.isNaN(due.getTime())) return fmtDate(iso)
  const diff = Math.round((due - today) / 864e5)
  if (diff < 0) return `Lewat ${fmtDate(iso)}`
  if (diff === 0) return 'Hari ini'
  if (diff === 1) return 'Besok'
  return fmtDate(iso)
}
