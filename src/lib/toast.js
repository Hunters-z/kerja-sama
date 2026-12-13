// Pemberitahuan singkat di dalam aplikasi (pengganti alert() bawaan browser).
// Shell mendengarkan event ini dan menampilkan toast yang hilang sendiri.
export function showToast(message) {
  window.dispatchEvent(new CustomEvent('zk-toast', { detail: String(message) }))
}
