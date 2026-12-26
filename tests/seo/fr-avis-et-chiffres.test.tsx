// tests/seo/fr-avis-et-chiffres.test.tsx
//
// Pendant français de pt-sinais-confianca.test.tsx (règle du dépôt : aucune donnée inventée sur les pages publiques).
// Jusqu'au 26/12/2026, l'accueil /fr/ annonçait « Plus de 12 000 avis vérifiés · Note moyenne 4.9 / 5 », « 2 800+ artisans »
// et « 48 000+ interventions » avec trois témoignages « ✔ Avis vérifié » ; /fr/artisans-verifies/ montrait six avis « laissés
// par de vrais clients » et transmettait leur note de 4,8 à Google (aggregateRating) ; /fr/a-propos/, /fr/devenir-partenaire/ et
// /fr/marches/publier/ avaient leurs propres chiffres et témoignages. /fr/avis/ dit pourtant que les premiers avis ne sont pas
// encore publiés. Le délai « < 2 h » reste : le propriétaire l'a confirmé réel le 13/10/2026 (docs/seo/journal-pt.md).

import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import HomePage from '@/app/(commun)/page'
import AProposPage from '@/app/fr/a-propos/page'
import ArtisansVerifiesPage, { metadata as metadataArtisansVerifies } from '@/app/fr/artisans-verifies/page'
import CommentCaMarchePage, { metadata as metadataCommentCaMarche } from '@/app/fr/comment-ca-marche/page'
import DevenirPartenairePage from '@/app/fr/devenir-partenaire/page'
import PublierMarcheClient from '@/app/fr/marches/publier/PublierMarcheClient'
import { metadata as metadataAccueil } from '@/app/fr/page'
import { metadata as metadataRecherche } from '@/app/fr/recherche/layout'
import ServicePage from '@/app/fr/services/[slug]/page'
import TarifsPage from '@/app/fr/tarifs/page'
import { FR_BLOG_ARTICLES } from '@/lib/data/fr-blog-data'
import { FR_SERVICES } from '@/lib/data/fr-seo-pages-data'
import { LanguageProvider } from '@/lib/i18n/context'
import fr from '@/locales/fr.json'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')
vi.stubGlobal('IntersectionObserver', class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn() })
// Les pages de service interrogent le catalogue : aucun artisan ici, seul leur texte est lu.
vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ artisans: [] }) })))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
  notFound: () => { throw new Error('notFound') },
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) } },
}))

// Ce qu'aucune de ces pages ne doit plus afficher. Pas de \b devant un chiffre : textContent colle les blocs entre eux
// (« disponibles2 800+Artisans »).
const INVENTES: Array<[string, RegExp]> = [
  ['étoiles de notation', /★/],
  ['avis « vérifié » fabriqué', /✔ (Avis )?vérifié/i],
  ['auteurs d’avis fabriqués', /Claire M\.|Julien P\.|Sébastien [LM]\.|Marie-Claire D\.|Jean-Pierre M\.|Sandrine L\.|Ahmed B\.|Christine V\.|Patrick R\.|Karim B\.|Franck D\.|Marie Laurent/],
  ['note moyenne', /(?<!\d)4[.,][89] ?(\/|·)|Note moyenne/i],
  ['nombre d’avis', /\d avis\b/],
  ['compteurs', /(?<!\d)(2 ?800|48 ?(000|k)|500\+|10 000\+)|En chiffres/i],
  ['clientèle affirmée', /milliers (de |d.)(clients|utilisateurs)|clients satisfaits|vrais clients/],
]

function inventes(texte: string): string[] {
  return INVENTES.filter(([, motif]) => motif.test(texte)).map(([nom]) => nom)
}

// Avis et notes affirmés en toutes lettres alors qu'aucun n'est encore publié. Ni les conseils généraux (« vérifiez les avis
// Google ») ni la règle « Avis vérifiés » de /fr/comment-ca-marche/ ne sont visés.
const AFFIRMES = [
  /(notée?s|évaluée?s) (par|après)/gi,
  /avis clients (vérifiés|authentifiés|certifiés)/gi,
  /(les|des) avis vérifiés|selon ses avis|comparez les avis|profils et avis/gi,
]
const affirmes = (texte: string): string[] => AFFIRMES.flatMap((motif) => texte.match(motif) ?? [])

describe('avis, notes et compteurs des pages françaises : rien d’inventé', () => {
  it('accueil /fr/ : ni avis, ni note, ni compteur ; délai confirmé gardé ; renvoi vers /fr/avis/ et carte pro dite « Exemple illustratif »', () => {
    const texte = render(<LanguageProvider initialLocale="fr"><HomePage /></LanguageProvider>).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).toContain('Nous ne publions aucun avis fabriqué.')
    expect(screen.getByRole('link', { name: 'Comment fonctionnent les avis' }).getAttribute('href')).toBe('/fr/avis/')
    expect(texte).toContain('Exemple illustratif')
    expect(texte).toContain('Artisans vérifiés · Réponse en 2h')
    expect(texte).toContain('< 2hDélai de réponse moyen')
  })

  it('/fr/artisans-verifies/ : plus d’avis ni de note, à l’écran comme dans le JSON-LD ; qui peut laisser un avis est dit comme le logiciel le fait', () => {
    const { container } = render(<ArtisansVerifiesPage />)
    // textContent comprend le JSON-LD de la page.
    const texte = container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toMatch(/aggregateRating|reviewRating|Ce que disent les clients/)
    const jsonLd = JSON.parse(container.querySelector('script[type="application/ld+json"]')?.textContent ?? '{}')
    expect(jsonLd['@graph'].map((noeud: { '@type': string }) => noeud['@type'])).toEqual(['WebPage', 'Organization', 'FAQPage'])
    // app/api/reviews/route.ts : le client connecté qui a réservé, une fois la réservation terminée ; aucune condition de
    // paiement, et rien n'est dit des invitations (le propriétaire n'a confirmé ni qu'elles existent, ni qu'elles sont refusées).
    expect(texte).toContain("Chaque avis ne peut être laissé que par le client qui a fait la réservation, une fois l'intervention terminée. Zéro faux avis.")
    expect(texte).toContain("Seul le client qui a réservé sur la plateforme peut laisser un avis, une fois l'intervention terminée. Nous n'acceptons pas d'avis anonymes ou rémunérés.")
    expect(texte).not.toMatch(/réservation payée|invités/)
    // Description et partage : aucun avis promis tant qu'aucun n'est publié.
    expect(`${metadataArtisansVerifies.description} ${metadataArtisansVerifies.openGraph?.description}`).not.toMatch(/avis/i)
  })

  it('/fr/a-propos/ : plus de bloc « Vitfix en chiffres », ni d’avis donnés pour acquis (aussi sur /pt/sobre/, même page)', () => {
    const texte = render(<LanguageProvider initialLocale="fr"><AProposPage /></LanguageProvider>).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toMatch(/\bavis\b/i)
    expect(texte).toContain('À propos')
    const sobre = render(<LanguageProvider initialLocale="pt"><AProposPage /></LanguageProvider>).container.textContent ?? ''
    expect(sobre).toContain('Os nossos valores')
    expect(sobre).not.toMatch(/avalia[çc][õo]es/i)
  })

  it('/fr/recherche/ (description et partage) et /fr/tarifs/ : aucun avis à comparer ni à consulter', () => {
    expect(`${metadataRecherche.description} ${metadataRecherche.openGraph?.description}`).not.toMatch(/avis/i)
    expect(render(<TarifsPage />).container.textContent).not.toMatch(/\bavis\b/i)
  })

  it('/fr/devenir-partenaire/ : plus de témoignage d’artisan', () => {
    const texte = render(<DevenirPartenairePage />).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toContain("Ce qu'en disent nos artisans partenaires")
    expect(texte).toContain('Tarifs transparents')
  })

  it('/fr/marches/publier/ : plus de bloc « En chiffres » ni de témoignage, délai confirmé et garantie gardés', () => {
    const texte = render(<PublierMarcheClient isPt={false} />).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toContain('Ils témoignent')
    expect(texte).toContain('Réponse < 2h')
    expect(texte).toContain('100% sûr et gratuit')
  })

  it('locales/fr.json : les textes des avis fabriqués et les libellés des compteurs n’y restent pas', () => {
    expect(Object.keys(fr.home).filter((cle) => /^review\dText$/.test(cle))).toEqual([])
    expect(inventes(JSON.stringify([fr.home, fr.about]))).toEqual([])
  })

  it('pages métier x ville : ni « Avis clients vérifiés » ni artisans « notés par les clients », délai confirmé annoncé à la place', async () => {
    const { container } = render(await ServicePage({ params: Promise.resolve({ slug: 'plombier-marseille' }) }))
    expect(affirmes(container.textContent ?? '')).toEqual([])
    // Pastille de l'en-tête : le bouton « WhatsApp, Réponse rapide » du bas de page existait déjà.
    expect(within(container).getByText('Réponse rapide')).not.toBeNull()
    // Questions et réponses de tous les métiers, rendues sur chacune de leurs villes.
    expect(affirmes(JSON.stringify(FR_SERVICES))).toEqual([])
    // Le devis d'un artisan propose 30 % à la signature par défaut (components/DevisFactureForm.tsx).
    expect(JSON.stringify(FR_SERVICES)).not.toMatch(/ne payez qu.après/)
    // Le certificat Consuel n'est exigé que pour certains travaux (lib/data/fr-blog-data.ts), pas après chaque intervention.
    expect(JSON.stringify(FR_SERVICES)).not.toMatch(/conformité après chaque intervention/)
  })

  it('/fr/comment-ca-marche/, /fr/marches/publier/, blog et description de /fr/ : aucun avis à comparer ni artisan « noté »', () => {
    expect(affirmes(render(<CommentCaMarchePage />).container.textContent ?? '')).toEqual([])
    expect(affirmes(render(<PublierMarcheClient isPt={false} />).container.textContent ?? '')).toEqual([])
    expect(`${metadataCommentCaMarche.description} ${metadataAccueil.description}`).not.toMatch(/avis/i)
    // Les articles conseillent de lire des avis (Google, plateformes) : seules leurs phrases sur Vitfix sont visées.
    const phrasesVitfix = JSON.stringify(FR_BLOG_ARTICLES).split(/(?<=[.!?]) /).filter((phrase) => /vitfix/i.test(phrase))
    expect(phrasesVitfix.length).toBeGreaterThan(0)
    expect(phrasesVitfix.filter((phrase) => /avis|notée?s|évaluée?s/.test(phrase))).toEqual([])
  })

  it('/landing-v2 (maquette statique de l’accueil, en ligne) : mêmes retraits que sur l’accueil', () => {
    const html = readFileSync(join(process.cwd(), 'public/landing-v2.html'), 'utf8')
    expect(inventes(html)).toEqual([])
    expect(html).toContain('Nous ne publions aucun avis fabriqué.')
    expect(html).toContain('Exemple illustratif')
    expect(html).not.toContain('Payez et notez')
  })
})
