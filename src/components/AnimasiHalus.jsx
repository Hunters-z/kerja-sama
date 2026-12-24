import { useEffect } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

// GSAP + Lenis (24 Des 2026, diselaraskan motion premium): reveal
// 300ms ease-out (power3.out), scroll halus di area konten Shell
// (<main> yang scroll internal, bukan jendela) dan reveal sekali
// jalan untuk elemen [data-reveal]. Motion (paket `motion`) tetap
// menangani transisi halaman/stagger/angka di animasi.jsx.
// Semua mati total saat prefers-reduced-motion: scroll native dan
// elemen langsung tampil apa adanya, tanpa gaya inline tersisa.

gsap.registerPlugin(ScrollTrigger)
// Reveal hanya hiasan: sesudah jeda frame panjang (tab disembunyikan,
// perangkat sibuk) selesaikan sesuai jadwal, jangan tertinggal
// semi-transparan karena lag smoothing bawaan GSAP.
gsap.ticker.lagSmoothing(0)

const kurangiGerak = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Lenis pada <main> Shell: wrapper = elemen main (ref), content =
// anak pertamanya (wadah transisi halaman). Dibuat ulang tiap
// pathname karena wadah halaman diganti React (key=pathname);
// posisi scroll dikembalikan ke atas seperti pindah halaman biasa.
// Elemen ber-atribut data-lenis-prevent (mis. modal/dropdown yang
// scroll sendiri) tidak ikut dihaluskan.
export function useScrollHalus(refMain, pathname) {
  useEffect(() => {
    const wrapper = refMain.current
    const content = wrapper?.firstElementChild
    if (!wrapper || !content || kurangiGerak()) return undefined
    wrapper.scrollTop = 0
    const lenis = new Lenis({
      wrapper,
      content,
      autoRaf: true,
      lerp: 0.1,
      prevent: node => Boolean(node.closest?.('[data-lenis-prevent]')),
    })
    lenis.on('scroll', ScrollTrigger.update)
    return () => lenis.destroy()
  }, [refMain, pathname])

  // Reveal GSAP: [data-reveal] muncul (fade + naik sedikit) sekali
  // saat masuk area pandang <main>. Dipasang ulang tiap pathname;
  // MutationObserver menangkap elemen yang baru tampil sesudah data
  // selesai dimuat (mis. kepala Dashboard sesudah skeleton).
  useEffect(() => {
    const wrapper = refMain.current
    if (!wrapper || kurangiGerak()) return undefined
    const tween = []
    const pasang = () => {
      wrapper
        .querySelectorAll('[data-reveal]:not([data-reveal-siap])')
        .forEach(el => {
          el.setAttribute('data-reveal-siap', '')
          tween.push({ el, t: gsap.fromTo(el,
            { opacity: 0, y: 12 },
            {
              opacity: 1, y: 0, duration: 0.3, ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: {
                trigger: el, scroller: wrapper, start: 'top 92%', once: true,
              },
            }) })
        })
    }
    pasang()
    const pengamat = new MutationObserver(pasang)
    pengamat.observe(wrapper, { childList: true, subtree: true })
    ScrollTrigger.refresh()
    return () => {
      pengamat.disconnect()
      tween.forEach(({ el, t }) => {
        t.scrollTrigger?.kill(); t.kill()
        // Jangan pernah tinggalkan elemen semi-transparan bila tween
        // dibatalkan di tengah jalan (pindah halaman/effect ulang).
        gsap.set(el, { clearProps: 'transform,opacity' })
        el.removeAttribute('data-reveal-siap')
      })
    }
  }, [refMain, pathname])
}
