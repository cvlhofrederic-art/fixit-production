// Écran actuel « Estimation des matériaux » (EstimationMateriauxSection) : ce qu'il fait aujourd'hui, écrit avant de sortir
// sa logique dans un hook partagé avec l'écran du design final. Les textes portugais ont leurs essais dans
// i18n-pt-modules-partages-2.test.tsx.

import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { session } = vi.hoisted(() => ({ session: { valeur: { access_token: 'jeton-essai' } as { access_token: string } | null } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: session.valeur } }) } } }))
const { langue } = vi.hoisted(() => ({ langue: { valeur: 'fr' } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.valeur }))

import EstimationMateriauxSection from '@/components/dashboard/EstimationMateriauxSection'
import { getRecipesByCountry, type EstimationResult, type Recipe } from '@/lib/estimation-materiaux'

const RECETTES = getRecipesByCountry('FR')
const recette = (id: string): Recipe => RECETTES.find((r) => r.id === id)!
const DALLE = recette('dalle-ba-armee-st25c')
const MUR = recette('mur-parpaing-20')
const BETON = recette('beton-c25-350')
const SEMELLE = recette('semelle-filante-ba')
const LAVABO = recette('plomberie-lavabo')

const RESULTAT = {
  computedAt: '2026-01-01T00:00:00Z', items: [], warnings: [], hypothesesACommuniquer: [], aggregated: [],
  humanSummary: ['─── OUVRAGE PRINCIPAL ───', 'Béton : 2.00 m3'],
} as EstimationResult

type Demande = { url: string; entetes: Record<string, string>; corps: Record<string, unknown> }
const demandes: Demande[] = []
let repondre: (url: string) => Response | Promise<Response>
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })

beforeEach(() => {
  demandes.length = 0
  langue.valeur = 'fr'
  session.valeur = { access_token: 'jeton-essai' }
  repondre = () => json(RESULTAT)
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    demandes.push({ url, entetes: options.headers as Record<string, string>, corps: JSON.parse(options.body as string) })
    return repondre(url)
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Proprietes = ComponentProps<typeof EstimationMateriauxSection>
const afficher = (proprietes: Proprietes = {}) => render(<EstimationMateriauxSection artisan={{ categories: [] }} {...proprietes} />)
const cliquer = async (element: Element) => { await act(async () => { fireEvent.click(element) }) }
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const recherche = () => screen.getByPlaceholderText(/Rechercher un ouvrage/)
const chercher = (texte: string) => fireEvent.change(recherche(), { target: { value: texte } })
const trouves = () => [...document.querySelectorAll('.search-result .sr-name')].map((e) => e.textContent)
const champ = (nom: string) => screen.getByText(nom, { selector: '.param-panel label' }).parentElement!.querySelector('input')!
const saisir = (nom: string, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
const recapitulatif = () => document.querySelector('.param-summary')?.textContent
const ouvrages = () => [...document.querySelectorAll('.item')].map((e) => [
  e.querySelector('.item-title')!.textContent, e.querySelector('.item-dims')!.textContent])
const resultat = () => screen.queryByRole('heading', { name: /Matériaux nécessaires/ })

async function choisir(r: Recipe) {
  chercher(r.name)
  await cliquer(within(document.querySelector('.search-results') as HTMLElement).getByText(r.name))
}
async function ajouter(r: Recipe, dimensions: Record<string, string>) {
  await choisir(r)
  for (const [nom, valeur] of Object.entries(dimensions)) saisir(nom, valeur)
  await cliquer(bouton('+ Ajouter au chantier'))
}
const calculer = () => cliquer(bouton('Calculer les matériaux'))

describe('choisir un ouvrage', () => {
  it('rien avant une recherche, puis huit ouvrages au plus, du pays seulement', () => {
    afficher({ pays: 'FR' })
    expect(trouves()).toEqual([])
    chercher('pose')
    expect(trouves()).toHaveLength(8)
    chercher('Laje de betão armado em terreno')
    expect(trouves()).toEqual([])
  })

  it('le pays de la fiche passe avant la langue de l’écran', () => {
    afficher({ pays: 'PT' })
    chercher('laje')
    expect(trouves().join()).toMatch(/betão/)
  })

  it.each([
    ['ses catégories', { categories: ['Plomberie'], specialite: 'peinture', naf_code: '43.34Z' }, ['Plomberie sanitaire', 'Assainissement']],
    ['sinon sa spécialité', { categories: [], specialite: 'plaquiste' }, ['Placo', 'Isolation thermique']],
    ['sinon son code NAF', { naf_code: '43.21A' }, ['Électricité', 'Courants faibles']],
    ['une rénovation couvre neuf corps d’état', { categories: ['Rénovation'] }, ['Maçonnerie', 'Placo', 'Peinture', 'Électricité', 'Plomberie sanitaire',
      'Façade / bardage', 'Couverture', 'Charpente bois', 'Zinguerie']],
  ])('corps d’état de la société : %s', (_, artisan, attendus) => {
    afficher({ artisan })
    const pastilles = [...document.querySelectorAll('.ia-trade-chip')].map((e) => e.textContent!.replace(/^\S+ /, ''))
    expect(pastilles).toEqual(attendus)
  })

  it('tous les corps d’état sans métier connu, et pour le super admin', () => {
    const { unmount } = afficher({ artisan: { categories: ['inconnue'] } })
    expect(document.querySelectorAll('.ia-trade-chip')).toHaveLength(29)
    unmount()
    afficher({ artisan: { categories: ['plomberie'] }, isAdminOverride: true })
    expect(document.querySelectorAll('.ia-trade-chip')).toHaveLength(29)
  })

  it('la recherche reste dans ces corps d’état, puis dans ceux choisis, jusqu’à « Tout effacer »', async () => {
    afficher({ artisan: { categories: ['toiture'] } })
    chercher(LAVABO.name)
    expect(trouves()).toEqual([])
    chercher('pose')
    const tous = trouves()
    await cliquer(bouton(/Zinguerie/))
    expect(document.querySelector('.ia-trade-hint')).toHaveTextContent('1 / 4')
    const zinguerie = trouves()
    expect(zinguerie).not.toEqual(tous)
    expect(zinguerie.every((nom) => RECETTES.find((r) => r.name === nom)?.trade === 'zinguerie')).toBe(true)
    await cliquer(bouton('✕ Tout effacer'))
    expect(trouves()).toEqual(tous)
  })
})

describe('dimensions', () => {
  it('au volume : longueur, largeur et épaisseur en centimètres', async () => {
    afficher()
    await choisir(BETON)
    saisir('Longueur', '6')
    saisir('Largeur', '4')
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(screen.getByText('Indique longueur+largeur+épaisseur, surface+épaisseur, ou volume.')).toBeInTheDocument()
    saisir('Épaisseur', '15')
    expect(recapitulatif()).toBe('📐Surface : 24 m² · Volume : 3,6 m³')
    saisir('Libellé (optionnel)', ' Garage ')
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(ouvrages()).toEqual([['Garage', '6 × 4 m · épaisseur 15 cm']])
    await calculer()
    expect(demandes[0].corps.items).toEqual([{ recipeId: BETON.id, label: 'Garage', geometry: { length: 6, width: 4, thickness: 0.15 } }])
  })

  it('à la surface, avec l’aide sur l’épaisseur', async () => {
    afficher()
    await choisir(DALLE)
    expect(document.querySelector('.hint')).toHaveTextContent(/^entre \d+ et \d+ cm \(.+\)$/)
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(screen.getByText('Indique la surface.')).toBeInTheDocument()
    saisir('Surface', '20')
    saisir('Épaisseur', '12')
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(ouvrages()).toEqual([[DALLE.name, '20 m²']])
    await calculer()
    expect(demandes[0].corps.items).toEqual([{ recipeId: DALLE.id, geometry: { area: 20, thickness: 0.12 } }])
  })

  it('au mur, au mètre et à l’unité', async () => {
    afficher()
    await choisir(MUR)
    saisir('Longueur', '10')
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(screen.getByText('Indique longueur×hauteur ou surface.')).toBeInTheDocument()
    saisir('Hauteur', '2.5')
    saisir('Ouvertures', '3')
    expect(recapitulatif()).toBe('📐Brute : 25 m² · Nette : 22 m²')
    await cliquer(bouton('+ Ajouter au chantier'))
    await choisir(SEMELLE)
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(screen.getByText('Indique la longueur.')).toBeInTheDocument()
    saisir('Longueur', '10')
    await cliquer(bouton('+ Ajouter au chantier'))
    await choisir(LAVABO)
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(screen.getByText('Indique la quantité.')).toBeInTheDocument()
    saisir('Nombre', '2')
    await cliquer(bouton('+ Ajouter au chantier'))
    expect(ouvrages()).toEqual([[MUR.name, '10 × 2,5 m · ouvertures 3 m²'], [SEMELLE.name, '10 ml'], [LAVABO.name, '2 u']])
    await calculer()
    expect(demandes[0].corps.items).toEqual([
      { recipeId: MUR.id, geometry: { length: 10, height: 2.5, openings: 3 } },
      { recipeId: SEMELLE.id, geometry: { length: 10 } },
      { recipeId: LAVABO.id, geometry: { count: 2 } },
    ])
  })

  it('« Annuler » n’ajoute rien', async () => {
    afficher()
    await choisir(BETON)
    await cliquer(bouton('Annuler'))
    expect(document.querySelector('.param-panel')).toBeNull()
    expect(ouvrages()).toEqual([])
  })

  it('modifier garde l’ouvrage à sa place, avec ses dimensions déjà remplies', async () => {
    afficher()
    await ajouter(SEMELLE, { Longueur: '10' })
    await ajouter(LAVABO, { Nombre: '2' })
    await cliquer(screen.getAllByTitle('Modifier')[0])
    expect(champ('Longueur')).toHaveValue(10)
    saisir('Longueur', '12.5')
    await cliquer(bouton('Enregistrer les modifications'))
    expect(ouvrages()).toEqual([[SEMELLE.name, '12,5 ml'], [LAVABO.name, '2 u']])
  })
})

describe('calcul', () => {
  it('sans ouvrage, le bouton est inactif', () => {
    afficher()
    expect(bouton('Calculer les matériaux')).toBeDisabled()
  })

  it('envoie le nom, le pays, les réglages et le jeton, puis montre le résultat', async () => {
    afficher({ pays: 'FR' })
    fireEvent.change(screen.getByPlaceholderText('Nommer le projet…'), { target: { value: ' Maison ' } })
    await ajouter(LAVABO, { Nombre: '1' })
    const [difficulte, taille, equipe] = screen.getAllByRole('combobox', { hidden: true })
    fireEvent.change(difficulte, { target: { value: 'difficile' } })
    fireEvent.change(taille, { target: { value: 'petit' } })
    fireEvent.change(equipe, { target: { value: 'apprenti' } })
    await calculer()
    expect(demandes).toHaveLength(1)
    expect(demandes[0].url).toBe('/api/estimation/compute')
    expect(demandes[0].entetes.Authorization).toBe('Bearer jeton-essai')
    expect(demandes[0].corps).toMatchObject({
      projectName: 'Maison', country: 'FR',
      chantierProfile: { difficulty: 'difficile', size: 'petit', workforceLevel: 'apprenti', complexShapes: false, isPistoletPainting: false },
    })
    expect(resultat()).toBeInTheDocument()
  })

  it('sans session, aucun jeton', async () => {
    session.valeur = null
    afficher()
    await ajouter(LAVABO, { Nombre: '1' })
    await calculer()
    expect(demandes[0].entetes.Authorization).toBeUndefined()
  })

  it('ajouter, modifier ou retirer un ouvrage efface le résultat ; changer un réglage le garde', async () => {
    afficher()
    await ajouter(LAVABO, { Nombre: '1' })
    await calculer()
    fireEvent.change(screen.getAllByRole('combobox', { hidden: true })[0], { target: { value: 'difficile' } })
    expect(resultat()).toBeInTheDocument()
    await ajouter(SEMELLE, { Longueur: '4' })
    expect(resultat()).toBeNull()
    await calculer()
    await cliquer(screen.getAllByTitle('Modifier')[0])
    expect(resultat()).toBeInTheDocument()
    await cliquer(bouton('Enregistrer les modifications'))
    expect(resultat()).toBeNull()
    await calculer()
    await cliquer(screen.getAllByRole('button', { name: 'Supprimer' })[0])
    expect(resultat()).toBeNull()
    expect(ouvrages()).toEqual([[SEMELLE.name, '4 ml']])
  })

  it.each([
    ['le message du serveur', () => json({ error: 'Entrée invalide' }, 400), 'Entrée invalide'],
    ['sinon une phrase simple', () => json({}, 500), 'Erreur de calcul'],
    ['une panne de réseau', () => Promise.reject(new Error('réseau coupé')), 'réseau coupé'],
  ])('un échec montre %s et garde les ouvrages', async (_, reponse, message) => {
    afficher()
    await ajouter(LAVABO, { Nombre: '1' })
    repondre = reponse
    await calculer()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(resultat()).toBeNull()
    expect(ouvrages()).toHaveLength(1)
    expect(bouton('Calculer les matériaux')).toBeEnabled()
  })
})

describe('liste copiée', () => {
  it('le résumé du calcul, une ligne par matériau, confirmé deux secondes', async () => {
    const ecrire = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: ecrire } })
    afficher()
    await ajouter(LAVABO, { Nombre: '1' })
    await calculer()
    vi.useFakeTimers()
    await cliquer(bouton('📋 Copier la liste'))
    expect(ecrire).toHaveBeenCalledWith('─── OUVRAGE PRINCIPAL ───\nBéton : 2.00 m3')
    expect(bouton('📋 ✓ Copié !')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(bouton('📋 Copier la liste')).toBeInTheDocument()
  })
})

describe('description libre', () => {
  const EXTRACTION = {
    extraction: {
      items: [{ recipeId: DALLE.id, geometry: { length: 6, width: 4, thickness: 0.12 }, label: 'Terrasse' }, { recipeId: 'laje-ba-terreno-pt', geometry: { area: 3 } }],
      assumptions: ['Béton prêt à l’emploi'], questions: ['Quel sol ?'],
    },
    result: RESULTAT,
  }
  async function analyser(texte: string) {
    await cliquer(bouton('Description libre'))
    fireEvent.change(screen.getByPlaceholderText(/^Ex : Je dois faire/), { target: { value: texte } })
    await cliquer(bouton('Analyser et calculer'))
  }

  it('sans texte, le bouton est inactif', async () => {
    afficher()
    await cliquer(bouton('Description libre'))
    expect(bouton('Analyser et calculer')).toBeDisabled()
  })

  it('remplace les ouvrages par ceux trouvés dans le pays, avec hypothèses et questions', async () => {
    afficher({ artisan: { categories: ['maconnerie'] }, pays: 'FR' })
    await ajouter(SEMELLE, { Longueur: '4' })
    repondre = () => json(EXTRACTION)
    await analyser(' une dalle ')
    expect(demandes[0].url).toBe('/api/estimation/ai-extract-and-compute')
    expect(demandes[0].entetes.Authorization).toBe('Bearer jeton-essai')
    expect(demandes[0].corps).toEqual({
      description: 'une dalle', country: 'FR', locale: 'fr', trades: ['maconnerie', 'vrd'],
      profileFallback: { difficulty: 'standard', size: 'moyen', workforceLevel: 'mixte', complexShapes: false, isPistoletPainting: false },
    })
    expect(ouvrages()).toEqual([['Terrasse', '6 × 4 m']])
    expect(screen.getByText('• Béton prêt à l’emploi')).toBeInTheDocument()
    expect(screen.getByText('• Quel sol ?')).toBeInTheDocument()
    expect(resultat()).toBeInTheDocument()
  })

  it('l’artisan, sans pays de fiche, n’envoie pas la langue ; le super admin, aucun corps d’état', async () => {
    afficher({ isAdminOverride: true })
    repondre = () => json(EXTRACTION)
    await analyser('une dalle')
    expect(demandes[0].corps).not.toHaveProperty('locale')
    expect(demandes[0].corps).not.toHaveProperty('trades')
  })

  it('aucun ouvrage trouvé : pas de résultat, les questions restent', async () => {
    afficher()
    repondre = () => json({ extraction: { items: [], assumptions: [], questions: ['Quelle surface ?'] }, result: null, error: 'Aucun ouvrage' })
    await analyser('des travaux')
    expect(resultat()).toBeNull()
    expect(screen.getByText('• Quelle surface ?')).toBeInTheDocument()
  })

  it('un échec garde le texte et la liste', async () => {
    afficher()
    await ajouter(LAVABO, { Nombre: '1' })
    repondre = () => json({}, 500)
    await analyser('une dalle')
    expect(screen.getByText('Erreur IA')).toBeInTheDocument()
    expect(ouvrages()).toHaveLength(1)
    expect(screen.getByDisplayValue('une dalle')).toBeInTheDocument()
  })

  it('un ouvrage trouvé se modifie et se retire dans cet onglet', async () => {
    afficher()
    repondre = () => json(EXTRACTION)
    await analyser('une dalle')
    await cliquer(screen.getByTitle('Modifier'))
    expect(document.querySelector('.param-panel')).not.toBeNull()
    await cliquer(bouton('Fermer'))
    await cliquer(bouton('Supprimer'))
    expect(ouvrages()).toEqual([])
    expect(resultat()).toBeNull()
  })
})
