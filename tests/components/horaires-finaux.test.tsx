/**
 * Écran Horaires du design final (société BTP), sur le vrai useAvailability : seuls le réseau et la session sont simulés.
 * Aucune donnée réelle.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ toastError: vi.fn(), ecrireLaFiche: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) },
    from: () => ({ update: (valeurs: unknown) => ({ eq: () => ({ select: () => m.ecrireLaFiche(valeurs) }) }) }),
  },
}))
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))

import HorairesFinal from '@/components/dashboard/final/horaires/HorairesFinal'
import { useAvailability } from '@/hooks/dashboard/useAvailability'
import { useLectureHoraires } from '@/hooks/dashboard/useLectureHoraires'
import { LanguageProvider } from '@/lib/i18n/context'
import { ferme, indicateurs, paroles, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof HorairesFinal>[0]
type Ligne = Record<string, unknown>

const FICHE = { id: 'fiche-1', user_id: 'compte-1' } as unknown as Props['artisan']
const JOURS_OUVRES = [1, 2, 3, 4, 5]
const semaineEnBase = (plus: (jour: number) => Ligne = () => ({})): Ligne[] => [0, 1, 2, 3, 4, 5, 6].map((jour) => (
  { id: `c${jour}`, day_of_week: jour, slot_type: 'rdv', is_available: JOURS_OUVRES.includes(jour), start_time: '09:00:00', end_time: '17:00:00', ...plus(jour) }))
const prestation = (id: string, plus: Ligne = {}) => ({ id, artisan_id: 'fiche-1', name: `Lot ${id}`, active: true, ...plus })
const LOTS = [prestation('a'), prestation('b')]

const base = { jours: [] as Ligne[], lots: {} as Record<string, string[]> }
let envois: Ligne[] = []
/** Réponse forcée d'une écriture ; rien : elle réussit. */
let refus: (corps: Ligne) => Response | undefined
/** Une écriture attend cette promesse avant de répondre. */
let retenir: Promise<unknown>
let panneDeLecture: (adresse: string) => boolean
/** Lecture qui ne répond jamais. */
let sansReponse: (adresse: string) => boolean

function ecrire({ availability_id, field, value, si_absent, dayServices, artisan_id: _fiche, ...plage }: Ligne): Response {
  if (dayServices) {
    base.lots = dayServices as typeof base.lots
    return Response.json({ success: true })
  }
  const meme = (ligne: Ligne) => ligne.id === availability_id || (ligne.day_of_week === plage.day_of_week && ligne.slot_type === plage.slot_type)
  const avant = base.jours.find(meme)
  const ligne = { id: `n${plage.day_of_week}${plage.slot_type}`, start_time: '08:00', end_time: '17:30', ...avant, ...(field ? { [String(field)]: value } : plage) }
  if (!avant || !si_absent) base.jours = [...base.jours.filter((l) => l !== avant), ligne]
  return Response.json({ data: ligne })
}

beforeEach(() => {
  Object.assign(base, { jours: semaineEnBase(), lots: {} })
  envois = []
  refus = () => undefined
  retenir = Promise.resolve()
  panneDeLecture = () => false
  sansReponse = () => false
  m.toastError.mockReset()
  m.ecrireLaFiche.mockReset().mockResolvedValue({ data: [{ id: 'fiche-1' }], error: null, status: 200 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Fin de frappe, mot « Enregistré » et patience de l'écran : raccourcis.
  const courts: Record<number, number> = { 500: 50, 600: 60, 1400: 140, 8000: 400 }
  const minuterie = globalThis.setTimeout
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((suite: () => void, ms = 0) => minuterie(suite, courts[ms] ?? ms)) as typeof setTimeout)
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const adresse = String(url)
    if (init?.method && init.method !== 'GET') {
      const corps = JSON.parse(String(init.body)) as Ligne
      // Créneaux que useAvailability complète à la première ouverture : ce n'est pas un geste de l'écran.
      if (corps.si_absent) return ecrire(corps)
      envois.push(corps)
      await retenir
      return refus(corps) ?? ecrire(corps)
    }
    if (sansReponse(adresse)) return new Promise<Response>(() => {})
    if (panneDeLecture(adresse)) return Response.json({ error: 'panne' }, { status: 500 })
    if (adresse.includes('availability-services')) return Response.json({ data: base.lots })
    return Response.json({ data: adresse.includes('/api/availability') ? base.jours : [] })
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.lang = ''
})

interface Montage extends Partial<Omit<Props, 'services'>> { locale?: 'fr' | 'pt'; services?: unknown[] | null; automatique?: boolean; amorcer?: boolean }

/** Ce que la page du tableau de bord fait autour de l'écran. */
function Page({ services = LOTS, automatique = false, amorcer = true, artisan = FICHE, ...plus }: Readonly<Montage>) {
  const horaires = useAvailability(artisan, vi.fn())
  const { lectureHoraires, lireHoraires } = useLectureHoraires(horaires)
  const { setAutoAccept } = horaires
  useEffect(() => {
    setAutoAccept(automatique)
    void lireHoraires('fiche-1', amorcer)
  }, [lireHoraires, setAutoAccept, automatique, amorcer])
  return (
    <HorairesFinal
      artisan={artisan} services={services as Props['services']} horaires={horaires} lecture={lectureHoraires} relire={() => lireHoraires('fiche-1', amorcer)}
      droits={toutOuvrir} rubrique="Rubrique" aller={vi.fn()} {...plus}
    />
  )
}

function monter({ locale = 'fr', ...plus }: Montage = {}) {
  document.documentElement.lang = locale
  return render(<LanguageProvider initialLocale={locale}><Page {...plus} /></LanguageProvider>)
}
async function ouvrir(plus: Montage = {}) {
  const rendu = monter(plus)
  await waitFor(() => expect(rendu.container.querySelectorAll('.hr-dia')).toHaveLength(7))
  return rendu
}

const jourDe = (nom: string) => screen.getByRole('checkbox', { name: `${nom} actif` }).closest('.hr-dia') as HTMLElement
const interrupteur = (nom: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `${nom} actif` })
const heure = (nom: string) => screen.getByLabelText<HTMLInputElement>(nom)
const lot = (jour: string, nom: string | RegExp) => within(screen.getByRole('group', { name: `Lots disponibles, ${jour}` })).getByRole<HTMLInputElement>('checkbox', { name: nom })
const etat = (container: HTMLElement) => container.querySelector('.hr-sv')!
const pastille = (jour: string) => jourDe(jour).querySelector('.hr-pill')?.textContent?.replace(/\s/g, ' ')
/** Laisse passer une frappe et un envoi, déjà raccourcis. */
const passer = (ms = 200) => act(async () => { await new Promise((suite) => setTimeout(suite, ms)) })

describe('ce que l’écran montre', () => {
  it('fr : semaine, lots et indicateurs', async () => {
    const { container } = await ouvrir({ automatique: true })
    expect(indicateurs(container)).toHaveLength(4)
    expect(propre(container.querySelector('.kpis')!.textContent)).toContain('40 h')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Horaires de chantier et équipes')
    expect(propre(container.querySelector('.hr-top')!.textContent)).toBe('5 jours actifs')
    expect([...container.querySelectorAll('.hr-n')].map((e) => e.textContent)).toEqual(['LunLundi', 'MarMardi', 'MerMercredi', 'JeuJeudi', 'VenVendredi', 'SamSamedi', 'DimDimanche'])
    expect(heure('Début Lundi').value).toBe('09:00')
    expect(pastille('Lundi')).toBe('Tous les lots')
    expect(jourDe('Samedi').querySelector('.hr-h')!.textContent).toBe('Fermé')
    expect(within(jourDe('Samedi')).queryByText('Lots disponibles')).toBeNull()
    expect(interrupteur('Lundi').closest('label')!.title).toBe('Désactiver Lundi')
    expect(interrupteur('Samedi').closest('label')!.title).toBe('Activer samedi')
  })

  it('pt : aucun mot français', async () => {
    base.lots = { 1: ['a'] }
    const { container } = await ouvrir({ locale: 'pt', automatique: true })
    expect(screen.getByText('Marcações do Fixy confirmadas, pedidos dos clientes por validar')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Segunda-feira ativo' }).closest('.hr-dia')!.querySelector('.hr-pill')!.textContent?.replace(/\s/g, ' ')).toBe('1 lote')
    expect(paroles(container).filter((parole) => /jours|heures|fermé|tous|lots|réserv|demande|lundi|valider/i.test(parole))).toEqual([])
  })

  it('rien en base et rien d’amorcé : aucun jour inventé', async () => {
    base.jours = []
    const { container } = await ouvrir({ amorcer: false })
    expect(screen.getAllByText('Pas encore réglé')).toHaveLength(7)
    expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true)
    expect(container.querySelector('.hr-top .st')!.className).toContain('warn')
    expect(container.querySelectorAll('.hr-h input')).toHaveLength(0)
  })

  it('heures inversées déjà en base : montrées et dites', async () => {
    base.jours = semaineEnBase((jour) => ([1, 6].includes(jour) ? { start_time: '18:00', end_time: '08:00' } : {}))
    await ouvrir()
    expect(jourDe('Lundi').textContent).toContain("L'heure de fin précède celle du début")
    expect(jourDe('Mardi').textContent).not.toContain('précède')
    // Fermé, le samedi ne gêne personne.
    expect(jourDe('Samedi').textContent).not.toContain('précède')
  })

  it('lot rangé deux fois le même jour : compté une fois', async () => {
    base.lots = { 1: ['a', 'a'] }
    await ouvrir()
    expect(pastille('Lundi')).toBe('1 lot')
  })

  it('aucun lot actif : ni liste ni étiquette ; lot supprimé encore coché : à décocher', async () => {
    base.lots = { 1: ['parti'] }
    const { container, unmount } = await ouvrir({ services: [prestation('a', { active: false })] })
    expect(container.querySelectorAll('.hr-lt, .hr-pill')).toHaveLength(0)
    unmount()
    await ouvrir()
    fireEvent.click(lot('Lundi', 'Lot supprimé'))
    await waitFor(() => expect(envois).toEqual([{ artisan_id: 'fiche-1', dayServices: { 1: [] } }]))
  })

  it('compte invité : lots pas lus par la page, l’écran s’ouvre et le dit', async () => {
    const { container } = await ouvrir({ services: null, artisan: { id: 'invite', user_id: 'compte-1', fiche_societe_id: 'fiche-1' } as unknown as Props['artisan'] })
    expect(container.querySelectorAll('.hr-lt')).toHaveLength(0)
    expect(indicateurs(container)[3]).toContain('—')
    expect(indicateurs(container)[3]).not.toContain('aucun lot')
  })
})

describe('gestes', () => {
  it('ouvrir un jour : montré tout de suite, « Enregistré » après la réponse seulement, un seul envoi', async () => {
    let repondre: (v?: unknown) => void = () => {}
    retenir = new Promise((suite) => { repondre = suite })
    const { container } = await ouvrir()
    fireEvent.click(interrupteur('Samedi'))
    fireEvent.click(interrupteur('Samedi'))
    expect(interrupteur('Samedi').checked).toBe(true)
    await passer()
    expect([etat(container).className, etat(container).textContent]).toEqual(['hr-sv on', 'Enregistrement...'])
    expect(envois).toEqual([{ artisan_id: 'fiche-1', day_of_week: 6, slot_type: 'rdv', is_available: true }])
    repondre()
    await waitFor(() => expect([etat(container).className, etat(container).textContent]).toEqual(['hr-sv ok', 'Enregistré']))
    await waitFor(() => expect(etat(container).className).toBe('hr-sv'))
    expect(interrupteur('Samedi').checked).toBe(true)
  })

  it('un jour de semaine jamais réglé s’ouvre, au lieu de se fermer', async () => {
    base.jours = []
    await ouvrir({ amorcer: false })
    fireEvent.click(interrupteur('Mardi'))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ day_of_week: 2, slot_type: 'rdv', is_available: true, start_time: '08:00' })
    await waitFor(() => expect(heure('Fin Mardi').value).toBe('17:30'))
    // Le week-end, lui, est fermé par défaut : l'interrupteur demande de l'ouvrir.
    fireEvent.click(interrupteur('Dimanche'))
    await waitFor(() => expect(envois).toHaveLength(2))
    expect(envois[1]).toEqual({ artisan_id: 'fiche-1', day_of_week: 0, slot_type: 'rdv', is_available: true })
    await waitFor(() => expect(heure('Début Dimanche').value).toBe('08:00'))
  })

  it('heure tapée chiffre après chiffre : une seule part', async () => {
    await ouvrir()
    for (const value of ['01:00', '10:00', '10:30']) fireEvent.change(heure('Début Lundi'), { target: { value } })
    expect(heure('Début Lundi').value).toBe('10:30')
    await waitFor(() => expect(envois).toEqual([{ availability_id: 'c1', field: 'start_time', value: '10:30' }]))
  })

  it('fin avant le début : dit, ancienne heure remise, rien n’est envoyé', async () => {
    const { container } = await ouvrir()
    fireEvent.change(heure('Fin Lundi'), { target: { value: '08:00' } })
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(expect.stringContaining("l'heure de fin de lundi doit être postérieure")))
    await passer()
    expect(heure('Fin Lundi').value).toBe('17:00')
    expect(envois).toEqual([])
    expect(etat(container).textContent).toBe('')
  })

  it('heure remise comme avant pendant la frappe : rien ne part', async () => {
    const { container } = await ouvrir()
    for (const value of ['10:00', '09:00']) fireEvent.change(heure('Début Lundi'), { target: { value } })
    expect(etat(container).textContent).toBe('Enregistrement...')
    await waitFor(() => expect(etat(container).textContent).toBe(''))
    expect(envois).toEqual([])
  })

  it('les deux heures d’un jour changées ensemble se jugent ensemble', async () => {
    await ouvrir()
    fireEvent.change(heure('Début Lundi'), { target: { value: '18:00' } })
    fireEvent.change(heure('Fin Lundi'), { target: { value: '20:00' } })
    await waitFor(() => expect(envois.map(({ field, value }) => `${field} ${value}`)).toEqual(['start_time 18:00', 'end_time 20:00']))
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('champ vidé : rien ne part ; écran quitté pendant la frappe : l’heure part', async () => {
    const { unmount } = await ouvrir()
    fireEvent.change(heure('Fin Lundi'), { target: { value: '' } })
    expect(heure('Fin Lundi').value).toBe('17:00')
    await passer()
    expect(envois).toEqual([])
    fireEvent.change(heure('Fin Lundi'), { target: { value: '19:00' } })
    unmount()
    await waitFor(() => expect(envois).toEqual([{ availability_id: 'c1', field: 'end_time', value: '19:00' }]))
  })

  it('cocher un lot d’un jour', async () => {
    await ouvrir()
    fireEvent.click(lot('Mardi', 'Lot b'))
    expect(lot('Mardi', 'Lot b').checked).toBe(true)
    await waitFor(() => expect(envois).toEqual([{ artisan_id: 'fiche-1', dayServices: { 2: ['b'] } }]))
    expect(pastille('Mardi')).toBe('1 lot')
    expect(pastille('Lundi')).toBe('Tous les lots')
  })

  it('lot coché puis décoché : « Enregistré » attend la seconde réponse', async () => {
    const reponses: Array<(v?: unknown) => void> = []
    const attente = () => { retenir = new Promise((suite) => { reponses.push(suite) }) }
    const { container } = await ouvrir()
    attente()
    fireEvent.click(lot('Lundi', 'Lot a'))
    await waitFor(() => expect(envois).toHaveLength(1))
    attente()
    fireEvent.click(lot('Lundi', 'Lot a'))
    reponses[0]()
    await waitFor(() => expect(envois).toHaveLength(2))
    expect(etat(container).textContent).toBe('Enregistrement...')
    reponses[1]()
    await waitFor(() => expect(etat(container).textContent).toBe('Enregistré'))
    expect(lot('Lundi', 'Lot a').checked).toBe(false)
    expect(envois.map(({ dayServices }) => dayServices)).toEqual([{ 1: ['a'] }, { 1: [] }])
  })

  it('stockage du navigateur plein : le lot est enregistré en base, et le mot ne reste pas en attente', async () => {
    const { container } = await ouvrir()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein') })
    fireEvent.click(lot('Lundi', 'Lot a'))
    await waitFor(() => expect(etat(container).textContent).toBe('Enregistré'))
    expect(base.lots).toEqual({ 1: ['a'] })
  })

  it('acceptation : phrase vraie dans chaque position', async () => {
    await ouvrir({ automatique: true })
    const bouton = screen.getByRole('button', { name: 'Automatique', description: 'Rendez-vous de Fixy confirmés, demandes des clients à valider' })
    expect(bouton.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => expect(m.ecrireLaFiche).toHaveBeenCalledTimes(1))
    expect(m.ecrireLaFiche).toHaveBeenCalledWith({ auto_accept: false })
    expect(await screen.findByRole('button', { name: 'Manuel', description: 'Validation manuelle par le responsable' })).toBeTruthy()
  })
})

describe('échecs', () => {
  const ECHEC = "Les horaires n'ont pas été enregistrés. Réessayez."
  it.each([
    ['jour', () => fireEvent.click(interrupteur('Samedi')), () => interrupteur('Samedi').checked, false],
    ['heure', () => fireEvent.change(heure('Début Lundi'), { target: { value: '10:00' } }), () => heure('Début Lundi').value, '09:00'],
    ['lot', () => fireEvent.click(lot('Lundi', 'Lot a')), () => lot('Lundi', 'Lot a').checked, false],
  ] as const)('%s refusé : dit, valeur d’avant remise, jamais « Enregistré »', async (_nom, geste, valeur, avant) => {
    refus = () => Response.json({ error: 'refus' }, { status: 500 })
    const { container } = await ouvrir()
    const vus: string[] = []
    const observateur = new MutationObserver(() => vus.push(etat(container).textContent ?? ''))
    observateur.observe(container, { subtree: true, childList: true, characterData: true, attributes: true })
    geste()
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(ECHEC))
    await passer()
    observateur.disconnect()
    expect(valeur()).toBe(avant)
    expect(vus).toContain('Enregistrement...')
    expect(vus).not.toContain('Enregistré')
  })

  it('acceptation refusée : l’interrupteur revient', async () => {
    m.ecrireLaFiche.mockResolvedValue({ data: [], error: null, status: 200 })
    await ouvrir({ automatique: true })
    fireEvent.click(screen.getByRole('button', { name: 'Automatique' }))
    await waitFor(() => expect(m.toastError).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Automatique' })).toBeTruthy())
  })

  it.each([['jours', '/api/availability?'], ['lots par jour', 'availability-services']])('%s pas lus : ni semaine vide ni indicateur ; « Réessayer » relit', async (_nom, chemin) => {
    panneDeLecture = (adresse) => adresse.includes(chemin)
    const { container } = monter()
    expect(await screen.findByText("Les horaires n'ont pas pu être lus.")).toBeTruthy()
    expect(container.querySelectorAll('.kpi, .hr-dia')).toHaveLength(0)
    panneDeLecture = () => false
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByText("Les horaires n'ont pas pu être lus.")).toBeNull()
    await waitFor(() => expect(container.querySelectorAll('.hr-dia')).toHaveLength(7))
  })
})

describe('lectures lentes', () => {
  it('absences de l’agenda sans réponse : l’écran ne les attend pas', async () => {
    sansReponse = (adresse) => adresse.includes('artisan-absences')
    await ouvrir()
    expect(heure('Début Lundi').value).toBe('09:00')
  })

  it('horaires toujours en route : « Chargement », pas une panne', async () => {
    sansReponse = (adresse) => adresse.includes('/api/availability')
    const { container } = monter()
    await passer()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(container.querySelectorAll('.am-vazio, .kpi')).toHaveLength(0)
  })

  it('prestations pas lues : attendues un moment, puis la semaine s’ouvre sans elles', async () => {
    const { container } = monter({ services: null })
    await passer(100)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    await waitFor(() => expect(container.querySelectorAll('.hr-dia')).toHaveLength(7))
    expect(propre(indicateurs(container)[3])).toContain('Non chargé')
  })
})

describe('droits et liste longue', () => {
  it('lecture seule : étiquette, et tout est bloqué', async () => {
    const { container } = await ouvrir({ droits: ferme({ modules: ['horaires'] }) })
    expect(screen.getByText('Lecture seule')).toBeTruthy()
    const champs = [...container.querySelectorAll<HTMLInputElement>('input, .hr-mode')]
    expect(champs.length).toBeGreaterThan(20)
    expect(champs.filter((champ) => !champ.disabled)).toEqual([])
  })

  it('repliée sur les premiers lots et les cochés ; dépliée, elle se cherche', async () => {
    base.lots = { 1: ['l20'] }
    const services = Array.from({ length: 30 }, (_, i) => prestation(`l${i}`, { name: i === 25 ? 'Étanchéité' : `Lot ${i}` }))
    await ouvrir({ services })
    const groupe = within(screen.getByRole('group', { name: 'Lots disponibles, Lundi' }))
    const noms = () => groupe.queryAllByRole('checkbox').map((c) => c.closest('label')!.textContent)
    expect(noms()).toEqual([...Array.from({ length: 8 }, (_, i) => `Lot ${i}`), 'Lot 20'])
    // Décoché par erreur, il reste sous la main.
    fireEvent.click(groupe.getByRole('checkbox', { name: 'Lot 20' }))
    expect(noms()).toContain('Lot 20')
    fireEvent.click(groupe.getByRole('button', { name: 'Voir les 30 lots', expanded: false }))
    expect(noms()).toHaveLength(30)
    fireEvent.change(groupe.getByRole('searchbox'), { target: { value: 'etanch' } })
    expect(noms()).toEqual(['Étanchéité'])
    fireEvent.change(groupe.getByRole('searchbox'), { target: { value: 'zzz' } })
    expect(groupe.getByText('Aucun résultat.')).toBeTruthy()
    fireEvent.click(groupe.getByRole('button', { name: 'Voir moins', expanded: true }))
    expect(noms()).toHaveLength(9)
    // Rouverte, elle repart sans la recherche d'avant.
    fireEvent.click(groupe.getByRole('button', { name: 'Voir les 30 lots' }))
    expect(noms()).toHaveLength(30)
    await passer()
  })
})
