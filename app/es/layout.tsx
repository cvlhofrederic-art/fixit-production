import type { Metadata } from 'next'
import CoquilleRacine from '@/components/common/CoquilleRacine'
import { metadonneesRacine } from '@/lib/seo/metadonnees-racine'

// Layout racine des pages /es/ (pages investisseurs, chacune avec ses propres métadonnées) : locale fixée par le
// dossier, sans cookies() ni headers(), coquille commune (components/common/CoquilleRacine.tsx), métadonnées de
// l'ancien layout racine (lib/seo/metadonnees-racine.ts).
export const metadata: Metadata = {
  ...metadonneesRacine('es'),
  // Base des URL relatives (hreflang des pages Porto, lib/data/investor-pages-data.ts), comme app/fr et app/pt :
  // sans elle, Next publie des chemins (href="/en/plumber-porto/"), alors que Google demande des URL complètes.
  metadataBase: new URL('https://vitfix.io'),
}

export default function EsLayout({ children }: { children: React.ReactNode }) {
  return <CoquilleRacine locale="es">{children}</CoquilleRacine>
}
