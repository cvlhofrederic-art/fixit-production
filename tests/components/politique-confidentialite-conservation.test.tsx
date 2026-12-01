// tests/components/politique-confidentialite-conservation.test.tsx
//
// Durée de conservation de la politique de confidentialité (/fr/confidentialite/ et /pt/privacidade/,
// components/legal/PolitiqueConfidentialite.tsx), relecture adverse du 28/11/2026 : Google Play demande d'annoncer la
// conservation des données « for example, within your privacy policy » (answer/13327111). La section ne disait que
// « supprimées dans un délai de 30 jours ». Vérifié ici, en FR et en PT :
// - les exceptions de la page publique de suppression du compte, avec leurs durées : documents comptables, devis et
//   factures compris (10 ans), journal de sécurité (1 an) ;
// - un lien vers cette page, dans la langue de la politique, son titre pour texte.
// getServerTranslation simulé : t() lit les vrais fichiers de langue.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import { CHEMIN_PAGE_SUPPRESSION } from '@/lib/suppression-compte'

const langue = vi.hoisted(() => ({ courante: 'fr' as 'fr' | 'pt' }))

vi.mock('@/lib/i18n/server', async () => {
  const dictionnaires = { fr: (await import('@/locales/fr.json')).default, pt: (await import('@/locales/pt.json')).default }
  const lire = (cle: string): string => {
    let valeur: unknown = dictionnaires[langue.courante]
    for (const k of cle.split('.')) valeur = (valeur as Record<string, unknown>)?.[k]
    return typeof valeur === 'string' ? valeur : cle
  }
  return { getServerTranslation: async () => ({ t: lire, locale: langue.courante }) }
})

const { default: PolitiqueConfidentialite } = await import('@/components/legal/PolitiqueConfidentialite')
const { metadonneesSuppressionCompte } = await import('@/components/legal/SuppressionCompte')

const ATTENDU = {
  fr: { textes: fr, durees: ['10 ans', '1 an'], garde: ['les devis, les factures et les autres documents comptables', 'le journal de sécurité'] },
  pt: { textes: pt, durees: ['10 anos', '1 ano'], garde: ['os orçamentos, as faturas e os outros documentos contabilísticos', 'o registo de segurança'] },
} as const

/** Section « Durée de conservation » rendue, en HTML. */
async function sectionConservation(l: 'fr' | 'pt'): Promise<string> {
  langue.courante = l
  const html = renderToStaticMarkup(await PolitiqueConfidentialite())
  const titre = `<h2 class="text-xl font-bold text-gray-900 mb-3">${ATTENDU[l].textes.privacy.retention.title}</h2>`
  const debut = html.indexOf(titre)
  expect(debut, 'titre de la section').toBeGreaterThan(-1)
  return html.slice(debut, html.indexOf('</section>', debut))
}

describe.each(['fr', 'pt'] as const)('politique de confidentialité (%s) : durée de conservation', (l) => {
  const { textes, durees, garde } = ATTENDU[l]

  it('le délai de 30 jours, puis les exceptions et leurs durées', async () => {
    const section = await sectionConservation(l)
    expect(section).toContain(textes.privacy.retention.p1)
    expect(section).toContain(textes.privacy.retention.exceptions)
    for (const mention of [...durees, ...garde]) expect(textes.privacy.retention.exceptions, mention).toContain(mention)
  })

  it('un lien vers la page publique de suppression du compte de la même langue, son titre pour texte', async () => {
    const section = await sectionConservation(l)
    const titrePage = (metadonneesSuppressionCompte(l).title as { absolute: string }).absolute
    expect(textes.privacy.retention.lienSuppression).toBe(titrePage)
    expect(section).toContain(`<a href="${CHEMIN_PAGE_SUPPRESSION[l]}" class="font-semibold text-gray-900 underline">${titrePage}</a>.`)
  })
})
