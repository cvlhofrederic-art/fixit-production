/**
 * Écran Estimation des matériaux du design final (components/dashboard/final/estimativa), monté avec son vrai hook, le vrai
 * catalogue et le vrai moteur : seul le réseau est simulé. Les calculs ont leurs propres tests (estimation-finale-calculs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', succes: vi.fn(), erreur: vi.fn(), attention: vi.fn(), copie: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur, warning: etat.attention } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }) } } }))

import EstimativaFinal from '@/components/dashboard/final/estimativa/EstimativaFinal'
import { estimateProject, getRecipesByCountry, recipeRegistry, type EstimationInput } from '@/lib/estimation-materiaux'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof EstimativaFinal>[0]
type Corps = Record<string, unknown>
const CALCUL = '/api/estimation/compute'
const ANALYSE = '/api/estimation/ai-extract-and-compute'
const nomDe = (id: string) => recipeRegistry[id].name
const DALLE = nomDe('dalle-ba-armee-st25c')
const MUR = nomDe('mur-parpaing-20')

const fiche = (plus: Corps = {}) => ({ id: 'fiche-1', company_name: 'Société Exemple', language: 'fr', categories: [], ...plus }) as unknown as Props['artisan']
let envois: { url: string; corps: Corps }[]
let repondre: (url: string, corps: Corps) => Response | Promise<Response>
const calculDuServeur = (corps: Corps) => Response.json(estimateProject(corps as unknown as EstimationInput, recipeRegistry))
/** Réponse de l'analyse, calculée par le vrai moteur. */
const analyse = (items: Corps[], plus: Corps = {}) => Response.json({
  extraction: { items, assumptions: [], questions: [], ...plus },
  result: items.length > 0 ? estimateProject({ items } as unknown as EstimationInput, recipeRegistry) : null,
})
const TROUVE = { recipeId: 'dalle-ba-armee-st25c', geometry: { area: 40, thickness: 0.12 } }

const ouvrir = (plus: Partial<Props> = {}) => render(<EstimativaFinal {...{ artisan: fiche(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus }} />)
const cliquer = (element: Element) => act(async () => { fireEvent.click(element) })
const appuyer = (nom: string | RegExp, dans: HTMLElement = document.body) => cliquer(within(dans).getByRole('button', { name: nom }))
const catalogue = () => [...document.querySelectorAll('.es-tb')]
const nomsDuCatalogue = () => catalogue().map((e) => e.querySelector('b')?.textContent)
const chercher = (texte: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: texte } })
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const saisir = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const formulaire = () => document.querySelector<HTMLFormElement>('.es-dim')
const valider = () => act(async () => { fireEvent.submit(formulaire()!) })
const travaux = () => [...document.querySelectorAll('.es-it li')].map((li) => [li.querySelector('b')?.textContent, propre(li.querySelector('small')?.textContent)])
const total = () => document.querySelector('.es-tt b')?.textContent
const resultat = () => document.querySelector<HTMLElement>('.es-res')
const calculer = () => appuyer(/^(Calculer les matériaux|Calcular os materiais)$/)
const nombres = () => [...document.querySelectorAll('.es-nums span')].map((e) => propre([...e.children].map((x) => x.textContent).join(' ')))

async function choisir(nom: string) {
  chercher(nom)
  await cliquer(catalogue().find((e) => e.querySelector('b')?.textContent === nom)!)
}
async function ajouter(nom: string, dimensions: Record<string, string>, etiquette = '') {
  await choisir(nom)
  if (etiquette) saisir(/^(Étiquette|Etiqueta)/, etiquette)
  for (const [libelle, valeur] of Object.entries(dimensions)) saisir(new RegExp(`^${libelle}`), valeur)
  await valider()
}
const uneDalle = (etiquette?: string) => ajouter(DALLE, { Longueur: '8', Largeur: '5', Épaisseur: '12' }, etiquette)
const unMur = () => ajouter(MUR, { Longueur: '10', Hauteur: '2.5' })
const decrire = async (texte = 'Une dalle de 40 m²') => {
  await appuyer('Description libre')
  fireEvent.change(champ('Décrivez les travaux'), { target: { value: texte } })
}
const boites = () => [...document.querySelectorAll('.es-livre:not(.es-hp) .dm-bx')].map((b) => [b.querySelector('h4')?.textContent, ...[...b.querySelectorAll('li')].map((li) => li.textContent)])

beforeEach(() => {
  vi.clearAllMocks()
  etat.locale = 'fr'
  etat.copie.mockResolvedValue(undefined)
  envois = []
  repondre = (_, corps) => calculDuServeur(corps)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: etat.copie } }))
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    const corps = JSON.parse(String(options.body)) as Corps
    envois.push({ url, corps })
    return repondre(url, corps)
  }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('choisir un ouvrage', () => {
  it('montre le catalogue du pays, douze ouvrages puis la suite, le clavier sur le premier ajouté', async () => {
    ouvrir()
    const total = getRecipesByCountry('FR').length
    expect(catalogue()).toHaveLength(12)
    expect(document.querySelector('.es-cat .kcount')?.textContent).toBe(String(total))
    await appuyer(`Afficher plus (${total - 12})`)
    expect(catalogue()).toHaveLength(24)
    await vi.waitFor(() => expect(document.activeElement).toBe(catalogue()[12]))
    chercher('zzz')
    expect(screen.getByText('Aucun ouvrage trouvé.')).toBeTruthy()
    chercher('pose')
    expect(catalogue().length).toBeLessThanOrEqual(12)
  })

  it('le pays de la fiche passe avant la langue de l’écran', () => {
    ouvrir({ artisan: fiche({ language: 'pt' }) })
    chercher('laje')
    expect(nomsDuCatalogue().join()).toMatch(/betão/)
    expect(document.querySelector('.sub')?.textContent).toContain('NP / LNEC')
  })

  it.each([['fr', 'fr', 'Rechercher : dalle, mur, carrelage…'], ['fr', 'pt', 'Rechercher : laje, parede, azulejo…'], ['pt', 'pt', 'Pesquisar: laje, parede, azulejo…']])(
    'écran en %s, fiche en %s : les exemples à taper existent dans le catalogue', (locale, language, attendu) => {
      etat.locale = locale
      ouvrir({ artisan: fiche({ language }) })
      expect(screen.getByRole<HTMLInputElement>('searchbox').placeholder).toBe(attendu)
      for (const mot of attendu.slice(attendu.indexOf(': ') + 2, -1).split(', ')) {
        chercher(mot)
        expect(catalogue()).not.toHaveLength(0)
      }
    })

  it('une catégorie vide dans la fiche ne casse pas l’écran', () => {
    ouvrir({ artisan: fiche({ categories: [null, 'peinture'] }) })
    expect(catalogue()).not.toHaveLength(0)
  })

  it('dit la norme et la description sous le nom', async () => {
    ouvrir()
    chercher(DALLE)
    expect(catalogue()[0].querySelector('small')?.textContent).toMatch(/DTU .+ · .+/)
  })

  it('une société limitée à ses métiers ne voit que les siens ; le super admin voit tout', () => {
    const { unmount } = ouvrir({ artisan: fiche({ categories: ['peinture'] }) })
    expect(within(screen.getByRole('group', { name: "Filtrer par corps d'état" })).queryByRole('button', { name: 'Maçonnerie' })).toBeNull()
    expect(nomsDuCatalogue()).not.toHaveLength(0)
    unmount()
    ouvrir({ artisan: fiche({ categories: ['peinture'] }), isAdminOverride: true })
    expect(within(screen.getByRole('group', { name: "Filtrer par corps d'état" })).getByRole('button', { name: 'Maçonnerie' })).toBeTruthy()
  })

  it('filtre par plusieurs corps d’état, puis efface tout', async () => {
    ouvrir()
    await appuyer('Peinture')
    await appuyer('Placo')
    const compte = Number(document.querySelector('.es-cat .kcount')?.textContent)
    expect(compte).toBe(getRecipesByCountry('FR').filter(({ trade }) => trade === 'peinture' || trade === 'placo').length)
    expect(screen.getByRole('button', { name: 'Peinture' }).getAttribute('aria-pressed')).toBe('true')
    await appuyer('Tout effacer')
    expect(screen.getByRole('button', { name: 'Toutes' }).getAttribute('aria-pressed')).toBe('true')
  })
})

describe('dimensions', () => {
  it('quantités et croquis suivent la saisie', async () => {
    ouvrir()
    await choisir(DALLE)
    expect(screen.getByText('Indiquez les dimensions pour voir les quantités')).toBeTruthy()
    saisir(/^Longueur/, '8'); saisir(/^Largeur/, '5'); saisir(/^Épaisseur/, '12')
    expect(nombres().slice(0, 2)).toEqual(['Surface 40 m²', 'Volume 4,80 m³'])
    expect(document.querySelector('.es-sk svg')).toBeTruthy()
  })

  it('dit ce qui manque, sans rien ajouter ni effacer', async () => {
    ouvrir()
    await choisir(DALLE)
    saisir(/^Longueur/, '8')
    await valider()
    expect(etat.attention).toHaveBeenCalledWith('Indiquez la largeur.')
    expect(document.activeElement).toBe(champ(/^Largeur/))
    expect(champ(/^Longueur/).value).toBe('8')
    expect(travaux()).toHaveLength(0)
  })

  it('ajoute l’ouvrage, ferme sa fiche et rend le clavier au catalogue', async () => {
    ouvrir()
    await choisir(DALLE)
    catalogue()[0].querySelector('b')?.closest('button')?.focus()
    await uneDalle('Garage')
    expect(travaux()).toEqual([[`${DALLE} · Garage`, 'Longueur 8 m · Largeur 5 m · Épaisseur 12 cm']])
    expect(formulaire()).toBeNull()
    expect(etat.succes).toHaveBeenCalledWith(`${DALLE} ajouté au chantier`)
  })

  it('Annuler ferme la fiche sans rien ajouter', async () => {
    ouvrir()
    await choisir(DALLE)
    await appuyer('Annuler')
    expect(formulaire()).toBeNull()
    expect(travaux()).toHaveLength(0)
  })

  it('le mur retire ses ouvertures', async () => {
    ouvrir()
    await choisir(MUR)
    saisir(/^Longueur/, '10'); saisir(/^Hauteur/, '3'); saisir(/^Ouvertures/, '2')
    expect(nombres().slice(0, 2)).toEqual(['Surface brute 30 m²', 'Surface nette 28 m²'])
  })
})

describe('travaux du chantier', () => {
  it('modifie un ouvrage ajouté, ses dimensions reprises', async () => {
    ouvrir()
    await uneDalle('Garage')
    await appuyer(`Modifier ${DALLE} · Garage`)
    expect([champ(/^Étiquette/).value, champ(/^Longueur/).value, champ(/^Épaisseur/).value]).toEqual(['Garage', '8', '12'])
    saisir(/^Longueur/, '9')
    await valider()
    expect(travaux()).toEqual([[`${DALLE} · Garage`, 'Longueur 9 m · Largeur 5 m · Épaisseur 12 cm']])
    expect(etat.succes).toHaveBeenLastCalledWith(`${DALLE} modifié`)
  })

  it('retirer un ouvrage ferme la fiche ouverte sur lui', async () => {
    ouvrir()
    await uneDalle()
    await appuyer(`Modifier ${DALLE}`)
    await appuyer(`Retirer ${DALLE}`)
    expect(formulaire()).toBeNull()
    expect(screen.getByText('Choisissez un ouvrage et indiquez les dimensions.')).toBeTruthy()
  })

  it('repartir de zéro demande confirmation et garde le nom du projet', async () => {
    ouvrir()
    fireEvent.change(champ('Nom du projet'), { target: { value: 'Maison' } })
    await uneDalle()
    await calculer()
    await appuyer('Repartir de zéro')
    expect(travaux()).toHaveLength(1)
    await appuyer('Repartir de zéro', screen.getByRole('alertdialog'))
    expect(travaux()).toHaveLength(0)
    expect(resultat()).toBeNull()
    expect(champ('Nom du projet').value).toBe('Maison')
  })
})

describe('calcul', () => {
  it('sans ouvrage, rien à calculer', () => {
    const { container } = ouvrir()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Calculer les matériaux' }).disabled).toBe(true)
    expect(indicateurs(container)).toEqual([
      'Ouvrages du chantier 0 Aucun ouvrage', 'Options à vérifier — à prendre selon leur condition', 'Matériaux à commander — Aucun ouvrage', 'Pertes moyennes — selon les paramètres avancés',
    ])
  })

  it('envoie les ouvrages, leurs étiquettes, les réglages et le pays, puis montre chaque matériau', async () => {
    const { container } = ouvrir()
    fireEvent.change(champ('Nom du projet'), { target: { value: 'Maison' } })
    await uneDalle('Garage')
    await unMur()
    expect(total()).toBe('à calculer')
    await appuyer(/^Difficile/)
    await calculer()
    expect(envois).toHaveLength(1)
    expect(envois[0]).toMatchObject({ url: CALCUL, corps: {
      projectName: 'Maison', country: 'FR', chantierProfile: { difficulty: 'difficile', size: 'moyen', workforceLevel: 'mixte' },
      items: [{ recipeId: 'dalle-ba-armee-st25c', label: 'Garage', geometry: { length: 8, width: 5, thickness: 0.12 } }, { recipeId: 'mur-parpaing-20', geometry: { length: 10, height: 2.5 } }],
    } })
    const attendu = estimateProject(envois[0].corps as unknown as EstimationInput, recipeRegistry).aggregated
    const requis = attendu.filter(({ optional }) => !optional)
    expect([...resultat()!.querySelectorAll('.es-m')]).toHaveLength(attendu.length)
    expect(total()).toBe(String(requis.length))
    expect(indicateurs(container)[2]).toMatch(new RegExp(`^Matériaux à commander ${requis.length} `))
    expect(indicateurs(container)[1]).toMatch(new RegExp(`^Options à vérifier ${attendu.length - requis.length} `))
    expect(document.querySelector('.es-hl li')).toBeTruthy()
  })

  it('aucun prix nulle part', async () => {
    const { container } = ouvrir()
    await uneDalle()
    await calculer()
    expect(paroles(container).filter((texte) => /€|\bHT\b|\bTTC\b|prix|coût/i.test(texte))).toEqual([])
  })

  it.each<[string, () => Promise<unknown>]>([
    ['un réglage', () => appuyer(/^Difficile/)],
    ['un ouvrage ajouté', () => unMur()],
    ['un ouvrage retiré', () => appuyer(`Retirer ${MUR}`)],
    ['un ouvrage modifié', async () => { await appuyer(`Modifier ${DALLE}`); saisir(/^Longueur/, '20'); await valider() }],
  ])('un résultat périmé par %s n’est plus montré', async (_, changer) => {
    const { container } = ouvrir()
    await uneDalle()
    await unMur()
    await calculer()
    expect(resultat()).toBeTruthy()
    await changer()
    expect(resultat()).toBeNull()
    expect(total()).toBe('à calculer')
    expect(indicateurs(container)[2]).toContain('—')
    await calculer()
    expect(resultat()).toBeTruthy()
  })

  it.each<[string, () => Promise<unknown>]>([
    ['de réglage', () => appuyer(/^Petit/)], ['de la liste', unMur],
  ])('un résultat arrivé après un changement %s n’est pas montré', async (_, changer) => {
    let arriver = (): void => {}
    repondre = (__, corps) => new Promise((resolve) => { arriver = () => resolve(calculDuServeur(corps)) })
    ouvrir()
    await uneDalle()
    await calculer()
    await appuyer('Calcul en cours…')
    expect(envois).toHaveLength(1)
    await changer()
    await act(async () => { arriver() })
    expect(resultat()).toBeNull()
    expect(total()).toBe('à calculer')
  })

  it('un échec garde les ouvrages et dit pourquoi, un nouvel essai efface le message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    ouvrir()
    await uneDalle()
    repondre = () => Response.json({ error: 'Internal error' }, { status: 500 })
    await calculer()
    expect(screen.getByRole('alert').textContent).toBe("Calcul non faitLe calcul n'a pas abouti. Réessayez dans un instant.")
    expect(travaux()).toHaveLength(1)
    repondre = () => { throw new TypeError('Failed to fetch') }
    await calculer()
    expect(screen.getByRole('alert').textContent).toContain('Pas de réponse du serveur')
    repondre = (_, corps) => calculDuServeur(corps)
    await calculer()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(resultat()).toBeTruthy()
  })

  it('signale ce que le moteur a relevé', async () => {
    ouvrir()
    await ajouter(DALLE, { Longueur: '8', Largeur: '5', Épaisseur: '2' })
    await calculer()
    expect(screen.getByRole('heading', { name: 'À vérifier' })).toBeTruthy()
    expect(screen.getByText(/épaisseur de 2 cm, sous le minimum de/).textContent).toContain(DALLE)
  })

  it('aucun ouvrage calculable : l’écran le dit et propose de recalculer, sans tableau vide ni zéro', async () => {
    repondre = () => analyse([{ recipeId: 'dalle-ba-armee-st25c', geometry: {} }])
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    expect(screen.getByText(/dimensions insuffisantes/)).toBeTruthy()
    expect(resultat()).toBeNull()
    expect(document.querySelector('.es-r2')).toBeNull()
    for (const carte of indicateurs(document.body).slice(1)) expect(carte).toContain('—')
    expect(screen.getByRole('button', { name: 'Calculer les matériaux' })).toBeTruthy()
  })

  it('un matériau que le moteur n’a pas pu compter n’affiche pas zéro', async () => {
    repondre = () => analyse([{ recipeId: 'parede-pladur-hidrofuga-pt', geometry: { area: 10 } }])
    ouvrir({ artisan: fiche({ language: 'pt' }) })
    await decrire()
    await appuyer('Analyser et calculer')
    const sansQuantite = [...document.querySelectorAll('.es-m')].filter((e) => e.querySelector('.es-mq')?.textContent === '—')
    expect(sansQuantite).not.toHaveLength(0)
    for (const ligne of sansQuantite) expect(ligne.querySelector('.es-md span')?.textContent).toBe('Théorique —')
    expect(document.querySelector('.es-res')?.textContent).not.toMatch(/(?<![\d,])0 (ml|m²|kg|u)/)
  })

  it('copie la liste ; un refus du navigateur se dit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    ouvrir()
    await uneDalle()
    await calculer()
    await appuyer('Copier la liste')
    expect(etat.copie.mock.calls[0][0]).toMatch(/^Estimation des matériaux\n\n/)
    expect(etat.succes).toHaveBeenLastCalledWith('Liste copiée')
    etat.copie.mockRejectedValue(new Error('refusé'))
    await appuyer('Copier la liste')
    expect(etat.erreur).toHaveBeenCalledWith('Impossible de copier')
  })

  it('les bulles nomment chaque part', async () => {
    const { container } = ouvrir()
    await uneDalle()
    await calculer()
    poserLesMiniGraphiques()
    const cartes = [...container.querySelectorAll('.kpi')]
    expect(bulles(cartes[0]).map(([, texte]) => texte)).toEqual(['Maçonnerie · 1 ouvrage'])
    const matieres = recipeRegistry['dalle-ba-armee-st25c'].materials
    const enOption = matieres.filter(({ optional }) => optional).length
    expect(bulles(cartes[1]).map(([, texte]) => texte)).toEqual([`À commander · ${matieres.length - enOption} matériaux`, `En option · ${enOption} matériaux`])
    expect(bulles(cartes[2]).every(([, texte]) => /· \d+ matéria(?:u|ux)$/.test(texte ?? ''))).toBe(true)
  })
})

describe('description libre', () => {
  it('envoie la description, la langue de l’écran et le pays, puis montre ce qui a été trouvé', async () => {
    repondre = () => analyse([TROUVE], { assumptions: ['Recettes hors scope pays FR ignorées : laje'], questions: ['Le sol est-il argileux ?'] })
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    expect(envois[0]).toMatchObject({ url: ANALYSE, corps: { description: 'Une dalle de 40 m²', country: 'FR', locale: 'fr' } })
    expect(boites()).toEqual([
      ['1 ouvrage trouvé'], ["Hypothèses de l'IA", "Ouvrages du catalogue d'un autre pays, écartés : laje."], ["L'IA a des questions", 'Le sol est-il argileux ?'],
    ].map(([titre, ...reste]) => [expect.stringMatching(new RegExp(`^${titre.replaceAll(' ', '\\s')}$`)), ...reste]))
    expect(propre(document.querySelector('.es-ac small')?.textContent)).toBe('Surface 40 m² · Épaisseur 12 cm')
    expect(resultat()).toBeTruthy()
  })

  it('n’envoie que les métiers que l’analyse connaît', async () => {
    repondre = () => analyse([TROUVE])
    ouvrir({ artisan: fiche({ categories: ['metallerie', 'maconnerie'] }) })
    await decrire()
    await appuyer('Analyser et calculer')
    const metiers = envois[0].corps.trades as string[]
    expect(metiers).toContain('maconnerie')
    expect(metiers).not.toContain('metallerie')
  })

  it('des métiers que l’analyse ne connaît pas, ou sans ouvrage dans le pays : rien ne part', async () => {
    ouvrir({ artisan: fiche({ language: 'pt', categories: ['menuiserie'] }) })
    await decrire('Uma porta interior')
    await appuyer('Analyser et calculer')
    expect(etat.attention).toHaveBeenLastCalledWith("L'IA ne connaît pas ces corps d'état. Utilisez le formulaire.")
    expect(envois).toHaveLength(0)
  })

  it('une description trop courte ne part pas ; l’exemple n’écrase pas un texte', async () => {
    ouvrir()
    await decrire('mur')
    await appuyer('Analyser et calculer')
    expect(etat.attention).toHaveBeenLastCalledWith('Décrivez les travaux.')
    await appuyer('Utiliser un exemple')
    expect(champ('Décrivez les travaux').value).toBe('mur')
    fireEvent.change(champ('Décrivez les travaux'), { target: { value: '' } })
    await appuyer('Utiliser un exemple')
    expect(champ('Décrivez les travaux').value).toMatch(/dalle/)
    expect(envois).toHaveLength(0)
  })

  it('aucun ouvrage trouvé : le dit et garde le chantier et son calcul', async () => {
    repondre = (url, corps) => (url === ANALYSE ? analyse([]) : calculDuServeur(corps))
    ouvrir()
    await uneDalle()
    await calculer()
    await decrire('Bonjour à tous')
    await appuyer('Analyser et calculer')
    await appuyer('Analyser et remplacer')
    expect(boites()).toEqual([["L'IA a besoin de plus d'informations", expect.stringMatching(/^Indiquez chaque ouvrage/)]])
    // Le calcul du formulaire n'est pas celui de cette description.
    expect(resultat()).toBeNull()
    await appuyer('Formulaire')
    expect(travaux()).toHaveLength(1)
    expect(resultat()).toBeTruthy()
  })

  it('des ouvrages saisis à la main ne sont remplacés qu’avec l’accord', async () => {
    repondre = () => analyse([TROUVE])
    ouvrir()
    await unMur()
    await decrire()
    await appuyer('Analyser et calculer')
    expect(envois).toHaveLength(0)
    expect(screen.getByRole('dialog').textContent).toMatch(/Le chantier a déjà 1 ouvrage\. .* prendront sa place\./)
    await appuyer('Annuler', screen.getByRole('dialog'))
    expect(envois).toHaveLength(0)
    await appuyer('Analyser et calculer')
    await appuyer('Analyser et remplacer')
    expect(envois).toHaveLength(1)
    await appuyer('Formulaire')
    expect(travaux().map(([nom]) => nom)).toEqual([DALLE])
  })

  it('une seconde analyse remplace la première sans rien demander', async () => {
    repondre = () => analyse([TROUVE])
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    await appuyer('Analyser et calculer')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(envois).toHaveLength(2)
  })

  it('un chantier changé pendant l’analyse n’est pas écrasé', async () => {
    let arriver = (): void => {}
    repondre = () => new Promise((resolve) => { arriver = () => resolve(analyse([TROUVE])) })
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    await appuyer('Analyse en cours…')
    expect(envois).toHaveLength(1)
    await appuyer('Formulaire')
    await unMur()
    await act(async () => { arriver() })
    expect(travaux().map(([nom]) => nom)).toEqual([MUR])
    expect(etat.attention).toHaveBeenLastCalledWith("Le chantier a changé pendant l'analyse. Relancez-la.")
  })

  it('des réglages changés pendant l’analyse restent, et le calcul est à refaire', async () => {
    let arriver = (): void => {}
    repondre = (url, corps) => (url === ANALYSE ? new Promise((resolve) => { arriver = () => resolve(analyse([TROUVE])) }) : calculDuServeur(corps))
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    await appuyer('Formulaire')
    await appuyer(/^Difficile/)
    await act(async () => { arriver() })
    expect(screen.getByRole('button', { name: /^Difficile/ }).getAttribute('aria-pressed')).toBe('true')
    expect(travaux()).toHaveLength(1)
    expect(resultat()).toBeNull()
    await calculer()
    expect(envois[1].corps.chantierProfile).toMatchObject({ difficulty: 'difficile' })
    expect(resultat()).toBeTruthy()
  })

  it('écran quitté pendant l’analyse : aucun ouvrage n’est annoncé', async () => {
    let arriver = (): void => {}
    repondre = () => new Promise((resolve) => { arriver = () => resolve(analyse([TROUVE])) })
    const { unmount } = ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    unmount()
    await act(async () => { arriver() })
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('une seconde analyse en échec laisse les ouvrages et le calcul de la première', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    repondre = () => analyse([TROUVE], { assumptions: ['Hypothèse gardée'] })
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    repondre = () => Response.json({ error: 'panne' }, { status: 500 })
    await appuyer('Analyser et calculer')
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(document.querySelectorAll('.es-ac')).toHaveLength(1)
    expect(screen.getByText('Hypothèse gardée')).toBeTruthy()
    expect(resultat()).toBeTruthy()
  })

  it('un ouvrage trouvé se modifie et se recalcule sans quitter l’onglet', async () => {
    repondre = (url, corps) => (url === ANALYSE ? analyse([TROUVE]) : calculDuServeur(corps))
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    await appuyer(`Modifier ${DALLE}`)
    saisir(/^Surface/, '50')
    await valider()
    expect(resultat()).toBeNull()
    await calculer()
    expect(envois[1].corps.items).toMatchObject([{ geometry: { area: 50, thickness: 0.12 } }])
    expect(resultat()).toBeTruthy()
  })

  it('un échec garde le texte et dit pourquoi', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    repondre = () => Response.json({ error: 'Rate limit' }, { status: 429 })
    ouvrir()
    await decrire()
    await appuyer('Analyser et calculer')
    expect(screen.getByRole('alert').textContent).toContain('Trop de demandes à la suite')
    expect(champ('Décrivez les travaux').value).toBe('Une dalle de 40 m²')
  })
})

describe('droits et langue', () => {
  it('un compte en lecture seule le voit, et garde l’outil : rien n’est enregistré', async () => {
    ouvrir({ droits: ferme({ modules: ['estimation_materiaux'] }) })
    expect(screen.getByText('Lecture seule')).toBeTruthy()
    expect(screen.getByText('Non enregistré')).toBeTruthy()
    await uneDalle()
    await calculer()
    expect(resultat()).toBeTruthy()
  })

  it('en portugais, aucun texte français, avertissements et raisons des pertes compris', async () => {
    etat.locale = 'pt'
    const { container } = ouvrir({ artisan: fiche({ language: 'pt' }) })
    const LAJE = nomDe('laje-ba-terreno-pt')
    await ajouter(LAJE, { Superfície: '40', Espessura: '1' })
    await appuyer(/^Difícil/)
    await calculer()
    expect(resultat()).toBeTruthy()
    expect(screen.getByText(/espessura de 1 cm, abaixo do mínimo de/)).toBeTruthy()
    const FRANCAIS = /\b(?:les?|des|du|une|avec|pour|sans|matériaux?|ouvrages?|chantier|pertes|calculer|épaisseur|surface|vérifier)\b/i
    expect(paroles(container).filter((texte) => FRANCAIS.test(texte))).toEqual([])
    await appuyer('Descrição livre')
    expect(paroles(container).filter((texte) => FRANCAIS.test(texte))).toEqual([])
  })
})
