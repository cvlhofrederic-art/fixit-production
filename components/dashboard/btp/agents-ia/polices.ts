/**
 * Polices du dashboard syndic v54 (Manrope, Cormorant Garamond, JetBrains Mono : public/fonts/syndic-v54/) pour les
 * pages agents IA du BTP, avec les mêmes variables CSS que components/syndic-dashboard/v54/tokens/fonts.ts, que
 * fonts.css relie aux --v54-font-*.
 *
 * Sans préchargement : importées par le tableau de bord pro, artisan compris, les polices v54 préchargées l'auraient
 * été sur chaque ouverture du tableau de bord. Elles ne se téléchargent qu'à l'affichage d'une page agent.
 */
import localFont from 'next/font/local'

const manrope = localFont({
  src: '../../../../public/fonts/syndic-v54/manrope.woff2',
  weight: '200 800',
  style: 'normal',
  variable: '--font-manrope',
  display: 'swap',
  preload: false,
  fallback: ['system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
})

const cormorant = localFont({
  src: [
    { path: '../../../../public/fonts/syndic-v54/cormorant-garamond.woff2', weight: '300 700', style: 'normal' },
    { path: '../../../../public/fonts/syndic-v54/cormorant-garamond-italic.woff2', weight: '300 700', style: 'italic' },
  ],
  variable: '--font-cormorant',
  display: 'swap',
  preload: false,
  fallback: ['Times New Roman', 'Georgia', 'serif'],
})

const jetbrainsMono = localFont({
  src: '../../../../public/fonts/syndic-v54/jetbrains-mono.woff2',
  weight: '100 800',
  style: 'normal',
  variable: '--font-jetbrains-mono',
  display: 'swap',
  preload: false,
  fallback: ['Courier New', 'ui-monospace', 'SFMono-Regular', 'monospace'],
})

/** Classes des trois variables, à poser sur le conteneur #syndic-dashboard-v54 de la page agent. */
export const policesAgentsBtp = `${manrope.variable} ${cormorant.variable} ${jetbrainsMono.variable}`
