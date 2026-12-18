// PT alias for /fr/a-propos - renders the same about page at a Portuguese URL
export { default } from '@/app/fr/a-propos/page'

import type { Metadata } from 'next'
import { concelhosDaGrelha } from '@/lib/seo/pt-meta'

// Phase 1 SEO PT : marque une fois (template du layout) ; pas d'`alternates` ici pour ne pas
// écraser la paire hreflang déclarée par app/pt/sobre/layout.tsx (fusion clé par clé de Next).
export const metadata: Metadata = {
  title: 'Sobre nós: profissionais de confiança em Portugal',
  description: `Conheça a VITFIX, a plataforma que liga particulares a profissionais de construção verificados em ${concelhosDaGrelha('curta')}.`,
}
