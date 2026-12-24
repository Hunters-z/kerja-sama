// Tanggal lokal YYYY-MM-DD (BUKAN toISOString yang UTC: di WIB jam
// 00.00-06.59 tanggal UTC masih kemarin, tenggat "hari ini" jadi salah hari).
export function isoLocalDate(offsetDays = 0) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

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

// Timestamp riwayat ala catatan lapangan: "Hari ini 16.05", "Kemarin 09.12",
// selebihnya "14 Des 16.05" (tahun bila bukan tahun berjalan).
export function fmtTimestamp(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const jam = String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0')
  const hari = new Date(); hari.setHours(0, 0, 0, 0)
  const selisih = Math.round((hari - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5)
  if (selisih === 0) return 'Hari ini ' + jam
  if (selisih === 1) return 'Kemarin ' + jam
  // Tanggal lokal (bukan UTC dari toISOString) supaya cocok dengan jam lokal
  // di dekat tengah malam.
  const lokal = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  return fmtDate(lokal) + ' ' + jam
}

// Peran tersimpan sebagai admin/member; yang tampil selalu Bahasa Indonesia.
export function roleLabel(role) {
  return role === 'admin' ? 'Admin' : 'Anggota'
}
