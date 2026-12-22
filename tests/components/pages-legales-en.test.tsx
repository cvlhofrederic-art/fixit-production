// tests/components/pages-legales-en.test.tsx
//
// Pages légales anglaises : /en/terms/, /en/privacy/, /en/legal-notices/ et /en/cookie-policy/. Jusqu'en décembre 2026, elles
// affichaient 195 codes (« cgu.preamble.p1 »…) à la place du texte : locales/en.json portait d'autres noms de clés que ceux
// que ces pages lisent, et t() rend la clé quand elle manque.
// Le texte anglais traduit locales/pt.json (ces pages visent le Portugal). Une clé ajoutée à la page portugaise, un nombre
// (article, loi, date, délai) ou le nom de la société qui change d'un côté seulement font échouer le test : reporter la
// modification dans l'autre langue. Les lignes écrites en dur dans les pages (identité, siège) ne sont pas comparées.
// Vraie getServerTranslation et vrais dictionnaires ; seul next/headers est simulé.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// Langue du chemin, que le middleware transmet au rendu dans x-locale.
const chemin = vi.hoisted(() => ({ langue: 'en' }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ 'x-locale': chemin.langue }),
}))

// Clés demandées à t() par la page rendue.
const lues = vi.hoisted(() => new Set<string>())
vi.mock('@/lib/i18n/server', async (importOriginal) => {
  const { getServerTranslation } = await importOriginal<typeof import('@/lib/i18n/server')>()
  return {
    getServerTranslation: async (langue?: Parameters<typeof getServerTranslation>[0]) => {
      const { t, locale } = await getServerTranslation(langue)
      return { locale, t: (cle: string) => { lues.add(cle); return t(cle) } }
    },
  }
})

import TermsPage from '@/app/en/terms/page'
import PrivacyPage from '@/app/en/privacy/page'
import LegalNoticesPage from '@/app/en/legal-notices/page'
import CookiePolicyPage from '@/app/en/cookie-policy/page'
import TermosPage from '@/app/pt/termos/page'
import PrivacidadePage from '@/app/pt/privacidade/page'
import AvisosLegaisPage from '@/app/pt/avisos-legais/page'
import PoliticaCookiesPage from '@/app/pt/politica-cookies/page'
import { CHEMIN_PAGE_SUPPRESSION } from '@/lib/suppression-compte'
import en from '@/locales/en.json'
import pt from '@/locales/pt.json'

/** Textes d'un dictionnaire, par clé complète (« cgu.art1.title »). */
function textes(valeur: unknown, cle = ''): Array<[string, string]> {
  if (typeof valeur === 'string') return [[cle, valeur]]
  return Object.entries(valeur as Record<string, unknown>).flatMap(([k, v]) => textes(v, cle ? `${cle}.${k}` : k))
}
const anglais = new Map(textes(en))
const portugais = new Map(textes(pt))

async function rendre(Page: () => React.ReactElement | Promise<React.ReactElement>, langue = 'en') {
  chemin.langue = langue
  lues.clear()
  const page = await Page()
  // Politique commune à plusieurs langues : composant serveur asynchrone, que renderToStaticMarkup n'attend pas.
  const contenu = typeof page.type === 'function' ? await (page.type as () => Promise<React.ReactElement>)() : page
  return { html: renderToStaticMarkup(contenu), cles: [...lues] }
}

describe.each([
  ['/en/terms/', TermsPage, TermosPage, 'cgu'],
  ['/en/privacy/', PrivacyPage, PrivacidadePage, 'privacy'],
  ['/en/legal-notices/', LegalNoticesPage, AvisosLegaisPage, 'legal'],
  ['/en/cookie-policy/', CookiePolicyPage, PoliticaCookiesPage, 'cookies'],
] as const)('%s', (_chemin, Page, PagePortugaise, section) => {
  const clesDeLaSection = [...anglais.keys()].filter((cle) => cle.startsWith(`${section}.`))

  it('chaque clé lue a son texte dans locales/en.json, et la section n’a pas de texte que la page ne lit pas', async () => {
    const { cles } = await rendre(Page)
    expect(cles.filter((cle) => !anglais.get(cle)?.trim())).toEqual([])
    expect(clesDeLaSection.filter((cle) => !cles.includes(cle))).toEqual([])
  })

  it('la page rendue ne montre aucune clé brute', async () => {
    const { html, cles } = await rendre(Page)
    expect(cles.length).toBeGreaterThan(20)
    expect(cles.filter((cle) => html.includes(cle))).toEqual([])
  })

  it('lit toutes les clés que lit la page portugaise', async () => {
    const { cles } = await rendre(Page)
    const { cles: portugaises } = await rendre(PagePortugaise, 'pt')
    expect(portugaises.filter((cle) => !cles.includes(cle))).toEqual([])
  })

  it('mêmes nombres et même nom de société que le texte portugais', () => {
    const reperes = (texte = '') => texte.match(/\d+|VITFIX(?: CONSTRUÇÕES)?/g) ?? []
    for (const cle of clesDeLaSection) expect(reperes(anglais.get(cle)), cle).toEqual(reperes(portugais.get(cle)))
  })
})

// Décision D22 du 17/11/2026 (politique-confidentialite-d22.test.tsx) : aucun délégué n’est désigné, la politique de
// confidentialité nomme un contact.
it('/en/privacy/ : un contact pour les données, ni « DPO » ni « data protection officer »', async () => {
  const { html } = await rendre(PrivacyPage)
  expect(html).toContain('our contact for personal data')
  expect(html).not.toMatch(/\bDPO\b|[Dd]ata [Pp]rotection [Oo]fficer/)
})

it('/en/privacy/ : le lien de suppression du compte mène à la page portugaise, qui n’existe pas en anglais', async () => {
  const { html } = await rendre(PrivacyPage)
  expect(html).toContain(`<a href="${CHEMIN_PAGE_SUPPRESSION.pt}"`)
})
