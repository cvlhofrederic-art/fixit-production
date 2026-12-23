import { describe, expect, it } from 'vitest'
import { getAlternateUrls, translateUrl } from '@/lib/i18n/url-translator'
import { EN_SERVICE_PAGES } from '@/lib/data/en-services-data'

describe('translateUrl', () => {
  describe('home', () => {
    it('FR home → PT home', () => {
      expect(translateUrl('/fr/', 'pt')).toBe('/pt/')
    })

    it('PT home → EN home', () => {
      expect(translateUrl('/pt/', 'en')).toBe('/en/')
    })

    it('FR home → NL home', () => {
      expect(translateUrl('/fr/', 'nl')).toBe('/nl/')
    })
  })

  describe('static global pages with equivalents', () => {
    it('FR CGU → PT termos', () => {
      expect(translateUrl('/fr/cgu', 'pt')).toBe('/pt/termos')
    })

    it('PT termos → EN terms', () => {
      expect(translateUrl('/pt/termos', 'en')).toBe('/en/terms')
    })

    it('FR mentions-legales → EN legal-notices', () => {
      expect(translateUrl('/fr/mentions-legales', 'en')).toBe('/en/legal-notices')
    })

    it.each([
      ['/fr/confidentialite', '/pt/privacidade', '/en/privacy'],
      ['/fr/confidentialite/mes-donnees', '/pt/privacidade/meus-dados', '/en/privacy/my-data'],
      ['/fr/cookies', '/pt/politica-cookies', '/en/cookie-policy'],
    ])('%s, %s et %s mènent l’une à l’autre', (fr, pt, en) => {
      for (const page of [fr, pt, en]) {
        expect((['fr', 'pt', 'en'] as const).map((langue) => translateUrl(`${page}/`, langue))).toEqual([fr, pt, en])
      }
    })

    it('FR comment-ca-marche → PT como-funciona', () => {
      expect(translateUrl('/fr/comment-ca-marche', 'pt')).toBe('/pt/como-funciona')
    })

    it('FR tarifs → PT precos', () => {
      expect(translateUrl('/fr/tarifs', 'pt')).toBe('/pt/precos')
    })

    it('FR a-propos → EN (no equivalent) → null', () => {
      // a-propos n'existe pas en EN → drapeau caché côté UI.
      expect(translateUrl('/fr/a-propos', 'en')).toBeNull()
    })
  })

  describe('Porto multilingual SEO pages', () => {
    it('FR plombier-porto → PT canalizador-porto', () => {
      expect(translateUrl('/fr/plombier-porto', 'pt')).toBe('/pt/servicos/canalizador-porto')
    })

    it('FR plombier-porto → EN plumber-porto', () => {
      expect(translateUrl('/fr/plombier-porto', 'en')).toBe('/en/plumber-porto')
    })

    it('EN plumber-porto → FR plombier-porto', () => {
      expect(translateUrl('/en/plumber-porto', 'fr')).toBe('/fr/plombier-porto')
    })

    it('PT canalizador-porto → FR plombier-porto', () => {
      expect(translateUrl('/pt/servicos/canalizador-porto', 'fr')).toBe('/fr/plombier-porto')
    })

    it('FR electricien-porto → PT eletricista-porto', () => {
      expect(translateUrl('/fr/electricien-porto', 'pt')).toBe('/pt/servicos/eletricista-porto')
    })

    it('Porto page → NL (no equivalent) → null', () => {
      // Les pages Porto NL et ES (lib/data/investor-pages-data.ts) restent hors du sélecteur : cinq drapeaux ne tiennent
      // pas dans l'en-tête de bureau entre 768 et ~920 px (mesure du 19/12/2026). Drapeau caché.
      expect(translateUrl('/fr/plombier-porto', 'nl')).toBeNull()
    })

    it('page pour anglophones → FR, NL, ES (aucun équivalent) → null', () => {
      for (const loc of ['fr', 'nl', 'es'] as const) {
        expect(translateUrl('/en/english-speaking-plumber-porto', loc)).toBeNull()
      }
    })
  })

  describe('Marseille SEO pages (no equivalent in other locales)', () => {
    it('Marseille service page → PT → null (marchés séparés)', () => {
      expect(translateUrl('/fr/pres-de-chez-moi/plombier-marseille', 'pt')).toBeNull()
    })

    it('Marseille ville page → EN → null', () => {
      expect(translateUrl('/fr/ville/marseille', 'en')).toBeNull()
    })

    it('Marseille services page → NL → null', () => {
      expect(translateUrl('/fr/services/electricien', 'nl')).toBeNull()
    })
  })

  describe('PT-only programmatic SEO pages (Tâmega e Sousa)', () => {
    it('canalizador-marco-de-canaveses → FR → null', () => {
      // Tâmega e Sousa = marché PT, pas d'équivalent FR. Drapeau caché.
      expect(translateUrl('/pt/servicos/canalizador-marco-de-canaveses', 'fr')).toBeNull()
    })

    it('eletricista-amarante → EN → null', () => {
      expect(translateUrl('/pt/servicos/eletricista-amarante', 'en')).toBeNull()
    })
  })

  describe('trailing slash robustness', () => {
    it('handles trailing slash on input', () => {
      expect(translateUrl('/fr/cgu/', 'pt')).toBe('/pt/termos')
    })

    it('handles trailing slash on Porto page', () => {
      expect(translateUrl('/fr/plombier-porto/', 'en')).toBe('/en/plumber-porto')
    })
  })

  describe('unknown paths', () => {
    it('unknown FR path → PT → null', () => {
      expect(translateUrl('/fr/some-random-page-that-does-not-exist', 'pt')).toBeNull()
    })

    it('non-locale path → null', () => {
      expect(translateUrl('/some-totally-random-thing', 'fr')).toBeNull()
    })
  })
})

describe('getAlternateUrls', () => {
  it('returns the full equivalence record for a known page', () => {
    const alts = getAlternateUrls('/fr/plombier-porto')
    expect(alts).not.toBeNull()
    expect(alts?.fr).toBe('/fr/plombier-porto')
    expect(alts?.pt).toBe('/pt/servicos/canalizador-porto')
    expect(alts?.en).toBe('/en/plumber-porto')
  })

  it('returns null for an unknown page', () => {
    expect(getAlternateUrls('/fr/this-does-not-exist')).toBeNull()
  })
})

// Le sélecteur de langue (components/common/LanguageSwitcher.tsx) n'affiche un drapeau que si translateUrl connaît
// l'équivalent : le drapeau PT des pages anglaises du Porto doit mener où mène leur lien « português »
// (app/en/[slug]/page.tsx), y compris sur les deux pages pour anglophones, qui n'avaient aucun sélecteur.
describe('pages anglaises du Porto : drapeau PT aligné sur le lien « português »', () => {
  it('le drapeau PT des pages anglaises mène là où mène leur lien « português »', () => {
    const pagesAvecLien = EN_SERVICE_PAGES.filter((p) => p.ptEquivalentSlug)
    expect(pagesAvecLien).toHaveLength(4)
    expect(Object.fromEntries(pagesAvecLien.map((p) => [p.slug, translateUrl(`/en/${p.slug}/`, 'pt')]))).toEqual(
      Object.fromEntries(pagesAvecLien.map((p) => [p.slug, `/pt/servicos/${p.ptEquivalentSlug}`])),
    )
  })

  it('depuis la page PT, le drapeau EN mène à la page générale, pas à celle pour anglophones', () => {
    expect(translateUrl('/pt/servicos/canalizador-porto', 'en')).toBe('/en/plumber-porto')
    expect(translateUrl('/pt/servicos/eletricista-porto', 'en')).toBe('/en/electrician-porto')
  })
})
