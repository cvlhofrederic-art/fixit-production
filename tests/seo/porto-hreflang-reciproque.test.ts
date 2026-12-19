// tests/seo/porto-hreflang-reciproque.test.ts
//
// hreflang des pages Porto en anglais, français, néerlandais et espagnol (sitemap 3). Les douze pages FR, NL et ES
// (lib/data/investor-pages-data.ts, hreflangAlternates) déclarent en vers quatre pages anglaises (plumber,
// electrician, property-maintenance, apartment-renovation), qui ne leur rendaient pas ce hreflang : Google ignore une
// annotation sans retour. Ces quatre pages déclarent désormais fr, nl et es vers les pages qui les déclarent, et
// seulement elles. La page d'urgence anglaise ne déclare plus pt (/pt/urgencia/ ne déclare aucun hreflang) ni fr
// (/fr/urgence/ porte sur la France et ne la déclare pas) ; en et x-default sur elle-même restent.
// Les pages NL et ES écrivent des chemins relatifs : leurs layouts ont désormais, comme FR et PT, la base
// https://vitfix.io, sans laquelle Next publiait href="/en/plumber-porto/" au lieu d'une URL complète. /fr/urgence/
// (Marseille) ne déclare plus pt vers /pt/urgencia/ (Portugal), qui ne lui renvoie aucun hreflang.

import { describe, it, expect } from 'vitest'
import type { Metadata } from 'next'

import { generateMetadata as metadonneesEn } from '@/app/en/[slug]/page'
import { metadata as metadonneesUrgence } from '@/app/en/emergency-home-repair-porto/page'
import { metadata as urgenceFr } from '@/app/fr/urgence/page'
import { metadata as urgenciaPt } from '@/app/pt/urgencia/page'
import { generateMetadata as metadonneesNl } from '@/app/nl/[slug]/page'
import { generateMetadata as metadonneesEs } from '@/app/es/[slug]/page'
import { metadata as plombierFr } from '@/app/fr/plombier-porto/page'
import { metadata as electricienFr } from '@/app/fr/electricien-porto/page'
import { metadata as entretienFr } from '@/app/fr/entretien-appartement-porto/page'
import { metadata as travauxFr } from '@/app/fr/travaux-appartement-porto/page'
import { getAllEnServiceSlugs } from '@/lib/data/en-services-data'
import { getAllInvestorSlugs } from '@/lib/data/investor-pages-data'

// Les pages FR, NL et ES écrivent des chemins, les pages anglaises des URL absolues : on compare les chemins.
const chemin = (url: unknown) => String(url).replace(/^https:\/\/vitfix\.io\//, '/')

// Pages Porto du sitemap 3 : chemin canonique -> hreflang déclarés (langue -> chemin).
async function pagesPorto(): Promise<Map<string, Record<string, string>>> {
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
  const metadonnees: Metadata[] = [
    ...(await Promise.all(getAllEnServiceSlugs().map((slug) => metadonneesEn(params(slug))))),
    metadonneesUrgence,
    ...(await Promise.all(getAllInvestorSlugs('nl').map((slug) => metadonneesNl(params(slug))))),
    ...(await Promise.all(getAllInvestorSlugs('es').map((slug) => metadonneesEs(params(slug))))),
    plombierFr, electricienFr, entretienFr, travauxFr,
  ]
  return new Map(
    metadonnees.map((m) => [
      chemin(m.alternates?.canonical),
      Object.fromEntries(Object.entries(m.alternates?.languages ?? {}).map(([langue, url]) => [langue, chemin(url)])),
    ]),
  )
}

describe('hreflang des pages Porto EN, FR, NL et ES : réciprocité', () => {
  it('chaque hreflang vers une autre page est rendu : la page visée est une page Porto qui déclare la page d’origine en retour', async () => {
    const pages = await pagesPorto()
    expect(pages.size).toBe(22)
    const sansRetour: string[] = []
    for (const [origine, langues] of pages) {
      const langueOrigine = Object.keys(langues).find((l) => l !== 'x-default' && langues[l] === origine)
      for (const [langue, cible] of Object.entries(langues)) {
        if (langue === 'x-default' || cible === origine) continue
        if (!langueOrigine || pages.get(cible)?.[langueOrigine] !== origine) sansRetour.push(`${origine} -> ${langue} ${cible}`)
      }
    }
    expect(sansRetour).toEqual([])
  })

  it('les quatre pages anglaises du groupe déclarent fr, nl et es vers leurs équivalents, en URL absolues, et rien d’autre', async () => {
    // Valeurs brutes, sans passer par chemin() : la page anglaise n'a pas de metadataBase, ses URL doivent être absolues.
    const langues = async (slug: string) => (await metadonneesEn({ params: Promise.resolve({ slug }) })).alternates?.languages
    const absolue = (p: string) => `https://vitfix.io${p}`
    expect({
      'plumber-porto': await langues('plumber-porto'),
      'electrician-porto': await langues('electrician-porto'),
      'property-maintenance-porto': await langues('property-maintenance-porto'),
      'apartment-renovation-porto': await langues('apartment-renovation-porto'),
    }).toEqual({
      'plumber-porto': { en: absolue('/en/plumber-porto/'), fr: absolue('/fr/plombier-porto/'), nl: absolue('/nl/loodgieter-porto/'), es: absolue('/es/fontanero-oporto/') },
      'electrician-porto': { en: absolue('/en/electrician-porto/'), fr: absolue('/fr/electricien-porto/'), nl: absolue('/nl/elektricien-porto/'), es: absolue('/es/electricista-oporto/') },
      'property-maintenance-porto': { en: absolue('/en/property-maintenance-porto/'), fr: absolue('/fr/entretien-appartement-porto/'), nl: absolue('/nl/appartement-onderhoud-porto/'), es: absolue('/es/mantenimiento-apartamento-oporto/') },
      'apartment-renovation-porto': { en: absolue('/en/apartment-renovation-porto/'), fr: absolue('/fr/travaux-appartement-porto/'), nl: absolue('/nl/appartement-renovatie-porto/'), es: absolue('/es/reformas-apartamento-oporto/') },
    })
  })

  it('page d’urgence anglaise : ni pt ni fr, seulement en et x-default sur elle-même', () => {
    const url = 'https://vitfix.io/en/emergency-home-repair-porto/'
    expect(metadonneesUrgence.alternates).toEqual({ canonical: url, languages: { en: url, 'x-default': url } })
  })

  it('layouts NL et ES avec metadataBase https://vitfix.io, comme FR et PT : base des hreflang relatifs des pages Porto', async () => {
    const bases = {
      fr: (await import('@/app/fr/layout')).metadata.metadataBase,
      pt: (await import('@/app/pt/layout')).metadata.metadataBase,
      nl: (await import('@/app/nl/layout')).metadata.metadataBase,
      es: (await import('@/app/es/layout')).metadata.metadataBase,
    }
    expect(Object.fromEntries(Object.entries(bases).map(([langue, base]) => [langue, String(base)]))).toEqual({
      fr: 'https://vitfix.io/',
      pt: 'https://vitfix.io/',
      nl: 'https://vitfix.io/',
      es: 'https://vitfix.io/',
    })
  })

  it('/fr/urgence/ (Marseille) ne déclare plus pt : /pt/urgencia/ (Portugal) ne lui renvoie aucun hreflang', () => {
    expect(urgenciaPt.alternates).toEqual({ canonical: 'https://vitfix.io/pt/urgencia/' })
    const url = 'https://vitfix.io/fr/urgence/'
    expect(urgenceFr.alternates).toEqual({ canonical: url, languages: { fr: url, 'x-default': url } })
  })
})
