// tests/seo/fr-nom-du-metier.test.tsx
//
// Nom du métier dans les phrases des pages FR. Les gabarits /fr/pres-de-chez-moi/, /fr/services/ et /fr/urgence/ écrivaient le nom du
// service comme s'il désignait toujours une personne : « Vous cherchez un rénovation près de chez vous ? », « Besoin d'un climatisation
// à Marseille ? », « Nos petits travauxs interviennent ». Le texte affiché, les métadonnées, le JSON-LD et les messages WhatsApp disent
// « un plombier » pour un métier et « un professionnel de la rénovation » pour une activité (lib/seo/fr-nom-du-metier.ts).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import HubPage, { generateMetadata as metadonneesHub } from '@/app/fr/pres-de-chez-moi/[slug]/page'
import ServicePage from '@/app/fr/services/[slug]/page'
import UrgencePage from '@/app/fr/urgence/[slug]/page'
import { FR_CITIES, FR_SERVICES } from '@/lib/data/fr-seo-pages-data'

/** Par service : le nom qui suit « un », « d'un », « votre » ou « notre ». Un service renommé ou ajouté doit passer par ici. */
const METIERS: ReadonlyArray<[slug: string, metier: string]> = [
  ['plombier', 'plombier'],
  ['electricien', 'électricien'],
  ['peintre', 'peintre'],
  ['plaquiste', 'plaquiste'],
  ['nettoyage-encombrants', 'service de nettoyage et de débarras'],
  ['espaces-verts', 'professionnel des espaces verts'],
  ['paysagiste', 'paysagiste'],
  ['elagueur', 'élagueur'],
  ['nettoyage-copropriete', 'service de nettoyage de copropriété'],
  ['nettoyage-terrains', 'service de nettoyage de terrains'],
  ['jardinier', 'jardinier'],
  ['vide-maison', 'service de débarras de maison'],
  ['debouchage-canalisation', 'professionnel du débouchage'],
  ['couvreur', 'couvreur'],
  ['climatisation', 'professionnel de la climatisation'],
  ['carreleur', 'carreleur'],
  ['macon', 'maçon'],
  ['serrurier', 'serrurier'],
  ['store-banne', 'spécialiste des stores et pergolas'],
  ['vitrier', 'vitrier'],
  ['menuisier', 'menuisier'],
  ['ramoneur', 'ramoneur'],
  ['pisciniste', 'pisciniste'],
  ['renovation', 'professionnel de la rénovation'],
  ['petits-travaux', 'professionnel des petits travaux'],
]

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const auPluriel = (metier: string) => metier.replace(/^\S+/, '$&s')

type Noeud = { '@type': string; description?: string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }

/** Ce qu'une page publie : texte visible (sans le JSON-LD), nœuds du JSON-LD, messages WhatsApp préremplis (sans doublon). */
function lire(container: HTMLElement) {
  const visible = container.cloneNode(true) as HTMLElement
  visible.querySelectorAll('script').forEach((s) => s.remove())
  const graphe = JSON.parse(container.querySelector('script[type="application/ld+json"]')?.textContent ?? '{}')['@graph'] as Noeud[]
  const messages = Array.from(container.querySelectorAll('a[href^="https://wa.me/"]'))
    .map((a) => new URL(a.getAttribute('href') ?? '').searchParams.get('text'))
  return {
    texte: (visible.textContent ?? '').replace(/\s+/g, ' '),
    noeud: (type: string) => graphe.find((n) => n['@type'] === type),
    messages: [...new Set(messages)],
    tout: [container.textContent, ...messages].join(' '),
  }
}
const rendre = async (page: Promise<ReactElement>) => lire(render(await page).container)

/** Le nom du service resté tel quel après « un », « votre », « notre » ou « nos », ou suivi d'un « s » (« petits travauxs »). */
function nomMalPlace(slug: string, metier: string, tout: string) {
  const nom = FR_SERVICES.find((s) => s.slug === slug)?.name.toLowerCase()
  return nom === metier ? null : new RegExp(`\\b(un|votre|notre|nos) ${nom}|${nom}s\\b`, 'i').exec(tout)
}

/** Entreprises que renvoie le catalogue des pages /fr/services/, chargé après l'affichage. */
const catalogue = (...artisans: object[]) => vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ artisans }) })))
beforeEach(() => { catalogue() })
afterEach(() => { vi.unstubAllGlobals() })

it('les 25 services passent par ce test', () => {
  expect(FR_SERVICES.map((s) => s.slug)).toEqual(METIERS.map(([slug]) => slug))
})

describe('/fr/pres-de-chez-moi/{service}/ et {service}-{ville}/', () => {
  it.each(METIERS)('%s : « un %s » dans le texte, le JSON-LD et le message WhatsApp', async (slug, metier) => {
    for (const [suffixe, lieu, chezVous, chezMoi, zone] of [
      ['', 'Marseille et alentours', 'près de chez vous', 'près de chez moi', 'dans tout Marseille et le département 13'],
      ['-cassis', 'Cassis', 'à Cassis', 'à Cassis', 'à Cassis et dans ses quartiers'],
    ]) {
      const { texte, noeud, messages, tout } = await rendre(HubPage(params(`${slug}${suffixe}`)))
      expect(texte).toContain(`Vous cherchez un ${metier} ${chezVous} ?`)
      expect(texte).toContain(`Trouver un ${metier} maintenant`)
      expect(texte).toContain(`Ce que nos ${auPluriel(metier)} font près de chez vous`)
      expect(texte).toContain(`Nos ${auPluriel(metier)} sont disponibles ${zone}.`)
      expect(texte).toContain(`Votre ${metier} ${chezVous}, disponible maintenant`)
      expect(messages).toEqual([`Bonjour VITFIX, je cherche un ${metier} ${chezMoi}. Pouvez-vous m'aider ?`])

      const [trouver, delai] = noeud('FAQPage')?.mainEntity ?? []
      expect(trouver.name).toBe(`Comment trouver un ${metier} près de chez moi à ${lieu} ?`)
      expect(texte).toContain(trouver.name)
      expect(trouver.acceptedAnswer.text).toContain(`Nous avons des ${auPluriel(metier)} disponibles ${zone}.`)
      expect(delai.name).toBe(`Quel est le délai d'intervention d'un ${metier} à ${lieu} ?`)
      expect(delai.acceptedAnswer.text).toContain(`En urgence, nos ${auPluriel(metier)} peuvent intervenir`)
      expect(nomMalPlace(slug, metier, tout)).toBeNull()
    }
  })

  it.each(METIERS)('%s : « un %s » dans la meta description, sous 160 caractères sur les 20 pages', async (slug, metier) => {
    for (const [page, chezVous] of [[slug, 'près de chez vous'], ...FR_CITIES.map((c) => [`${slug}-${c.slug}`, `à ${c.name}`])]) {
      const { description, openGraph } = await metadonneesHub(params(page))
      expect(description).toContain(`Vous cherchez un ${metier} ${chezVous} ?`)
      expect(description?.length).toBeLessThan(160)
      expect(openGraph?.description).toBe(description)
    }
  })
})

describe('/fr/services/{service}-{ville}/', () => {
  it.each(METIERS)('%s : « un %s » dans le texte et les messages WhatsApp', async (slug, metier) => {
    const { texte, messages, tout } = await rendre(ServicePage(params(`${slug}-cassis`)))
    expect(texte).toContain(`Besoin d'un ${metier} maintenant ?`)
    expect(texte).toContain(`Nos ${auPluriel(metier)} interviennent à Cassis`)
    expect(texte).toContain(`Combien va coûter l'intervention d'un ${metier} à Cassis ?`)
    expect(texte).toContain(`Besoin d'un ${metier} à Cassis ?`)
    expect(messages).toEqual([
      `Bonjour VITFIX, j'ai besoin d'un ${metier} à Cassis. Pouvez-vous m'aider ?`,
      `URGENCE ! J'ai besoin d'un ${metier} immédiatement à Cassis. Pouvez-vous intervenir ?`,
    ])
    expect(nomMalPlace(slug, metier, tout)).toBeNull()
  })

  // Ce message reprenait le métier de la première entreprise du catalogue, qui peut être « Nettoyage », « Débouchage » ou « Climatisation ».
  it.each(METIERS)('%s : « un %s » dans le message WhatsApp du catalogue d’artisans', async (slug, metier) => {
    catalogue({ id: '1', nom_entreprise: 'Entreprise', metier: 'Nettoyage' })
    const { container } = render(await ServicePage(params(`${slug}-cassis`)))
    await screen.findByText(/Obtenir un devis via WhatsApp/)
    expect(lire(container).messages).toContain(`Bonjour VITFIX, je cherche un ${metier} à Cassis. Pouvez-vous m'aider ?`)
  })
})

describe('/fr/urgence/{service}-urgence-{ville}/', () => {
  it.each(METIERS)('%s : « un %s » dans le texte, le JSON-LD et le message WhatsApp', async (slug, metier) => {
    const { texte, noeud, messages, tout } = await rendre(UrgencePage(params(`${slug}-urgence-cassis`)))
    expect(texte).toContain(`En attendant l'intervention de notre ${metier}`)
    expect(texte).toContain(`Nos ${auPluriel(metier)} interviennent en urgence`)
    expect(noeud('HowTo')?.description).toBe(`Étapes immédiates à suivre en attendant l'intervention d'un ${metier} VITFIX à Cassis.`)
    expect(messages).toEqual([`URGENCE ! J'ai besoin d'un ${metier} immédiatement à Cassis. Pouvez-vous intervenir ?`])
    expect(nomMalPlace(slug, metier, tout)).toBeNull()
  })
})
