// tests/seo/fr-nom-du-metier.test.tsx
//
// Nom du métier dans les phrases des pages FR. Les gabarits /fr/pres-de-chez-moi/, /fr/services/ et /fr/urgence/ écrivaient le nom du
// service comme s'il désignait toujours une personne : « Vous cherchez un rénovation près de chez vous ? », « Besoin d'un climatisation
// à Marseille ? », « Nos petits travauxs interviennent ». Le texte affiché, les métadonnées, le JSON-LD et les messages WhatsApp disent
// « un plombier » pour un métier et « un professionnel de la rénovation » pour une activité (lib/seo/fr-nom-du-metier.ts).
//
// Les textes des données sont écrits pour une ville : « {city} » s'affichait tel quel sur 77 pages, la FAQPage des hubs le publiait dans
// des questions sans type, et « de » ne s'élidait pas (« Nos prestations de électricien », « l'ensemble de Aubagne »).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import HubPage, { generateMetadata as metadonneesHub } from '@/app/fr/pres-de-chez-moi/[slug]/page'
import ServicePage, { generateMetadata as metadonneesService } from '@/app/fr/services/[slug]/page'
import UrgencePage, { generateMetadata as metadonneesUrgence } from '@/app/fr/urgence/[slug]/page'
import VillePage, { generateMetadata as metadonneesVille } from '@/app/fr/ville/[slug]/page'
import { FR_CITIES, FR_SERVICES } from '@/lib/data/fr-seo-pages-data'
import { avecDe, avecVille } from '@/lib/seo/fr-nom-du-metier'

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

/** Les villes et les services qui demandent « d' » et non « de ». Un nom ajouté aux données avec une voyelle ou un h passe par ici. */
const AVEC_ELISION = ['Aix-en-Provence', 'Aubagne', 'Allauch', 'Hyères', 'Électricien', 'Espaces Verts & Élagage', 'Élagueur']
const deOuD = (nom: string) => (AVEC_ELISION.includes(nom) ? `d'${nom}` : `de ${nom}`)

/** Ce que laisse un remplissage maladroit : « {city} » brut, « de Hyères », « à Marseille et alentours et alentours ». */
const TEXTE_CASSE = new RegExp(`\\{\\w+\\}|\\bde (${AVEC_ELISION.join('|')})|et alentours(,| et)`, 'gi')

/** Une entrée de FAQPage complète. */
const QUESTION = { '@type': 'Question', name: expect.any(String), acceptedAnswer: { '@type': 'Answer', text: expect.any(String) } }

describe('avecDe et avecVille', () => {
  it('« de » s’élide devant quatre villes et trois services, et devant eux seuls', () => {
    const noms = [...FR_CITIES, ...FR_SERVICES].map((x) => x.name)
    expect(noms.filter((nom) => avecDe(nom).startsWith("d'"))).toEqual(AVEC_ELISION)
    expect(noms.map(avecDe)).toEqual(noms.map(deOuD))
  })

  it.each([
    ['devis gratuit à {city}', 'Aubagne', 'devis gratuit à Aubagne'],
    ['À {city}, les communes autour de {city}', 'Aubagne', "À Aubagne, les communes autour d'Aubagne"],
    ['les communes autour de {city}', 'La Ciotat', 'les communes autour de La Ciotat'],
  ])('« %s », ville « %s » : « %s »', (texte, ville, attendu) => {
    expect(avecVille(texte, ville)).toBe(attendu)
  })
})

describe('ville et élision dans les textes des pages', () => {
  // Hyères demande « d' » malgré son h. Un hub sans ville remplit les textes des données avec « Marseille ».
  it.each(METIERS)('%s : aucun texte cassé, métadonnées, JSON-LD et messages WhatsApp compris', async (slug) => {
    const deService = deOuD(FR_SERVICES.find((s) => s.slug === slug)?.name ?? '').toLowerCase()
    for (const [page, metadonnees, adresse, phrases] of [
      [HubPage, metadonneesHub, slug, []],
      [HubPage, metadonneesHub, `${slug}-hyeres`, ["Nos artisans couvrent l'ensemble d'Hyères (57 000 habitants)"]],
      [ServicePage, metadonneesService, `${slug}-hyeres`, [
        `Nos prestations ${deService} à Hyères`,
        `Nos artisans règlent les problèmes les plus courants ${deService} dans la région.`,
        `Réponses aux questions les plus posées sur nos services ${deService}.`,
      ]],
      [UrgencePage, metadonneesUrgence, `${slug}-urgence-hyeres`, ["dans tous les quartiers d'Hyères (57 000 habitants)."]],
    ] as const) {
      const { texte, tout } = await rendre(page(params(adresse)))
      for (const phrase of phrases) expect(texte).toContain(phrase)
      expect(`${tout} ${JSON.stringify(await metadonnees(params(adresse)))}`.match(TEXTE_CASSE), `${page.name} ${adresse}`).toBeNull()
    }
  })

  it.each(FR_CITIES)('/fr/ville/$slug/ : aucun texte cassé', async ({ slug, name }) => {
    const { texte, tout } = await rendre(VillePage(params(slug)))
    expect(texte).toContain(`Nos artisans interviennent dans tous les quartiers ${deOuD(name)} et ses environs.`)
    expect(`${tout} ${JSON.stringify(await metadonneesVille(params(slug)))}`.match(TEXTE_CASSE)).toBeNull()
  })

  it.each(METIERS)('%s : la FAQPage des hubs est bien formée et reprend les questions affichées', async (slug) => {
    for (const adresse of [slug, `${slug}-hyeres`]) {
      const { texte, noeud } = await rendre(HubPage(params(adresse)))
      const questions = noeud('FAQPage')?.mainEntity ?? []
      expect(questions).toEqual(Array(4).fill(QUESTION))
      // La deuxième (« Quel est le délai d'intervention… ») n'est pas affichée : la montrer ou la retirer reste à décider.
      const [trouver, , ...duService] = questions
      expect(texte).toContain(trouver.name)
      for (const { name, acceptedAnswer } of duService) {
        expect(texte).toContain(name)
        expect(texte).toContain(acceptedAnswer.text)
      }
    }
  })

  it.each(METIERS)('%s : la FAQPage des pages services reprend toutes les questions et les réponses affichées', async (slug) => {
    const { texte, noeud } = await rendre(ServicePage(params(`${slug}-hyeres`)))
    const questions = noeud('FAQPage')?.mainEntity ?? []
    expect(questions).toEqual(Array(FR_SERVICES.find((s) => s.slug === slug)?.faqs.length).fill(QUESTION))
    for (const { name, acceptedAnswer } of questions) {
      expect(texte).toContain(name)
      expect(texte).toContain(acceptedAnswer.text)
    }
  })
})
