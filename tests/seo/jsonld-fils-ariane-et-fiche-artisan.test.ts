/**
 * Données structurées des pages FR : chaque niveau du fil d'Ariane (BreadcrumbList) désigne l'URL finale,
 * jamais une URL qui redirige (https://vitfix.io/ en 302 géolocalisé, /recherche/ en 308, hub
 * /fr/pres-de-chez-moi/ en 308 vers /fr/).
 * Fiche artisan FR : un profil inexistant (page client servie en 200, « Artisan non trouvé ») est en noindex ; un profil
 * introuvable ou illisible n'hérite d'aucun hreflang du layout FR.
 *
 * Les composants serveur sont appelés comme des fonctions : le JSON-LD est lu dans l'arbre d'éléments rendu,
 * sans monter les composants enfants. Supabase (REST) est simulé par un fetch factice.
 * Le logger serveur est simulé : une lecture Supabase en échec doit laisser une trace (jamais de catch muet).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { isValidElement, type ReactNode } from 'react'
import type { Metadata } from 'next'

const journal = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logger: journal }))

type ElementDeFil = { position: number; name: string; item: string }

function extraireJsonLd(noeud: ReactNode): unknown[] {
  if (Array.isArray(noeud)) return noeud.flatMap(extraireJsonLd)
  if (!isValidElement(noeud)) return []
  const props = noeud.props as { type?: string; dangerouslySetInnerHTML?: { __html: string }; children?: ReactNode }
  if (noeud.type === 'script' && props.type === 'application/ld+json' && props.dangerouslySetInnerHTML) {
    return [JSON.parse(props.dangerouslySetInnerHTML.__html)]
  }
  return extraireJsonLd(props.children)
}

function trouverFils(donnee: unknown): ElementDeFil[][] {
  if (Array.isArray(donnee)) return donnee.flatMap(trouverFils)
  if (!donnee || typeof donnee !== 'object') return []
  const objet = donnee as Record<string, unknown>
  if (objet['@type'] === 'BreadcrumbList') return [objet.itemListElement as ElementDeFil[]]
  return Object.values(objet).flatMap(trouverFils)
}

function filUnique(noeud: ReactNode): ElementDeFil[] {
  const fils = trouverFils(extraireJsonLd(noeud))
  expect(fils).toHaveLength(1)
  return fils[0]
}

// URL qui ne sont jamais des pages finales : racine (302 géolocalisé), ancienne recherche (308), hub sans page (308).
const URL_REDIRIGEES = ['https://vitfix.io/', 'https://vitfix.io/recherche/', 'https://vitfix.io/fr/pres-de-chez-moi/']

function verifierFil(fil: ElementDeFil[]) {
  expect(fil.map(({ position }) => position)).toEqual(fil.map((_, index) => index + 1))
  for (const { item } of fil) expect(URL_REDIRIGEES).not.toContain(item)
}

describe('pages FR statiques : niveau 1 « Vitfix » sur https://vitfix.io/fr/', () => {
  it.each([
    ['/fr/artisans-verifies/', () => import('@/app/fr/artisans-verifies/page'), 'https://vitfix.io/fr/artisans-verifies/'],
    ['/fr/comment-ca-marche/', () => import('@/app/fr/comment-ca-marche/page'), 'https://vitfix.io/fr/comment-ca-marche/'],
    ['/fr/devenir-partenaire/', () => import('@/app/fr/devenir-partenaire/page'), 'https://vitfix.io/fr/devenir-partenaire/'],
  ])('%s', async (_page, charger, urlPage) => {
    const { default: Page } = await charger()
    const fil = filUnique(Page())
    verifierFil(fil)
    expect(fil.map(({ item }) => item)).toEqual(['https://vitfix.io/fr/', urlPage])
  })
})

describe('/fr/pres-de-chez-moi/<slug>/ : pas de niveau vers le hub redirigé', () => {
  it.each([
    ['plombier-marseille'],
    ['plombier'],
  ])('%s', async (slug) => {
    const { default: Page } = await import('@/app/fr/pres-de-chez-moi/[slug]/page')
    const fil = filUnique(await Page({ params: Promise.resolve({ slug }) }))
    verifierFil(fil)
    expect(fil.map(({ item }) => item)).toEqual(['https://vitfix.io/fr/', `https://vitfix.io/fr/pres-de-chez-moi/${slug}/`])
  })
})

describe('fiche artisan /fr/artisan/<id>/', () => {
  const lecture: { reponse: null | { ok: boolean; lignes: unknown[] } | 'erreur-reseau' | 'delai-depasse' } = { reponse: null }

  const ARTISAN = {
    company_name: 'Plomberie Durand',
    bio: null,
    categories: ['Plombier'],
    company_city: 'Marseille',
    rating_avg: null,
    rating_count: 0,
    language: 'fr',
    profile_photo_url: null,
    slug: 'plomberie-durand',
    latitude: null,
    longitude: null,
    phone: null,
  }

  beforeAll(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemple.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle-anon-de-test')
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (lecture.reponse === 'erreur-reseau') throw new TypeError('fetch failed')
      // Ce que lève fetch quand le signal AbortSignal.timeout de la lecture (3 s) expire.
      if (lecture.reponse === 'delai-depasse') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      if (!lecture.reponse) throw new Error('réponse Supabase non définie par le test')
      const { ok, lignes } = lecture.reponse
      return { ok, status: ok ? 200 : 503, json: async () => lignes }
    }))
  })

  afterAll(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    lecture.reponse = null
    journal.warn.mockClear()
    journal.error.mockClear()
  })

  const charger = () => import('@/app/fr/artisan/[id]/layout')
  const params = (id: string) => Promise.resolve({ id })

  it('profil inexistant (Supabase répond sans ligne) : noindex, titre inchangé', async () => {
    const { generateMetadata } = await charger()
    lecture.reponse = { ok: true, lignes: [] }
    const metadata = await generateMetadata({ params: params('xyz-inexistant-999') })
    expect(metadata.robots).toEqual({ index: false, follow: false })
    expect(metadata.title).toBe('Artisan non trouvé')
  })

  it('Supabase en erreur : on ne conclut pas à un profil inexistant (pas de noindex), erreur journalisée', async () => {
    const { generateMetadata } = await charger()
    lecture.reponse = { ok: false, lignes: [] }
    const enErreur = await generateMetadata({ params: params('plomberie-durand') })
    expect(enErreur.robots).toBeUndefined()
    expect(enErreur.title).toBe('Artisan non trouvé')
    expect(journal.warn).toHaveBeenCalledWith(expect.stringContaining('[fr/artisan]'), expect.objectContaining({ status: 503 }))

    journal.warn.mockClear()
    lecture.reponse = 'erreur-reseau'
    const horsLigne = await generateMetadata({ params: params('plomberie-durand') })
    expect(horsLigne.robots).toBeUndefined()
    expect(horsLigne.title).toBe('Artisan')
    expect(journal.warn).toHaveBeenCalledWith(
      expect.stringContaining('[fr/artisan]'),
      expect.objectContaining({ id: 'plomberie-durand', error: expect.stringContaining('fetch failed') }),
    )
  })

  it('Supabase injoignable : fiche rendue sans JSON-LD, erreur journalisée', async () => {
    const { default: ArtisanLayout } = await charger()
    lecture.reponse = 'erreur-reseau'
    const contenu = 'contenu-de-la-fiche'
    const rendu = await ArtisanLayout({ children: contenu, params: params('plomberie-durand') })
    expect(extraireJsonLd(rendu)).toEqual([])
    expect(isValidElement(rendu) && (rendu.props as { children?: ReactNode }).children).toContain(contenu)
    expect(journal.warn).toHaveBeenCalledWith(
      expect.stringContaining('[fr/artisan]'),
      expect.objectContaining({ id: 'plomberie-durand', error: expect.stringContaining('fetch failed') }),
    )
  })

  it('profil inexistant ou trouvé : aucune trace d’erreur', async () => {
    const { generateMetadata } = await charger()
    lecture.reponse = { ok: true, lignes: [] }
    await generateMetadata({ params: params('xyz-inexistant-999') })
    lecture.reponse = { ok: true, lignes: [ARTISAN] }
    await generateMetadata({ params: params('plomberie-durand') })
    expect(journal.warn).not.toHaveBeenCalled()
    expect(journal.error).not.toHaveBeenCalled()
  })

  // app/fr/layout.tsx déclare six hreflang vers les accueils (x-default vers /). Next fusionne les métadonnées clé par
  // clé : une page qui déclare `alternates` remplace la clé entière, sinon elle hérite de celle du layout.
  it.each([
    ['délai de lecture dépassé', 'delai-depasse', undefined],
    ['Supabase en erreur (lecture indisponible)', { ok: false, lignes: [] }, undefined],
    ['profil inexistant', { ok: true, lignes: [] }, { index: false, follow: false }],
  ] as Array<[string, typeof lecture.reponse, Metadata['robots']]>)('%s : alternates vides, aucun hreflang hérité du layout FR ni canonical bâtie sur l’identifiant', async (_cas, reponse, robots) => {
    const { generateMetadata } = await charger()
    lecture.reponse = reponse
    const metadata = await generateMetadata({ params: params('plomberie-durand') })
    expect(metadata.alternates).toEqual({})
    expect(metadata.robots).toEqual(robots)
  })

  it('profil existant : indexable, canonical sur la fiche', async () => {
    const { generateMetadata } = await charger()
    lecture.reponse = { ok: true, lignes: [ARTISAN] }
    const metadata = await generateMetadata({ params: params('plomberie-durand') })
    expect(metadata.robots).toBeUndefined()
    expect(metadata.alternates?.canonical).toBe('https://vitfix.io/fr/artisan/plomberie-durand/')
  })

  // Les prestations par jour sont rangées à la fin de la présentation : elles partaient dans la description publique
  // (résultats de recherche, partages), relevé en ligne le 23/12/2026.
  it.each([
    ['fr', 'Plomberie Durand, artisan Plombier à Marseille.'],
    ['pt', 'Plomberie Durand, Plombier em Marseille.'],
  ])('fiche %s : la présentation est publiée sans le réglage des prestations par jour', async (language, parDefaut) => {
    const { generateMetadata } = await charger()
    const descriptions = async (bio: string) => {
      lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, language, bio }] }
      const { description, openGraph } = await generateMetadata({ params: params('plomberie-durand') })
      return [description, openGraph?.description]
    }
    const reglage = '<!--DS:{"1":["id-exemple"]}-->'
    expect(await descriptions(`Dépannage. ${reglage}`)).toEqual(['Dépannage.', 'Dépannage.'])
    expect((await descriptions(reglage))[0]).toContain(parDefaut)
  })

  // Description d'une fiche sans présentation : elle annonçait la moyenne même quand la fiche n'a aucun avis.
  it.each([
    ['fr', 'Plomberie Durand, artisan Plombier à Marseille. Réservez en ligne sur Vitfix.', '- Note : 4.9/5 (12 avis)'],
    ['pt', 'Plomberie Durand, Plombier em Marseille. Reserve online no VITFIX.', '- Nota: 4.9/5 (12 avaliações)'],
  ])('fiche %s : la note n’est annoncée que si la fiche a des avis', async (language, sansAvis, note) => {
    const { generateMetadata } = await charger()
    const description = async (rating_count: number) => {
      lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, language, rating_avg: 4.9, rating_count }] }
      return (await generateMetadata({ params: params('plomberie-durand') })).description
    }
    expect(await description(0)).toBe(sansAvis)
    expect(await description(12)).toContain(note)
  })

  it('fil d’Ariane FR : /fr/ → /fr/recherche/ → fiche', async () => {
    const { default: ArtisanLayout } = await charger()
    lecture.reponse = { ok: true, lignes: [ARTISAN] }
    const fil = filUnique(await ArtisanLayout({ children: null, params: params('plomberie-durand') }))
    verifierFil(fil)
    expect(fil.map(({ item }) => item)).toEqual([
      'https://vitfix.io/fr/',
      'https://vitfix.io/fr/recherche/',
      'https://vitfix.io/fr/artisan/plomberie-durand/',
    ])
  })

  it('fil d’Ariane PT : inchangé (/pt/ → /pt/pesquisar/ → fiche)', async () => {
    const { default: ArtisanLayout } = await charger()
    lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, language: 'pt', slug: 'canalizacao-silva' }] }
    const fil = filUnique(await ArtisanLayout({ children: null, params: params('canalizacao-silva') }))
    expect(fil.map(({ item }) => item)).toEqual([
      'https://vitfix.io/pt/',
      'https://vitfix.io/pt/pesquisar/',
      'https://vitfix.io/pt/profissional/canalizacao-silva/',
    ])
  })

  // /api/save-logo enregistre la photo en data: URL base64 (plusieurs centaines de Ko). Recopiée dans og:image,
  // twitter:image et le JSON-LD, elle portait la fiche à ~3 Mo : le flux HTML se découpait au milieu de ces
  // balises, le script d'amorçage RSC n'était plus exécuté et la page ne s'hydratait pas (React #412).
  const PHOTO_BASE64 = `data:image/png;base64,${'A'.repeat(4096)}`

  it('photo en data: URL : absente des métadonnées, image Open Graph par défaut', async () => {
    const { generateMetadata } = await charger()
    lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, profile_photo_url: PHOTO_BASE64 }] }
    const metadata = await generateMetadata({ params: params('plomberie-durand') })
    expect(JSON.stringify(metadata)).not.toContain('data:')
    expect(metadata.openGraph?.images).toEqual([{ url: 'https://vitfix.io/api/og/?locale=fr', width: 1200, height: 630 }])
  })

  it('photo en data: URL : absente du JSON-LD', async () => {
    const { default: ArtisanLayout } = await charger()
    lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, profile_photo_url: PHOTO_BASE64 }] }
    const jsonLd = extraireJsonLd(await ArtisanLayout({ children: null, params: params('plomberie-durand') }))
    expect(jsonLd).toHaveLength(1)
    expect(JSON.stringify(jsonLd)).not.toContain('data:')
  })

  it('photo hébergée en https : reprise dans Open Graph et le JSON-LD', async () => {
    const { default: ArtisanLayout, generateMetadata } = await charger()
    const photo = 'https://exemple.supabase.co/storage/v1/object/public/photos/durand.jpg'
    lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, profile_photo_url: photo }] }
    const metadata = await generateMetadata({ params: params('plomberie-durand') })
    expect(metadata.openGraph?.images).toEqual([{ url: photo, width: 400, height: 400 }])
    const [jsonLd] = extraireJsonLd(await ArtisanLayout({ children: null, params: params('plomberie-durand') })) as { '@graph': { image?: string }[] }[]
    expect(jsonLd['@graph'][0].image).toBe(photo)
  })

  it('photo en http (non sécurisé) ou en blob: : image Open Graph par défaut, absente du JSON-LD', async () => {
    const { default: ArtisanLayout, generateMetadata } = await charger()
    for (const photo of ['http://exemple.supabase.co/storage/v1/object/public/photos/durand.jpg', 'blob:https://vitfix.io/abc']) {
      lecture.reponse = { ok: true, lignes: [{ ...ARTISAN, profile_photo_url: photo }] }
      const metadata = await generateMetadata({ params: params('plomberie-durand') })
      expect(metadata.openGraph?.images).toEqual([{ url: 'https://vitfix.io/api/og/?locale=fr', width: 1200, height: 630 }])
      const [jsonLd] = extraireJsonLd(await ArtisanLayout({ children: null, params: params('plomberie-durand') })) as { '@graph': { image?: string }[] }[]
      expect(jsonLd['@graph'][0].image).toBeUndefined()
    }
  })

  it('profil inexistant : pas de JSON-LD', async () => {
    const { default: ArtisanLayout } = await charger()
    lecture.reponse = { ok: true, lignes: [] }
    expect(extraireJsonLd(await ArtisanLayout({ children: null, params: params('xyz-inexistant-999') }))).toEqual([])
  })
})
