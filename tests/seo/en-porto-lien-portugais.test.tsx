// tests/seo/en-porto-lien-portugais.test.tsx
//
// Pages anglaises « … in Porto » (app/en/[slug]/page.tsx, données dans lib/data/en-services-data.ts) : plumber-porto,
// electrician-porto, english-speaking-plumber-porto et english-speaking-electrician-porto déclaraient un hreflang pt et
// affichaient « Esta página também disponível em Português » vers une page de Marco de Canaveses
// (/pt/servicos/canalizador-marco-de-canaveses/, /pt/servicos/eletricista-marco-de-canaveses/), pas vers celle du Porto.
// Le lien mène désormais à la page du Porto (comme lib/i18n/url-translator.ts) avec un libellé correct, marqué
// lang="pt-PT" (texte portugais dans une page anglaise, lu par les lecteurs d'écran avec la bonne langue), et aucune
// page anglaise ne déclare de hreflang pt : la grille métier x ville /pt/servicos/{metier}-{ville}/ n'en déclare aucun
// (CLAUDE.md, section SEO), l'annotation ne serait donc pas réciproque.

import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import EnServicePage, { generateMetadata } from '@/app/en/[slug]/page'
import { getAllEnServiceSlugs } from '@/lib/data/en-services-data'
import { getPageCombo } from '@/lib/data/seo-pages-data'

const LIBELLE = 'Esta página também está disponível em português'

// Seules pages anglaises qui renvoient vers une page portugaise, et la page du Porto où chacune doit mener.
const PAGE_DU_PORTO: Record<string, string> = {
  'plumber-porto': 'canalizador-porto',
  'electrician-porto': 'eletricista-porto',
  'english-speaking-plumber-porto': 'canalizador-porto',
  'english-speaking-electrician-porto': 'eletricista-porto',
}

// Pages anglaises du groupe réciproque fr, nl, es des pages Porto, vérifié par tests/seo/porto-hreflang-reciproque.test.ts.
const GROUPE_FR_NL_ES = ['plumber-porto', 'electrician-porto', 'property-maintenance-porto', 'apartment-renovation-porto']

describe('pages anglaises du Porto : lien vers la version portugaise, sans hreflang pt', () => {
  it('les pages visées sont des pages de la grille PT situées au Porto', () => {
    for (const slugPt of Object.values(PAGE_DU_PORTO)) {
      expect(getPageCombo(slugPt)?.city.slug).toBe('porto')
    }
  })

  it('aucune page anglaise ne déclare de hreflang pt : canonical et hreflang en sur elle-même, plus fr, nl et es pour les quatre pages du groupe', async () => {
    const slugs = getAllEnServiceSlugs()
    expect(slugs).toEqual(expect.arrayContaining([...Object.keys(PAGE_DU_PORTO), ...GROUPE_FR_NL_ES]))
    for (const slug of slugs) {
      const url = `https://vitfix.io/en/${slug}/`
      const { alternates } = await generateMetadata({ params: Promise.resolve({ slug }) })
      const groupe = GROUPE_FR_NL_ES.includes(slug) ? ['fr', 'nl', 'es'] : []
      const languages = Object.fromEntries(Object.entries(alternates?.languages ?? {}).filter(([langue]) => !groupe.includes(langue)))
      expect({ slug, alternates: { ...alternates, languages } }).toEqual({ slug, alternates: { canonical: url, languages: { en: url } } })
    }
  })

  it('le lien « português » des quatre pages mène à la page du Porto, en lang pt-PT, et aucune autre page anglaise n’en affiche', async () => {
    const liensPt: Record<string, Array<[string | null, string, string | null]>> = {}
    for (const slug of getAllEnServiceSlugs()) {
      const { container } = render(await EnServicePage({ params: Promise.resolve({ slug }) }))
      const liens = [...container.querySelectorAll('a[href*="/pt/"]')]
      if (liens.length) {
        liensPt[slug] = liens.map((a) => [a.getAttribute('href'), (a.textContent ?? '').trim(), a.getAttribute('lang')])
      }
    }
    expect(liensPt).toEqual(
      Object.fromEntries(
        Object.entries(PAGE_DU_PORTO).map(([slug, slugPt]) => [slug, [[`/pt/servicos/${slugPt}/`, LIBELLE, 'pt-PT']]]),
      ),
    )
  })
})
