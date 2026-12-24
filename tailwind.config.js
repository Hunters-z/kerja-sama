/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html','./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Ramp kertas hangat: zinc dihangatkan tipis ke arah kertas/buku catatan.
        bg:'hsl(var(--zk-canvas))', card:'hsl(var(--zk-surface))', card2:'hsl(var(--zk-subtle))', line:'hsl(var(--zk-line))',
        ink:'hsl(var(--zk-ink))', inksoft:'hsl(var(--zk-inksoft))', dim:'hsl(var(--zk-dim))',
        // Satu aksen lapangan (oranye keselamatan tua): aksi utama + tenggat hari ini/lewat.
        lapangan:{
          DEFAULT:'rgb(var(--zk-accent) / <alpha-value>)',
          dark:'rgb(var(--zk-accent-dark) / <alpha-value>)',
          soft:'rgb(var(--zk-accent-soft) / <alpha-value>)',
        },
        // Semantik diturunkan nadanya, hanya untuk makna status/galat.
        green:{DEFAULT:'rgb(var(--zk-green) / <alpha-value>)',soft:'rgb(var(--zk-green-soft) / <alpha-value>)'},
        gold:{DEFAULT:'rgb(var(--zk-gold) / <alpha-value>)',soft:'rgb(var(--zk-gold-soft) / <alpha-value>)'},
        amber:{DEFAULT:'rgb(var(--zk-gold) / <alpha-value>)',soft:'rgb(var(--zk-gold-soft) / <alpha-value>)'},
        red:{DEFAULT:'rgb(var(--zk-red) / <alpha-value>)',soft:'rgb(var(--zk-red-soft) / <alpha-value>)'},
        canvas:'hsl(var(--zk-canvas))', surface:'hsl(var(--zk-surface))', subtle:'hsl(var(--zk-subtle))', hairline:'hsl(var(--zk-line))',
        border:'hsl(var(--border))',
        input:'hsl(var(--input))',
        ring:'hsl(var(--ring))',
        background:'hsl(var(--background))',
        foreground:'hsl(var(--foreground))',
        primary:{ DEFAULT:'hsl(var(--primary))', foreground:'hsl(var(--primary-foreground))' },
        secondary:{ DEFAULT:'hsl(var(--secondary))', foreground:'hsl(var(--secondary-foreground))' },
        destructive:{ DEFAULT:'hsl(var(--destructive))', foreground:'hsl(var(--destructive-foreground))' },
        muted:{ DEFAULT:'hsl(var(--muted))', foreground:'hsl(var(--muted-foreground))' },
        accent:{ DEFAULT:'hsl(var(--accent))', foreground:'hsl(var(--accent-foreground))' },
        popover:{ DEFAULT:'hsl(var(--popover))', foreground:'hsl(var(--popover-foreground))' },
      },
      fontFamily: {
        sans:['"Figtree Variable"','Figtree','-apple-system','"Segoe UI"','sans-serif'],
        disp:['"Figtree Variable"','Figtree','-apple-system','sans-serif'],
        body:['"Figtree Variable"','Figtree','-apple-system','sans-serif'],
        mono:['"JetBrains Mono"','ui-monospace','monospace'],
      },
      boxShadow: {
        hairline:'0 1px 2px 0 rgba(32, 26, 23, 0.04)',
        float:'0 12px 32px -4px rgba(32, 26, 23, 0.10), 0 0 0 1px rgba(231, 224, 214, 0.9)',
        soft:'0 1px 2px 0 rgba(32, 26, 23, 0.04)',
        pop:'0 12px 32px -4px rgba(32,26,23,.14)',
      },
      borderRadius: { lg:'var(--radius)', md:'calc(var(--radius) - 2px)', sm:'calc(var(--radius) - 4px)' },
      // Motion premium: ease-out satu kurva, 200-300ms, panel tumbuh
      // dari skala 0,96 dengan asal di tombol pemicu (dialog/select
      // mengatur transform-origin-nya; modal flex memakai .dari-tombol
      // di index.css). Mati saat reduced-motion lewat aturan global.
      keyframes: {
        'overlay-in': { from:{opacity:0}, to:{opacity:1} },
        'content-in': { from:{opacity:0,transform:'translate(-50%,-50%) scale(.96)'}, to:{opacity:1,transform:'translate(-50%,-50%) scale(1)'} },
        'pop-in': { from:{opacity:0,transform:'scale(.96)'}, to:{opacity:1,transform:'scale(1)'} },
        'enter': { from:{opacity:0,transform:'translateY(8px)'}, to:{opacity:1,transform:'translateY(0)'} },
        'drawer-in': { from:{transform:'translateX(100%)'}, to:{transform:'translateX(0)'} },
      },
      animation: {
        'overlay-in':'overlay-in .2s cubic-bezier(0.22, 1, 0.36, 1)',
        'content-in':'content-in .25s cubic-bezier(0.22, 1, 0.36, 1)',
        'pop-in':'pop-in .2s cubic-bezier(0.22, 1, 0.36, 1)',
        'enter':'enter .28s cubic-bezier(0.22, 1, 0.36, 1)',
        'drawer-in':'drawer-in .28s cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}
