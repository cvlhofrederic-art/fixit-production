// tests/seo/porto-json-ld-echappe.test.tsx
//
// JSON-LD des pages Porto du sitemap 3 (gabarit des pages investisseurs FR, NL et ES, pages de service et d'urgence EN,
// hubs /en/, /nl/ et /es/) : sérialisé par serialiserJsonLd (lib/seo/json-ld.ts), comme celui des pages PT et des
// fiches artisans. JSON.stringify laissait « < » tel quel : une valeur contenant « </script> » aurait fermé la balise
// <script type="application/ld+json"> et fait lire la suite comme du HTML. Les données de ces pages sont écrites dans le
// dépôt, mais le gabarit et la page de service EN reprennent leurs titres tels quels. Rendu serveur (renderToStaticMarkup) :
// c'est le HTML envoyé au navigateur qui doit garder la balise fermée.

import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, vi } from 'vitest'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

const { CHARGE } = vi.hoisted(() => ({ CHARGE: 'Plumber </script><script>alert(1)</script> & co' }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
  notFound: () => { throw new Error('notFound') },
}))

// Pages de service EN dont le type de service porte la charge.
vi.mock('@/lib/data/en-services-data', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/data/en-services-data')>()
  return {
    ...original,
    getEnServicePage: (slug: string) => {
      const page = original.getEnServicePage(slug)
      return page && { ...page, serviceType: CHARGE }
    },
  }
})

import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import EnServicePage from '@/app/en/[slug]/page'
import { NL_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import { EN_SERVICE_PAGES } from '@/lib/data/en-services-data'

const FICHIERS = [
  'components/investor/InvestorPageTemplate.tsx',
  'app/en/[slug]/page.tsx',
  'app/en/emergency-home-repair-porto/page.tsx',
  'app/en/page.tsx',
  'app/nl/page.tsx',
  'app/es/page.tsx',
]

type JsonLd = { '@graph': Array<{ '@type': string; name?: string }> }

/** Blocs JSON-LD du HTML rendu ; JSON.parse échoue sur un bloc coupé par une balise fermante. */
function blocsJsonLd(html: string): JsonLd[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as JsonLd)
}

describe('JSON-LD des pages Porto : échappé comme celui des pages PT', () => {
  it('gabarit des pages investisseurs : une valeur contenant « </script> » ne ferme pas la balise', () => {
    const html = renderToStaticMarkup(<InvestorPageTemplate page={{ ...NL_INVESTOR_PAGES[0], heroTitle: CHARGE }} />)
    expect(html).not.toContain('<script>alert(1)')
    const blocs = blocsJsonLd(html)
    expect(blocs).toHaveLength(1)
    expect(blocs[0]['@graph'][0].name).toBe(CHARGE)
  })

  it('page de service EN : une valeur contenant « </script> » ne ferme pas la balise', async () => {
    const html = renderToStaticMarkup(await EnServicePage({ params: Promise.resolve({ slug: EN_SERVICE_PAGES[0].slug }) }))
    expect(html).not.toContain('<script>alert(1)')
    const blocs = blocsJsonLd(html)
    expect(blocs).toHaveLength(1)
    expect(blocs[0]['@graph'][0].name).toBe(`${CHARGE} in Porto`)
  })

  it('aucune page Porto ne sérialise son JSON-LD avec JSON.stringify', () => {
    for (const fichier of FICHIERS) {
      const source = readFileSync(join(process.cwd(), fichier), 'utf8')
      expect(source, fichier).not.toMatch(/__html:\s*JSON\.stringify\(/)
      expect(source, fichier).toContain('__html: serialiserJsonLd(jsonLd)')
    }
  })
})
