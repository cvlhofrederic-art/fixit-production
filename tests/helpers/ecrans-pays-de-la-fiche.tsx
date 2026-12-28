// tests/helpers/ecrans-pays-de-la-fiche.tsx — écrans du tableau de bord dont les règles dépendent du pays de la société.
//
// Fiches d'essai et rendu commun des bancs « pays de la fiche ». Le pays passé à un écran est calculé comme dans
// app/(commun)/pro/dashboard/page.tsx (tests/components/pays-de-la-fiche-page.test.ts vérifie que la page le fait).
// Les simulations (base, réseau, langue) sont posées par chaque banc : vi.mock ne se partage pas.

import { act, cleanup, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

export type Langue = 'fr' | 'pt'

const FICHE_COMMUNE = { id: 'fiche-essai', user_id: 'compte-essai', company_name: 'Essai', slug: 'essai', categories: ['maconnerie'] }

/** Fiche d'une société portugaise, d'une société française, et fiche dont la langue n'est pas lue (identité de repli). */
export const FICHES = {
  portugaise: { ...FICHE_COMMUNE, language: 'pt', legal_form: 'Lda' } as unknown as Artisan,
  francaise: { ...FICHE_COMMUNE, language: 'fr', legal_form: 'SARL' } as unknown as Artisan,
  sansLangue: { ...FICHE_COMMUNE } as unknown as Artisan,
}

/** Pays que la page donne à ses écrans : la fiche d'une société ; rien pour l'artisan et les autres métiers. */
export const paysDonneParLaPage = (fiche: Artisan, orgRole: string, langue: Langue): Country | undefined =>
  orgRole === 'pro_societe' ? paysDeLaSociete(fiche, langue === 'pt') : undefined

/** Texte de la page, espaces insécables comprises, comme l'utilisateur le lit. */
export const texteEcran = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

/** Affiche un écran dans une langue et laisse finir ses lectures. */
export async function afficherEcran(ecran: ReactElement, langue: Langue) {
  cleanup()
  let vue!: ReturnType<typeof render>
  await act(async () => { vue = render(<LanguageProvider initialLocale={langue}>{ecran}</LanguageProvider>) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return vue
}
