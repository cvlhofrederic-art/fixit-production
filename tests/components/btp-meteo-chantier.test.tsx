// Météo chantiers, écran d'avant le design final : ce qu'il charge, garde et dit. Écrits sur l'écran d'un seul tenant, avant
// que sa logique ne parte dans useMeteoObras (26/12/2026). Réseau et données simulés ; adresses fictives.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Reponse = () => Response | Promise<Response>

const etat = vi.hoisted(() => ({
  chantiers: [] as Array<Record<string, unknown>>,
  erreur: null as string | null,
  devisEnPanne: false,
}))

vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: etat.chantiers, loading: false, error: etat.erreur }) }))
vi.mock('@/lib/btp/geocodage', async (original) => ({ ...(await original<typeof import('@/lib/btp/geocodage')>()), geocoderAdresse: vi.fn(async () => null) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) } } }))
vi.mock('@/lib/documents/societe-client', () => ({
  lireDocumentsDesChantiers: async () => (etat.devisEnPanne
    ? { ok: false, message: 'refus' }
    : { ok: true, valeur: { devis: [{ id: 'd1', numero: 'D-1', client_name: 'Client Un', lieu_intervention: '1 rue des Pins, 13008 Marseille' }] } }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))

import { MeteoChantierSection } from '@/components/dashboard/btp/MeteoChantierSection'
import { geocoderAdresse } from '@/lib/btp/geocodage'

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const JOURS = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
interface Mesures { max?: number[]; min?: number[]; pluie?: number[]; vent?: number[] }
const semaine = (mesure: number, propres: number[] = []) => JOURS.map((_, i) => propres[i] ?? mesure)
const previsions = ({ max, min, pluie, vent }: Mesures = {}): Reponse => () => json({
  daily: {
    time: JOURS, temperature_2m_max: semaine(15, max), temperature_2m_min: semaine(8, min), precipitation_sum: semaine(0, pluie),
    wind_speed_10m_max: semaine(10, vent), weather_code: semaine(1),
  },
})
/** Chaque chantier a sa latitude : la réponse du service en dépend. */
const chantier = (id: string, latitude: unknown, plus = {}) => ({ id, titre: `Chantier ${id}`, adresse: `1 rue ${id}`, ville: 'Lyon', codePostal: '69003', statut: 'En cours', latitude, longitude: 4, ...plus })

let reponses: Record<string, Reponse>
let appels: URL[]
const demandees = () => appels.filter(({ hostname }) => hostname === 'api.open-meteo.com')

beforeEach(() => {
  localStorage.clear()
  vi.mocked(geocoderAdresse).mockClear()
  Object.assign(etat, { chantiers: [], erreur: null, devisEnPanne: false })
  reponses = {}
  appels = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse) => {
    const url = new URL(String(adresse))
    appels.push(url)
    return (reponses[url.searchParams.get('latitude') ?? ''] ?? previsions())()
  })
})
afterEach(() => { vi.restoreAllMocks() })

const pause = (duree: number) => act(async () => { await new Promise((suite) => { setTimeout(suite, duree) }) })
const ecran = (props: Partial<Parameters<typeof MeteoChantierSection>[0]> = {}) => <MeteoChantierSection userId="fiche-1" authUserId="u1" devisParLeServeur {...props} />
async function ouvrir(chantiers: Array<Record<string, unknown>>, props = {}) {
  etat.chantiers = chantiers
  const vue = render(ecran(props))
  await pause(500)
  return vue
}
const texte = () => document.body.textContent ?? ''
const indicateurs = () => [...document.querySelectorAll('.v5-kpi-v')].map((e) => e.textContent)
const cartes = () => [...document.querySelectorAll<HTMLElement>('.v5-card:not(.etat-vide)')]

describe('prévisions', () => {
  it('demande sept jours à l’heure du chantier, puis classe les cinq premiers', async () => {
    reponses = { 1: previsions({ vent: [10, 61] }), 2: previsions({ pluie: [0, 0, 5.4] }), 3: previsions({ min: [8, 8, 8, -0.4] }), 4: previsions({ max: [33, 34] }), 5: previsions({ vent: [60], pluie: [5], min: [0], max: [33] }) }
    await ouvrir([1, 2, 3, 4, 5].map((n) => chantier(`c${n}`, n)))
    expect(Object.fromEntries(demandees()[0].searchParams)).toEqual({
      latitude: '1', longitude: '4', timezone: 'auto', forecast_days: '7',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,weather_code',
    })
    // OK, pluie-gel-chaleur, vent, et gel sur sept jours.
    expect(indicateurs()).toEqual(['1', '3', '1', '1'])
    expect(cartes().map((carte) => carte.querySelector('.v5-badge')?.textContent)).toEqual(['🔴 Vent fort mar.', '⚠️ Pluie mer.', '❄️ Gel jeu.', '🌡️ Chaleur mar.', '✅ RAS'])
    expect(within(cartes()[0]).getByText('Lun. 16')).toBeTruthy()
    expect(cartes()[0].querySelectorAll('.mtc-jour')).toHaveLength(5)
  })

  it('une alerte après le cinquième jour ne compte pas, sauf le gel, compté sur sept jours', async () => {
    reponses = { 1: previsions({ min: [8, 8, 8, 8, 8, -3], vent: [1, 1, 1, 1, 1, 90] }) }
    await ouvrir([chantier('c1', 1)])
    expect(indicateurs()).toEqual(['1', '0', '0', '1'])
  })

  it('la consigne suit le pays de la fiche ; sans lui, la langue', async () => {
    reponses = { 1: previsions({ vent: [61] }), 2: previsions({ max: [34] }) }
    const lieux = [chantier('c1', 1), chantier('c2', 2)]
    const francais = await ouvrir(lieux)
    expect(texte()).toContain('INTERDICTION échafaudage et grue')
    expect(texte()).toContain('horaires aménagés obligatoires (Code du travail)')
    francais.unmount()
    await ouvrir(lieux, { pays: 'PT' })
    expect(texte()).toContain('déconseillés : respectez les limites du fabricant')
    expect(texte()).not.toContain('Code du travail')
  })
})

describe('prévisions manquantes', () => {
  it('chaque raison est dite, dans l’ordre où les réponses arrivent', async () => {
    reponses = {
      1: async () => { await new Promise((suite) => { setTimeout(suite, 40) }); return json({}, 503) },
      2: () => json({ daily: {} }), 3: () => json({ daily: { time: JOURS } }),
    }
    await ouvrir([chantier('c1', 1), chantier('c2', 2), chantier('c3', 3), chantier('c4', 120), chantier('c5', 5), chantier('c6', null)])
    expect(texte()).toContain('Météo indisponible pour : Chantier c4 (coordonnées invalides), Chantier c6 (Lyon), Chantier c2 (données vides), Chantier c3 (exception), Chantier c1 (API erreur 503)')
    expect(indicateurs()).toEqual(['1', '0', '0', '0'])
  })

  it('tout en échec : un message et « Réessayer », qui recharge', async () => {
    reponses = { 1: () => json({}, 500) }
    await ouvrir([chantier('c1', 1)])
    expect(texte()).toContain('Géocodage échoué pour 1 chantier(s). Vérifiez les adresses.')
    expect(texte()).not.toContain('Météo indisponible pour')
    reponses = {}
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(cartes()).toHaveLength(1))
    expect(texte()).not.toContain('Géocodage échoué')
  })

  it('une adresse introuvable n’est cherchée de nouveau qu’après un jour ; une position trouvée, après trente', async () => {
    const jour = 86_400_000
    const cle = 'FR|1 rue c1 69003 Lyon'
    const garder = (lieu: object) => localStorage.setItem('vitfix_btp_meteo_positions', JSON.stringify({ [cle]: lieu }))
    const recherches = async () => {
      vi.mocked(geocoderAdresse).mockClear()
      const vue = await ouvrir([chantier('c1', null)])
      vue.unmount()
      return vi.mocked(geocoderAdresse).mock.calls.length
    }
    expect(await recherches()).toBe(1)
    expect(JSON.parse(localStorage.getItem('vitfix_btp_meteo_positions') ?? '{}')).toEqual({ [cle]: { t: expect.any(Number) } })
    expect(await recherches()).toBe(0)
    garder({ t: Date.now() - jour })
    expect(await recherches()).toBe(1)
    garder({ lat: 7, lng: 4, t: Date.now() - 29 * jour })
    expect(await recherches()).toBe(0)
    expect(demandees().at(-1)?.searchParams.get('latitude')).toBe('7')
    garder({ lat: 7, lng: 4, t: Date.now() - 30 * jour })
    expect(await recherches()).toBe(1)
  })
})

describe('chargement', () => {
  it('« Actualiser » vide les cartes, puis les remplit avec les nouvelles prévisions', async () => {
    await ouvrir([chantier('c1', 1)])
    let repondre = () => {}
    reponses = { 1: () => new Promise((suite) => { repondre = () => { void Promise.resolve(previsions({ vent: [70] })()).then(suite) } }) }
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }))
    await pause(20)
    expect(cartes()).toHaveLength(0)
    expect(indicateurs()).toEqual(['...', '...', '...', '...'])
    expect(screen.getByRole('button', { name: 'Chargement...' })).toBeDisabled()
    repondre()
    await waitFor(() => expect(indicateurs()).toEqual(['0', '0', '1', '0']))
  })

  it('un seul départ : une liste changée ensuite ne se recharge pas, et changée pendant l’attente de départ, plus rien ne se charge', async () => {
    const vue = await ouvrir([chantier('c1', 1)])
    etat.chantiers = [chantier('c1', 1), chantier('c2', 2)]
    vue.rerender(ecran())
    await pause(400)
    expect(demandees()).toHaveLength(1)
    vue.unmount()

    const seconde = render(ecran())
    etat.chantiers = [chantier('c3', 3)]
    seconde.rerender(ecran())
    await pause(500)
    expect(demandees()).toHaveLength(1)
  })

  it('chantiers terminés, annulés ou sans lieu : aucune prévision ; les autres sont nommés', async () => {
    await ouvrir([chantier('c1', 1, { statut: 'Terminé' }), chantier('c2', 2, { statut: 'Annulé' }), chantier('c3', 3, { adresse: ' ', ville: '' })])
    expect(demandees()).toHaveLength(0)
    expect(texte()).toContain('1 chantier(s) sans ville')
    expect(texte()).toContain('Chantier c3')
  })

  it('liste des chantiers en échec : l’erreur est dite', async () => {
    etat.erreur = 'Erreur de chargement'
    await ouvrir([], { isPt: true })
    expect(texte()).toContain('Erro ao carregar as obras.')
    expect(texte()).toContain('(erro de carregamento)')
  })
})

describe('lieux des devis', () => {
  const importer = async () => {
    fireEvent.click(screen.getByRole('button', { name: /Importer une adresse/ }))
    const liste = await screen.findByRole('combobox')
    await act(async () => { fireEvent.change(liste, { target: { value: 'd1' } }) })
  }
  const gardes = (fiche: string) => JSON.parse(localStorage.getItem(`vitfix_btp_meteo_devis_${fiche}`) ?? '[]') as Array<{ devisId: string }>
  const lieu = (n: number) => ({ devisId: `d${n}`, numero: `D-${n}`, client: '', lieu: `${n} rue Neuve, 69003 Lyon`, source: 'intervention' })

  it('réimporter un devis remplace sa carte ; au vingt et unième lieu, le plus ancien part', async () => {
    localStorage.setItem('vitfix_btp_meteo_devis_fiche-1', JSON.stringify(Array.from({ length: 20 }, (_, i) => lieu(i + 2))))
    vi.mocked(geocoderAdresse).mockResolvedValue({ latitude: 9, longitude: 9, precise: true })
    const positions = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`FR|${i + 2} rue Neuve 69003 Lyon`, { lat: 9, lng: 9, t: Date.now() }]))
    localStorage.setItem('vitfix_btp_meteo_positions', JSON.stringify(positions))
    await ouvrir([])
    await importer()
    await waitFor(() => expect(texte()).toContain('Devis D-1 · Client Un'))
    expect(gardes('fiche-1').map(({ devisId }) => devisId)).toEqual([...Array.from({ length: 19 }, (_, i) => `d${i + 3}`), 'd1'])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser' })).toBeEnabled())
    await importer()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser' })).toBeEnabled())
    expect(cartes()).toHaveLength(20)
    vi.mocked(geocoderAdresse).mockResolvedValue(null)
  })

  it('une autre fiche a ses propres lieux', async () => {
    localStorage.setItem('vitfix_btp_meteo_devis_fiche-2', JSON.stringify([lieu(7)]))
    const vue = await ouvrir([])
    expect(texte()).not.toContain('Devis D-7')
    vue.rerender(ecran({ userId: 'fiche-2' }))
    expect(texte()).toContain('Devis D-7')
    expect(localStorage.getItem('vitfix_btp_meteo_devis_fiche-1')).toBeNull()
  })

  it('devis illisibles : l’échec est dit, et rouvrir la liste réessaie', async () => {
    etat.devisEnPanne = true
    await ouvrir([])
    fireEvent.click(screen.getByRole('button', { name: /Importer une adresse/ }))
    expect(await screen.findByText('Impossible de charger les devis. Réessayez.')).toBeTruthy()
    etat.devisEnPanne = false
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    fireEvent.click(screen.getByRole('button', { name: /Importer une adresse/ }))
    expect(await screen.findByRole('combobox')).toBeTruthy()
  })
})
