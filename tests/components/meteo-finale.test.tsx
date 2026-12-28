/**
 * Écran Météo des chantiers du design final (components/dashboard/final/meteo), dans les deux langues : ce qu'il montre, ce
 * qu'il garde et ce qu'il demande. Les règles ont leurs essais (meteo-obras) ; le chargement partagé avec l'ancien écran
 * aussi (btp-meteo-chantier). Réseau et données simulés, adresses fictives.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Ligne = Record<string, unknown>
const etat = vi.hoisted(() => ({
  chantiers: [] as Array<Record<string, unknown>>, erreur: null as string | null, enLecture: false, coupee: false, devis: [] as Array<Record<string, unknown>> | null, attenteDesDevis: 0,
  relire: vi.fn(async () => {}), ecrire: vi.fn(),
}))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: () => ({ items: etat.chantiers, loading: etat.enLecture, error: etat.erreur, coupee: etat.coupee, refresh: etat.relire, add: etat.ecrire, update: etat.ecrire, remove: etat.ecrire }),
}))
vi.mock('@/lib/btp/geocodage', async (original) => ({ ...(await original<typeof import('@/lib/btp/geocodage')>()), geocoderAdresse: vi.fn() }))
vi.mock('@/lib/supabase', () => {
  const requete = { select: () => requete, eq: () => requete, is: () => requete, order: () => requete, limit: async () => {
    const reponse = etat.devis ? { data: etat.devis, error: null } : { data: null, error: { message: 'panne' } }
    if (etat.attenteDesDevis > 0) await new Promise((suite) => { setTimeout(suite, etat.attenteDesDevis) })
    return reponse
  } }
  return { supabase: { from: () => requete, auth: { getUser: vi.fn(), getSession: vi.fn() } } }
})
vi.mock('@/lib/documents/societe-client', async (original) => ({
  ...(await original<typeof import('@/lib/documents/societe-client')>()),
  lireDocumentsDesChantiers: async () => ({ ok: true, valeur: { devis: [{ id: 'd8', numero: 'D-8', client_name: 'Cliente 8', lieu_intervention: '8 rue Neuve, 69003 Lyon' }], factures: [] } }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import MeteoFinal from '@/components/dashboard/final/meteo/MeteoFinal'
import type { EntreeEcran } from '@/components/dashboard/final/commun/EcranFinal'
import { geocoderAdresse } from '@/lib/btp/geocodage'
import { LanguageProvider } from '@/lib/i18n/context'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

// Lundi 14 juin 2032. Chaque essai part un peu plus tard : les recherches d'adresse gardent l'heure de la précédente.
const DEPART = Date.parse('2032-06-14T08:00:00Z')
const JOURS = Array.from({ length: 7 }, (_, i) => `2032-06-${14 + i}`)
interface Mesures { max?: number[]; min?: number[]; pluie?: number[]; vent?: number[] }
type Reponse = () => Response | Promise<Response>
const semaine = (mesure: number, propres: number[] = []) => JOURS.map((_, i) => propres[i] ?? mesure)
const previsions = ({ max, min, pluie, vent }: Mesures = {}): Reponse => () => Response.json({
  utc_offset_seconds: 0,
  daily: {
    time: JOURS, temperature_2m_max: semaine(22, max), temperature_2m_min: semaine(12, min), precipitation_sum: semaine(0, pluie),
    wind_speed_10m_max: semaine(14, vent), weather_code: semaine(1),
  },
})
const enPanne: Reponse = () => new Response('{}', { status: 503 })

/** La latitude désigne la réponse du service ; null : la fiche n'a pas de position. */
const chantier = (n: number, latitude: unknown = n, plus: Ligne = {}): Ligne => ({
  id: `c${n}`, titre: `Obra ${n}`, adresse: `${n} rue Fictive`, ville: 'Ville-Essai', codePostal: '', statut: 'En cours', latitude, longitude: 4,
  dateDebut: `2032-01-${String(n).padStart(2, '0')}`, created_at: `2032-01-${String(n).padStart(2, '0')}T08:00:00Z`, ...plus,
})
const devis = (n: number, plus: Ligne = {}): Ligne => ({ id: `d${n}`, numero: `D-${n}`, client_name: `Cliente ${n}`, lieu_intervention: `${n} rue Neuve, 69003 Lyon`, ...plus })
const garde = (n: number) => ({ devisId: `d${n}`, numero: `D-${n}`, client: `Cliente ${n}`, lieu: `${n} rue Neuve, 69003 Lyon`, source: 'intervention' })
const CLE_LIEUX = 'vitfix_btp_meteo_devis_fiche-1'
const poserLesLieux = (...lieux: object[]) => localStorage.setItem(CLE_LIEUX, JSON.stringify(lieux))
const lieuxGardes = () => (JSON.parse(localStorage.getItem(CLE_LIEUX) ?? '[]') as Array<{ devisId: string }>).map(({ devisId }) => devisId)

let reponses: Record<string, Reponse>
let appels: URL[]
let depart = DEPART
const demandees = () => appels.filter(({ hostname }) => hostname === 'api.open-meteo.com').map(({ searchParams }) => searchParams.get('latitude'))

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('TZ', 'UTC')
  depart += 60_000
  vi.useFakeTimers({ now: depart })
  Object.assign(etat, { chantiers: [], erreur: null, enLecture: false, coupee: false, devis: [], attenteDesDevis: 0 })
  reponses = {}
  appels = []
  vi.mocked(geocoderAdresse).mockResolvedValue(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (adresse: unknown) => {
    const url = new URL(String(adresse))
    appels.push(url)
    if (url.hostname !== 'api.open-meteo.com') return Response.json({ results: [] })
    return (reponses[url.searchParams.get('latitude') ?? ''] ?? previsions())()
  }))
})
afterEach(async () => {
  // Une recherche d'adresse coupée à mi-chemin retiendrait celles de l'essai suivant.
  cleanup()
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

/** Par petits pas : React ne rend, et ne lance la suite, qu'entre deux. */
async function attendre(duree = 1000) {
  for (let passe = 0; passe < duree; passe += 100) await act(async () => { await vi.advanceTimersByTimeAsync(100) })
}
const FICHES = { pt: { language: 'pt', legal_form: 'lda' }, fr: { language: 'fr', legal_form: 'sarl' } }
interface Contexte { langue?: 'fr' | 'pt'; societe?: 'fr' | 'pt'; droits?: ReturnType<typeof ferme>; duree?: number; fiche?: Ligne }
async function ouvrir(chantiers: Ligne[], { langue = 'fr', societe = langue, droits = toutOuvrir, duree, fiche }: Contexte = {}) {
  etat.chantiers = chantiers
  const aller = vi.fn()
  const entree = { artisan: { id: 'fiche-1', user_id: 'u1', ...FICHES[societe], ...fiche }, droits, rubrique: langue === 'pt' ? 'Obras' : 'Chantiers', aller } as unknown as EntreeEcran
  const ecran = () => <LanguageProvider initialLocale={langue}><MeteoFinal {...entree} /></LanguageProvider>
  const vue = render(ecran())
  await attendre(duree)
  return { ...vue, aller, revoir: async (nouveaux: Ligne[]) => { etat.chantiers = nouveaux; vue.rerender(ecran()); await attendre() } }
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const cliquer = async (nom: string | RegExp, duree?: number) => { await act(async () => { fireEvent.click(bouton(nom)) }); await attendre(duree) }
const cartes = () => [...document.querySelectorAll<HTMLElement>('.mt-c')]
const nomsDesCartes = () => cartes().map((carte) => carte.querySelector('h3')?.textContent)
const etats = () => cartes().map((carte) => carte.querySelector('.st')?.textContent)
const consigne = (carte: Element) => propre(carte.querySelector('.mt-imp')?.textContent)
const texte = () => propre(document.body.textContent) ?? ''
const choisirUnDevis = async (id: string) => { await act(async () => { fireEvent.change(screen.getByRole('combobox'), { target: { value: id } }) }) }

const QUATRE = () => {
  reponses = { 1: previsions({ pluie: [0, 8.4] }), 2: previsions(), 3: previsions({ vent: [10, 10, 72], min: [12, 12, -2] }), 4: previsions({ max: [36] }) }
  return [chantier(1, 1, { alerteMeteo: true }), chantier(2, 2, { statut: 'En attente', alerteMeteo: true, longitude: null }), chantier(3), chantier(4)]
}

describe('ce que montre l’écran', () => {
  it('en français : une carte par chantier, du premier commencé au dernier', async () => {
    const lieux = QUATRE()
    vi.mocked(geocoderAdresse).mockResolvedValue({ latitude: 2, longitude: 4, precise: true })
    const { container } = await ouvrir([...lieux].reverse(), { duree: 3000 })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Météo des chantiers')
    expect(nomsDesCartes()).toEqual(['CH-001 · Obra 1', 'CH-002 · Obra 2', 'CH-003 · Obra 3', 'CH-004 · Obra 4'])
    expect(etats()).toEqual(['Pluie', 'Aucune alerte', 'Vent fort', 'Chaleur'])
    expect(indicateurs(container)).toEqual([
      'Chantiers OK 1 Aucune alerte sur les 5 jours', 'Avertissements 3 Chantiers avec au moins une alerte',
      'Alerte rouge 1 Vent au-dessus de 60 km/h', 'Jour de gel prévu 1 Chantiers avec température sous 0 °C',
    ])
    const [pluie, calme, vent] = cartes()
    expect(propre(pluie.querySelector('.mt-h .cap')?.textContent)).toBe('1 rue Fictive, Ville-Essai · En cours · alerte active')
    expect(propre(calme.querySelector('.mt-h .cap')?.textContent)).toBe('2 rue Fictive, Ville-Essai · En attente · sans GPS (Alerte météo sans position GPS : aucune alerte ne part)')
    expect([...pluie.querySelectorAll('.mt-day')].map((jour) => propre(jour.textContent))).toEqual([
      "Aujourd'huiAuj.Éclaircies22°14 km/h", 'MarÉclaircies22°8,4 mm', 'MerÉclaircies22°14 km/h', 'JeuÉclaircies22°14 km/h', 'VenÉclaircies22°14 km/h',
    ])
    expect([...vent.querySelectorAll('.mt-day')].map((jour) => jour.className)).toEqual(['mt-day w-cloud-sun', 'mt-day w-cloud-sun', 'mt-day w-cloud-sun al al-v', 'mt-day w-cloud-sun', 'mt-day w-cloud-sun'])
    expect(screen.queryByText('Lecture seule')).toBeNull()
    expect(consigne(pluie)).toMatch(/^Pluie de 8,4 mm demain : /)
    expect(consigne(calme)).toBe('Aucun impact météo prévu cette semaine')
    expect(container.querySelector('.mt-foot')).toHaveTextContent(/pluie au-dessus de 5 mm, gel en dessous de 0 °C, chaleur au-dessus de 33 °C et vent au-dessus de 60 km\/h\. Données Open-Meteo, mises à jour à 08:\d\d\./)
  })

  it('en portugais : les mêmes chiffres, et pas un mot de français', async () => {
    const { container } = await ouvrir(QUATRE(), { langue: 'pt', duree: 3000 })
    expect(indicateurs(container)).toEqual([
      'Obras OK 0 1 obra sem previsões', 'Avisos 3 Obras com pelo menos um alerta',
      'Alerta vermelho 1 Vento acima de 60 km/h', 'Dia de gelo previsto 1 Obras com temperatura abaixo de 0 °C',
    ])
    expect(etats()).toEqual(['Chuva', 'Sem previsões', 'Vento forte', 'Calor'])
    expect(texte()).toContain('Locais de intervenção dos orçamentos')
    expect(paroles(container).filter((mot) => /chantier|prévision|météo|adresse|aujourd|alerte|TVA/i.test(mot))).toEqual([])
  })

  it('fond d’un jour : le vent, sinon le gel, sinon la pluie ou la chaleur', async () => {
    reponses = { 1: previsions({ vent: [70, 10, 10, 10], min: [-1, -1, 9, 9], pluie: [9, 9, 9, 0], max: [20, 20, 20, 36] }) }
    await ouvrir([chantier(1)])
    expect([...document.querySelectorAll('.mt-day')].map(({ classList }) => classList[3])).toEqual(['al-v', 'al-g', 'al-c', 'al-c', undefined])
  })

  it('la ville ne se répète pas quand l’adresse finit par elle', async () => {
    await ouvrir([chantier(1, 1, { adresse: '1 rue Fictive, 00000 VILLE-ESSAI' }), chantier(2, 2, { adresse: '' })])
    expect(cartes().map((carte) => propre(carte.querySelector('.mt-h .cap')?.textContent))).toEqual(['1 rue Fictive, 00000 VILLE-ESSAI · En cours', 'Ville-Essai · En cours'])
  })

  it('chaque pastille dit le chantier et ce qui l’attend', async () => {
    reponses = { 1: previsions({ vent: [72], pluie: [9] }), 2: enPanne, 3: previsions() }
    poserLesMiniGraphiques()
    const { container } = await ouvrir([chantier(1), chantier(2), chantier(3)])
    const [ok, avertissements] = container.querySelectorAll('.kpi')
    const infos = ['CH-001 · Vent fort, Pluie', 'CH-002 · Prévisions indisponibles', 'CH-003 · Aucune alerte']
    expect(bulles(ok)).toEqual([['c-n', infos[0]], ['c-n', infos[1]], ['c-g', infos[2]]])
    expect(bulles(avertissements)).toEqual([['c-a', infos[0]], ['c-n', infos[1]], ['c-n', infos[2]]])
  })

  it('la consigne suit le pays de la fiche, jamais la langue', async () => {
    reponses = { 1: previsions({ max: [36] }) }
    const francaise = await ouvrir([chantier(1)], { langue: 'pt', societe: 'fr' })
    expect(consigne(cartes()[0])).toContain('Code du travail francês')
    francaise.unmount()
    await ouvrir([chantier(1)], { langue: 'fr', societe: 'pt' })
    expect(consigne(cartes()[0])).not.toContain('obligatoires')
  })

  it('chantiers terminés ou annulés : absents ; aucun chantier : l’écran le dit', async () => {
    const { container } = await ouvrir([chantier(1, 1, { statut: 'Terminé' }), chantier(2, 2, { statut: 'Annulé' })])
    expect(cartes()).toHaveLength(0)
    expect(demandees()).toHaveLength(0)
    expect(texte()).toContain('Aucun chantier en cours ou en attente.')
    expect(indicateurs(container)[0]).toBe('Chantiers OK 0 Aucune alerte sur les 5 jours')
    expect(container.querySelector('.kpi .k-ok')).toBeNull()
    expect(bouton('Actualiser')).toBeDisabled()
    await cliquer('Actualiser')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('chantier sans ville ni adresse : nommé, avec le chemin pour l’ajouter', async () => {
    const { aller } = await ouvrir([chantier(1), chantier(2, null, { adresse: ' ', ville: '' })])
    expect(texte()).toContain('1 chantier sans ville ni adresse : CH-002. Ajoutez la ville dans Chantiers pour activer la météo.')
    fireEvent.click(screen.getByRole('link', { name: 'Chantiers' }))
    expect(aller).toHaveBeenCalledWith('chantiers')
  })

  it('lignes abîmées : l’écran s’affiche quand même', async () => {
    await ouvrir([chantier(1), chantier(2, 'nord', { ville: null, dateDebut: 'hier', codePostal: undefined, titre: null }), chantier(3, 3, { adresse: null, ville: 42 })])
    expect(cartes()).toHaveLength(3)
    expect(etats()[0]).toBe('Aucune alerte')
  })
})

describe('prévisions manquantes', () => {
  it('jamais « OK » sans prévisions : la carte dit pourquoi, et n’est comptée nulle part', async () => {
    reponses = { 1: enPanne, 2: () => Response.json({ daily: {} }), 4: () => Response.json({ daily: { time: ['2032-06-01'], temperature_2m_max: [1], temperature_2m_min: [1], precipitation_sum: [0], wind_speed_10m_max: [1], weather_code: [1] } }) }
    const { container } = await ouvrir([chantier(1), chantier(2), chantier(3, 120), chantier(4)])
    expect(etats()).toEqual(['Sans prévisions', 'Sans prévisions', 'Sans prévisions', 'Sans prévisions'])
    expect(cartes().map(consigne)).toEqual([
      'Service météo indisponible : réessayez plus tard avec « Actualiser ».', 'Service météo indisponible : réessayez plus tard avec « Actualiser ».',
      'Position GPS incorrecte : corrigez-la dans la fiche du chantier.', 'Service météo indisponible : réessayez plus tard avec « Actualiser ».',
    ])
    expect(indicateurs(container)).toEqual(['Chantiers OK — Non chargé', 'Avertissements — Non chargé', 'Alerte rouge — Non chargé', 'Jour de gel prévu — Non chargé'])
    expect(texte()).not.toContain('mises à jour à')
  })

  it('un seul en échec : les autres se comptent, et le zéro ne rassure pas', async () => {
    reponses = { 1: enPanne, 2: previsions({ pluie: [9] }) }
    const { container } = await ouvrir([chantier(1), chantier(2)])
    expect(indicateurs(container)[0]).toBe('Chantiers OK 0 1 chantier sans prévisions')
    expect(container.querySelector('.kpi-ic')?.className).not.toContain('k-ok')
  })

  it('liste des chantiers non lue : ni zéro ni « aucun chantier », et « Réessayer » la redemande', async () => {
    etat.erreur = 'panne'
    const { container } = await ouvrir([])
    expect(indicateurs(container)).toHaveLength(4)
    expect(indicateurs(container)[0]).toBe('Chantiers OK — Non chargé')
    expect(texte()).not.toContain('Aucun chantier')
    await cliquer('Réessayer')
    expect(etat.relire).toHaveBeenCalledTimes(1)
  })

  it('liste coupée par le serveur : les cartes reçues, sans compter le reste ni numéroter', async () => {
    etat.coupee = true
    const { container } = await ouvrir([chantier(1), chantier(2)])
    expect(nomsDesCartes()).toEqual(['Obra 1', 'Obra 2'])
    expect(indicateurs(container)[0]).toBe('Chantiers OK — Liste incomplète')
  })
})

describe('chargement', () => {
  it('« Actualiser » garde les prévisions à l’écran, et un échec les laisse avec leur heure', async () => {
    reponses = { 1: previsions(), 2: previsions() }
    await ouvrir([chantier(1), chantier(2)])
    reponses = { 1: enPanne, 2: previsions({ vent: [80] }) }
    depart += 600_000
    vi.setSystemTime(depart)
    await act(async () => { fireEvent.click(bouton('Actualiser')) })
    expect(cartes()[0].querySelectorAll('.mt-day')).toHaveLength(5)
    await attendre()
    expect(etats()).toEqual(['Aucune alerte', 'Vent fort'])
    expect(cartes()[0]).toHaveTextContent(/Actualisation en échec : prévisions de 08:\d\d\./)
    expect(cartes()[1]).not.toHaveTextContent('Actualisation en échec')
    expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/1 lieu sur 2$/))
    // La carte en échec dit son heure ; le pied de page donne celle des autres.
    const pied = () => propre(document.querySelector('.mt-foot')?.textContent)
    const [, heureDeLEchec = ''] = /prévisions de ([\d:]+)\./.exec(texte()) ?? []
    expect(pied()).not.toContain(`à ${heureDeLEchec}.`)
    reponses = { 1: enPanne, 2: enPanne }
    await cliquer('Actualiser')
    expect(toast.error).toHaveBeenCalledWith('Prévisions non mises à jour. Réessayez.')
    expect(pied()).toContain(`mises à jour à ${heureDeLEchec}.`)
    expect(etats()).toEqual(['Aucune alerte', 'Vent fort'])
  })

  it('pendant l’actualisation, le bouton le dit, garde le focus et ne repart pas', async () => {
    await ouvrir([chantier(1)])
    let repondre = () => {}
    reponses = { 1: () => new Promise((suite) => { repondre = () => suite(previsions()() as Response) }) }
    bouton('Actualiser').focus()
    await cliquer('Actualiser')
    const occupe = bouton('Mise à jour…')
    expect(occupe).toHaveFocus()
    expect(occupe).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(occupe)
    await attendre(300)
    expect(demandees()).toHaveLength(2)
    repondre()
    await attendre()
    expect(bouton('Actualiser')).toHaveAttribute('aria-disabled', 'false')
    expect(toast.success).toHaveBeenCalledWith('Prévisions mises à jour (1 lieu)')
  })

  it('écran quitté pendant une actualisation : aucun message ne suit sur l’écran suivant', async () => {
    // Quitté pendant la recherche d'une adresse, ou pendant la lecture des prévisions.
    reponses = { 1: () => new Promise((suite) => { setTimeout(() => suite(previsions()() as Response), 500) }) }
    for (const latitude of [null, 1]) {
      const { unmount } = await ouvrir([chantier(1, latitude), chantier(2, latitude)], { duree: 5000 })
      localStorage.clear()
      await act(async () => { fireEvent.click(bouton('Actualiser')) })
      unmount()
      await attendre(5000)
    }
    for (const message of [toast.error, toast.warning, toast.success]) expect(message).not.toHaveBeenCalled()
  })

  it('le service ne répond jamais : la carte le dit, et « Actualiser » redevient possible', async () => {
    const delai = vi.spyOn(AbortSignal, 'timeout').mockImplementation((duree) => {
      const arret = new AbortController()
      setTimeout(() => arret.abort(), duree)
      return arret.signal
    })
    vi.mocked(fetch).mockImplementation((_adresse, options) => new Promise((_suite, refus) => { options?.signal?.addEventListener('abort', () => refus(new Error('trop long'))) }))
    await ouvrir([chantier(1)], { duree: 30_000 })
    expect(delai).toHaveBeenCalled()
    expect(consigne(cartes()[0])).toContain('Service météo indisponible')
    expect(bouton('Actualiser')).toHaveAttribute('aria-disabled', 'false')
  })

  it('rien ne s’affiche avant les premières prévisions, passé un délai, ce qui est connu', async () => {
    reponses = { 1: () => new Promise((suite) => { setTimeout(() => suite(previsions()() as Response), 12_000) }) }
    await ouvrir([chantier(1)])
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    expect(cartes()).toHaveLength(0)
    await attendre(8000)
    expect(etats()).toEqual(['Chargement…'])
    await attendre(5000)
    expect(etats()).toEqual(['Aucune alerte'])
  })

  it('chantier de l’autre côté de la frontière : cherché dans le pays de son code postal', async () => {
    await ouvrir([chantier(1, null, { codePostal: '4000-001' }), chantier(2, null)], { duree: 4000 })
    expect(vi.mocked(geocoderAdresse).mock.calls.map(([, pays]) => pays)).toEqual(['PT', 'FR'])
  })

  it('chantier ajouté ou adresse corrigée : ses prévisions se demandent, pas celles des autres', async () => {
    const { revoir } = await ouvrir([chantier(1)])
    await revoir([chantier(1), chantier(2)])
    expect(demandees()).toEqual(['1', '2'])
    await revoir([chantier(1, 7), chantier(2)])
    expect(demandees()).toEqual(['1', '2', '7'])
    expect(etats()).toEqual(['Aucune alerte', 'Aucune alerte'])
  })

  it('liste changée pendant l’attente du départ : la nouvelle se charge', async () => {
    const { revoir } = await ouvrir([chantier(1)], { duree: 100 })
    await revoir([chantier(3)])
    expect(demandees()).toEqual(['3'])
  })

  it('les adresses se cherchent une par une, même en quittant puis en rouvrant l’écran ; aucune ne s’écrit dans une fiche', async () => {
    let ensemble = 0
    let maximum = 0
    const instants: number[] = []
    vi.mocked(geocoderAdresse).mockImplementation(async () => {
      instants.push(Date.now())
      ensemble += 1
      maximum = Math.max(maximum, ensemble)
      await new Promise((suite) => { setTimeout(suite, 500) })
      ensemble -= 1
      return { latitude: 5, longitude: 5, precise: true }
    })
    const sansPosition = [1, 2, 3].map((n) => chantier(n, null))
    const premiere = await ouvrir(sansPosition, { duree: 400 })
    premiere.unmount()
    await ouvrir(sansPosition, { duree: 8000 })
    expect(maximum).toBe(1)
    expect(instants).toHaveLength(3)
    expect(instants.slice(1).every((instant, i) => instant - instants[i] >= 1500)).toBe(true)
    // L'écran quitté n'a pas demandé de prévisions que personne ne verrait.
    expect(demandees()).toHaveLength(3)
    expect(etats()).toEqual(['Aucune alerte', 'Aucune alerte', 'Aucune alerte'])
    expect(etat.ecrire).not.toHaveBeenCalled()
  })

  it('un chantier ajouté juste après une recherche attend aussi son tour', async () => {
    const instants: number[] = []
    vi.mocked(geocoderAdresse).mockImplementation(async () => { instants.push(Date.now()); return null })
    const { revoir } = await ouvrir([chantier(1, null)], { duree: 400 })
    await revoir([chantier(1, null), chantier(2, null)])
    await attendre()
    expect(instants).toHaveLength(2)
    expect(instants[1] - instants[0]).toBeGreaterThanOrEqual(1000)
  })

  it('les chantiers localisés n’attendent pas les adresses à chercher', async () => {
    vi.mocked(geocoderAdresse).mockImplementation(async () => { await new Promise((suite) => { setTimeout(suite, 5000) }); return null })
    const { container } = await ouvrir([chantier(1), chantier(2, null), chantier(3, 3, { longitude: null })])
    expect(etats()).toEqual(['Aucune alerte', 'Chargement…', 'Chargement…'])
    expect(indicateurs(container)[0]).toBe('Chantiers OK 1 2 chantiers sans prévisions')
    await attendre(15_000)
    expect(etats()).toEqual(['Aucune alerte', 'Sans prévisions', 'Sans prévisions'])
  })
})

describe('lieux des devis', () => {
  beforeEach(() => { vi.mocked(geocoderAdresse).mockImplementation(async ({ adresse }) => ({ latitude: Number.parseInt(String(adresse), 10), longitude: 5, precise: true })) })

  it('importer un devis : sa carte s’ajoute, gardée sur l’appareil, sans changer les indicateurs', async () => {
    etat.devis = [devis(9, { lieu_intervention: 'Portugal' }), devis(7), devis(8, { lieu_intervention: '', adresse_client_devis: '8 rue du Client, 69003 Lyon' })]
    const { container } = await ouvrir([chantier(1)])
    const avant = indicateurs(container)
    await cliquer("Importer l'adresse d'un devis")
    const fenetre = within(screen.getByRole('dialog'))
    expect(within(fenetre.getByRole('combobox')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'D-7 · Cliente 7 · 7 rue Neuve, 69003 Lyon', 'D-8 · Cliente 8 · 8 rue du Client, 69003 Lyon (adresse du client)',
    ])
    await choisirUnDevis('d8')
    expect(fenetre.getByText('Adresse : 8 rue du Client, 69003 Lyon')).toBeTruthy()
    await cliquer('Importer', 3000)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(nomsDesCartes()).toEqual(['CH-001 · Obra 1', 'Devis D-8 · Cliente 8'])
    expect(etats()).toEqual(['Aucune alerte', 'Aucune alerte'])
    expect(toast.success).toHaveBeenCalledWith("Adresse de D-8 ajoutée aux lieux suivis. Pas de lieu d'intervention sur ce devis : c'est l'adresse du client.")
    expect(lieuxGardes()).toEqual(['d8'])
    expect(indicateurs(container)).toEqual(avant)
  })

  it('un import ne rajeunit pas les prévisions des autres cartes', async () => {
    etat.devis = [devis(7)]
    const { container } = await ouvrir([chantier(1)])
    const pied = () => /mises à jour à ([\d:]+)\./.exec(texte())?.[1]
    const lues = pied()
    expect(lues).toBeDefined()
    // Les essais suivants partent encore plus tard : la dernière recherche d'adresse aura eu lieu à cette heure-ci.
    depart += 3 * 3_600_000
    await act(async () => { vi.setSystemTime(depart) })
    await cliquer("Importer l'adresse d'un devis")
    await cliquer('Importer', 3000)
    expect(container.querySelectorAll('.mt-day')).toHaveLength(10)
    expect(pied()).toBe(lues)
    await cliquer('Actualiser', 3000)
    expect(pied()).not.toBe(lues)
  })

  it('retirer un lieu : sa carte part, le focus reste dans l’écran', async () => {
    poserLesLieux(garde(7), garde(8))
    await ouvrir([], { langue: 'pt', duree: 5000 })
    expect(nomsDesCartes()).toEqual(['Orçamento D-7 · Cliente 7', 'Orçamento D-8 · Cliente 8'])
    const retirer = bouton('Retirar este local Orçamento D-7 · Cliente 7')
    retirer.focus()
    await cliquer('Retirar este local Orçamento D-7 · Cliente 7')
    expect(nomsDesCartes()).toEqual(['Orçamento D-8 · Cliente 8'])
    expect(lieuxGardes()).toEqual(['d8'])
    expect(document.activeElement).not.toBe(document.body)
    expect(toast.success).toHaveBeenCalledWith('Local retirado')
  })

  it('importer de nouveau un devis dont l’adresse a changé remplace sa carte', async () => {
    poserLesLieux(garde(7))
    etat.devis = [devis(7, { lieu_intervention: '6 rue Neuve, 69003 Lyon' })]
    reponses = { 6: previsions({ vent: [90] }) }
    await ouvrir([], { duree: 3000 })
    expect(etats()).toEqual(['Aucune alerte'])
    await cliquer("Importer l'adresse d'un devis")
    await cliquer('Importer', 3000)
    expect(cartes()).toHaveLength(1)
    expect(etats()).toEqual(['Vent fort'])
    expect(toast.success).toHaveBeenCalledWith('Adresse de D-7 mise à jour')
  })

  it('réimporté à la même adresse après un échec : ses prévisions se demandent de nouveau', async () => {
    poserLesLieux(garde(7))
    etat.devis = [devis(7)]
    reponses = { 7: enPanne }
    await ouvrir([], { duree: 3000 })
    expect(etats()).toEqual(['Sans prévisions'])
    reponses = {}
    await cliquer("Importer l'adresse d'un devis")
    await cliquer('Importer', 3000)
    expect(etats()).toEqual(['Aucune alerte'])
  })

  it('seul lieu retiré puis un autre importé : l’écran reste affiché pendant la recherche', async () => {
    poserLesLieux(garde(7))
    etat.devis = [devis(8), devis(9)]
    await ouvrir([], { duree: 3000 })
    await cliquer(/^Retirer cette adresse/)
    await cliquer("Importer l'adresse d'un devis")
    await choisirUnDevis('d9')
    await cliquer('Importer', 100)
    expect(etats()).toEqual(['Chargement…'])
    await attendre(3000)
    expect(etats()).toEqual(['Aucune alerte'])
    // Le choix de l'import d'avant ne reste pas sélectionné.
    await cliquer("Importer l'adresse d'un devis")
    expect(screen.getByRole('combobox')).toHaveValue('d8')
  })

  it('liste des devis rouverte : une réponse en retard ne remet pas l’ancienne', async () => {
    Object.assign(etat, { devis: [devis(7)], attenteDesDevis: 2000 })
    await ouvrir([])
    await cliquer("Importer l'adresse d'un devis", 200)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await attendre(100)
    Object.assign(etat, { devis: [devis(8)], attenteDesDevis: 0 })
    await cliquer("Importer l'adresse d'un devis", 3000)
    expect(screen.getByRole('combobox')).toHaveValue('d8')
  })

  it('compte invité : les devis de la société, lus par le serveur', async () => {
    etat.devis = [devis(7)]
    await ouvrir([], { fiche: { fiche_societe_id: 'fiche-2' } })
    await cliquer("Importer l'adresse d'un devis")
    expect(screen.getByRole('combobox')).toHaveValue('d8')
  })

  it('au vingt et unième lieu, la fenêtre dit lequel part', async () => {
    poserLesLieux(...Array.from({ length: 20 }, (_, i) => garde(i + 10)))
    etat.devis = [devis(7), devis(12)]
    await ouvrir([])
    await cliquer("Importer l'adresse d'un devis")
    expect(texte()).toContain('Vous suivez déjà 20 adresses : la plus ancienne (D-10) sera retirée.')
    await choisirUnDevis('d12')
    expect(texte()).not.toContain('sera retirée')
    await choisirUnDevis('d7')
    await cliquer('Importer')
    expect(lieuxGardes()).toHaveLength(20)
    expect(lieuxGardes()).not.toContain('d10')
  })

  it('un lieu importé dans un autre onglet ne se perd pas', async () => {
    etat.devis = [devis(7)]
    await ouvrir([])
    poserLesLieux(garde(8))
    await cliquer("Importer l'adresse d'un devis")
    await cliquer('Importer')
    expect(lieuxGardes()).toEqual(['d8', 'd7'])
    poserLesLieux(garde(8), garde(7), garde(9))
    await cliquer('Retirer cette adresse Devis D-8 · Cliente 8')
    expect(lieuxGardes()).toEqual(['d7', 'd9'])
  })

  it('devis illisibles ou sans adresse : la fenêtre le dit et n’importe rien', async () => {
    etat.devis = null
    await ouvrir([], { langue: 'pt' })
    await cliquer('Importar morada de um orçamento')
    expect(screen.getByRole('status')).toHaveTextContent('Não foi possível carregar os orçamentos. Feche e tente novamente.')
    expect(screen.queryByRole('button', { name: 'Importar' })).toBeNull()
    etat.devis = [devis(9, { lieu_intervention: '' })]
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await attendre()
    await cliquer('Importar morada de um orçamento')
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum orçamento com local de intervenção ou morada do cliente.')
  })

  it('adresse de devis introuvable : la carte dit quoi faire', async () => {
    vi.mocked(geocoderAdresse).mockResolvedValue(null)
    poserLesLieux(garde(7))
    await ouvrir([], { duree: 3000 })
    expect(cartes()[0].querySelector('.mt-h .cap')).toHaveTextContent(/^7 rue Neuve, Lyon$/)
    expect(consigne(cartes()[0])).toBe('Adresse non trouvée : corrigez-la dans le devis puis importez-le de nouveau, ou réessayez demain.')
  })
})

describe('droits', () => {
  it('sans les devis : ni import, ni lieux gardés sur l’appareil', async () => {
    poserLesLieux(garde(7))
    await ouvrir([chantier(1)], { droits: ferme({ ecrans: ['devis'] }) })
    expect(cartes()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Importer/ })).toBeNull()
    expect(texte()).not.toContain('Cliente 7')
    expect(geocoderAdresse).not.toHaveBeenCalled()
    expect(screen.getByText('Lecture seule')).toBeTruthy()
  })

  it('salarié : ses chantiers sans rang, et qui prévenir au lieu d’une fiche qu’il ne corrige pas', async () => {
    await ouvrir([chantier(1), chantier(2, 120), chantier(3, null, { adresse: '', ville: '' })], { droits: ferme({ ecrans: ['devis'], modules: ['chantiers'] }) })
    expect(nomsDesCartes()).toEqual(['Obra 1', 'Obra 2'])
    expect(consigne(cartes()[1])).toBe('Position GPS incorrecte : prévenez votre responsable.')
    expect(texte()).toContain('1 chantier sans ville ni adresse : Obra 3. Votre responsable doit indiquer la ville')
    expect(screen.queryByRole('link', { name: 'Chantiers' })).toBeNull()
  })
})
