// Satu rumus progres untuk seluruh aplikasi (sidebar, dashboard, proyek):
// persen tugas dari status/langkahnya, lalu rata-rata semua tugas tim.
// Jadi angka di sidebar dan dashboard tidak pernah beda rumus lagi.
export function taskPct(t) {
  if (!t) return 0
  if (t.status === 'Done') return 100
  if (t.subtasks?.length) return Math.round(t.subtasks.filter(s => s.done).length / t.subtasks.length * 100)
  if (t.status === 'Review') return 75
  if (t.status === 'On Progress') return 40
  return 0
}
export function teamPct(tasks) {
  if (!tasks?.length) return 0
  return Math.round(tasks.reduce((a, t) => a + taskPct(t), 0) / tasks.length)
}
export const PROGRES_JELAS = 'Rata-rata progres tiap tugas, termasuk langkah di dalamnya'
