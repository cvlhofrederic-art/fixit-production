// Écran Photos de chantier du design final : ce qu'il montre, ce que chaque compte peut faire, et ce qu'il dit quand une
// lecture ou un geste échoue, dans les deux langues.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import PhotosFinal from '@/components/dashboard/final/photos/PhotosFinal'
import type { Artisan, Booking } from '@/lib/types'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

const langue = vi.hoisted(() => ({ courante: 'fr' }))
const connexion = vi.hoisted(() => ({ jeton: 'tok' as string | undefined }))
const toast = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: connexion.jeton ? { access_token: connexion.jeton } : null } }) } } }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.courante, useTranslation: () => ({ t: (cle: string) => cle, locale: langue.courante }) }))

const artisan = { id: 'fiche-1', user_id: 'compte-1' } as unknown as Artisan
const CLE = 'fixit_rapports_fiche-1'
const [RAPPORT_A, RAPPORT_B] = ['11111111-2222-4333-8444-55555555555a', '11111111-2222-4333-8444-55555555555b']
const RENDEZ_VOUS = [
  { id: 'r1', status: 'confirmed', booking_date: '2030-05-04', booking_time: '09:15:00', services: { name: 'Mur du jardin' }, notes: 'Client: Ana Exemple', address: 'Rue A' },
  { id: 'r2', status: 'cancelled', booking_date: '2030-05-06', services: { name: 'Annulé' } },
  { id: 'r3', status: 'pending', booking_date: '2030-05-09', services: null },
] as unknown as Booking[]
const photo = (id: string, jour: string, autres = {}) => ({ id, url: `https://essai.test/${id}.jpg`, booking_id: null, taken_at: `2030-${jour}T09:05:00`, created_at: `2030-${jour}T09:06:00`, ...autres })
const PHOTOS = [
  photo('p2', '05-07', { booking_id: 'r1', label: 'Mur levé', lat: 41.5, lng: -8.25 }), photo('p1', '05-14', { booking_id: 'r1', label: 'Joints' }), photo('p3', '05-01'),
]
const RAPPORTS = [
  { id: RAPPORT_A, titre: 'RAP-A', date: '2030-05-02', contenu: { clientName: 'Ana Exemple', motif: 'Maçonnerie' }, photos: ['p1'] },
  { id: RAPPORT_B, titre: 'RAP-B', date: '2030-05-08', contenu: {}, photos: [] },
]

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
let reponses: Record<'GET' | 'POST' | 'PATCH' | 'DELETE' | 'rapports' | 'lien', () => Response | Promise<Response>>
const appels = (methode: string, route = '/api/artisan-photos') => vi.mocked(fetch).mock.calls
  .filter(([adresse, options]) => String(adresse).startsWith(route) && (options?.method ?? 'GET') === methode)

const element = (props: Partial<Parameters<typeof PhotosFinal>[0]> = {}) => (
  <PhotosFinal artisan={artisan} droits={toutOuvrir} aller={() => {}} rubrique="Chantiers" bookings={RENDEZ_VOUS} lectureReservations="faite" {...props} />)
const ouvrir = async (props: Partial<Parameters<typeof PhotosFinal>[0]> = {}) => {
  const vue = render(element(props))
  await waitFor(() => expect(screen.queryByText(/^(Chargement|A carregar)…$/)).toBeNull())
  return vue
}
const cartes = () => screen.getAllByRole('figure')
const texteDesCartes = () => cartes().map((carte) => [...carte.querySelectorAll('figcaption > :not(.fo-act), .fo-pills > *')].filter((e) => !e.matches('.fo-pills')).map((e) => propre(e.textContent)))
const groupe = () => within(screen.getByRole('group', { name: 'Filtrer les photos' }))
const filtres = () => groupe().getAllByRole('button').map((bouton) => propre(bouton.textContent))
const filtrer = (nom: RegExp) => fireEvent.click(groupe().getByRole('button', { name: nom }))
const geste = (nom: RegExp, rang = 0) => fireEvent.click(within(cartes()[rang]).getByRole('button', { name: nom }))
const fenetre = () => within(screen.getByRole(screen.queryByRole('alertdialog') ? 'alertdialog' : 'dialog'))
const choisir = (nom: RegExp) => fireEvent.click(fenetre().getByRole('radio', { name: nom }))
const valider = (nom: string) => fireEvent.click(fenetre().getByRole('button', { name: nom }))
const fermee = () => waitFor(() => expect(screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')).toBeNull())

beforeEach(() => {
  langue.courante = 'fr'
  connexion.jeton = 'tok'
  localStorage.clear()
  localStorage.setItem(CLE, JSON.stringify([{ id: RAPPORT_A }, { id: RAPPORT_B }]))
  Object.values(toast).forEach((message) => message.mockClear())
  reponses = {
    GET: () => json({ data: PHOTOS }), POST: () => json({ success: true }), PATCH: () => json({ success: true }), DELETE: () => json({ success: true }),
    rapports: () => json({ rapports: RAPPORTS }), lien: () => json({ success: true }),
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse, options) => {
    if (String(adresse).startsWith('/api/btp')) return options?.method === 'POST' ? reponses.lien() : reponses.rapports()
    return reponses[(options?.method ?? 'GET') as 'GET']()
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 15, 12) })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('Photos de chantier : ce que montre l’écran', () => {
  it('compte toutes les photos, leurs rendez-vous et leurs rapports', async () => {
    const { container } = await ouvrir()
    expect(screen.getByText('3 photos · 1 rendez-vous')).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Photos 3 dernière le 14/05', 'Liées à un rendez-vous 2/3 1 à associer', 'Dans un rapport 1/3 2 sans rapport', 'Rendez-vous photographiés 1 2 photos le 04/05',
    ])
  })

  it('détaille chaque indicateur dans son graphique', async () => {
    const { container } = await ouvrir()
    poserLesMiniGraphiques()
    const [parSemaine, liees, dansUnRapport, photographies] = container.querySelectorAll('.kpi')
    expect(bulles(parSemaine).map(([, texte]) => texte)).toEqual([
      'Semaine du 08/04 · 0', 'Semaine du 15/04 · 0', 'Semaine du 22/04 · 0', 'Semaine du 29/04 · 1', 'Semaine du 06/05 · 1', 'Semaine du 13/05 · 1',
    ])
    expect(bulles(liees)).toEqual([['c-g', 'Joints · 04/05/2030 · Mur du jardin'], ['c-g', 'Mur levé · 04/05/2030 · Mur du jardin'], ['c-a', 'Photo du 01/05/2030 · à associer']])
    expect(bulles(dansUnRapport)[0][1]).toBe('33,3% des photos')
    expect(bulles(photographies).map(([, texte]) => texte)).toEqual(['04/05/2030 · Mur du jardin · 2 photos'])
  })

  it('range les photos de la plus récente à la plus ancienne, avec ce que l’on sait de chacune', async () => {
    await ouvrir()
    expect(texteDesCartes()).toEqual([
      ['Joints', '14/05/2030 à 09:05', '04/05/2030 · Mur du jardin', 'RAP-A · Ana Exemple'],
      ['Mur levé', '41.50000, -8.25000', '07/05/2030 à 09:05', '04/05/2030 · Mur du jardin', 'Aucun rapport associé'],
      ['Photo du 01/05/2030', '01/05/2030 à 09:05', 'Non associée', 'Aucun rapport associé'],
    ])
  })

  it('filtre sur place, sans rien redemander au serveur', async () => {
    await ouvrir()
    expect(filtres()).toEqual(['Toutes 3', 'Non associées 1', '04/05/2030 · Mur du jardin 2'])
    filtrer(/Non associées/)
    expect(texteDesCartes().map(([titre]) => titre)).toEqual(['Photo du 01/05/2030'])
    filtrer(/Mur du jardin/)
    expect(cartes()).toHaveLength(2)
    expect(appels('GET')).toHaveLength(1)
  })

  it('au-delà de six rendez-vous, montre les cinq derniers et un bouton pour les autres', async () => {
    reponses.GET = () => json({ data: Array.from({ length: 7 }, (_, i) => photo(`p${i}`, `05-0${i + 1}`, { booking_id: `r-${i}` })) })
    await ouvrir({ bookings: Array.from({ length: 7 }, (_, i) => ({ id: `r-${i}`, status: 'confirmed', booking_date: `2030-04-0${i + 1}`, services: { name: 'Pose' } }) as unknown as Booking) })
    expect(filtres().slice(2)).toEqual([7, 6, 5, 4, 3].map((jour) => `0${jour}/04/2030 · Pose 1`).concat('Autres rendez-vous 2'))
    filtrer(/Autres/)
    expect(filtres()).toHaveLength(9)
    expect(cartes()).toHaveLength(7)
  })

  it('le filtre choisi reste visible quand des photos plus récentes le font reculer', async () => {
    const sept = Array.from({ length: 7 }, (_, i) => photo(`p${i}`, `05-0${i + 1}`, { booking_id: `r-${i}` }))
    reponses.GET = () => json({ data: sept })
    await ouvrir({ bookings: sept.map(({ booking_id }, i) => ({ id: booking_id, status: 'confirmed', booking_date: `2030-04-0${i + 1}`, services: { name: 'Pose' } }) as unknown as Booking) })
    filtrer(/^03\/04/)
    reponses.GET = () => json({ data: [...sept, photo('neuve', '05-14', { booking_id: 'r-0' })] })
    geste(/Supprimer la photo/)
    valider('Supprimer')
    await waitFor(() => expect(filtres()[2]).toBe('01/04/2030 · Pose 2'))
    expect(groupe().getByRole('button', { name: /^03\/04/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('un filtre dont le rendez-vous n’a plus de photo laisse la place à toutes', async () => {
    await ouvrir()
    filtrer(/Mur du jardin/)
    reponses.GET = () => json({ data: [PHOTOS[2]] })
    geste(/Supprimer la photo/)
    valider('Supprimer')
    await waitFor(() => expect(filtres()).toEqual(['Toutes 1', 'Non associées 1']))
    expect(cartes()).toHaveLength(1)
  })

  it('200 photos reçues : aucun total, et l’écran dit qu’il en manque peut-être', async () => {
    reponses.GET = () => json({ data: Array.from({ length: 200 }, (_, i) => photo(`p${i}`, '05-01')) })
    const { container } = await ouvrir()
    expect(indicateurs(container).map((texte) => texte.slice(-18))).toEqual(Array(4).fill('— Liste incomplète'))
    expect(screen.getByText('Les 200 photos les plus récentes')).toBeInTheDocument()
    expect(screen.getByText(/Liste incomplète : les photos/)).toBeInTheDocument()
  })

  it('beaucoup de photos : la part reliée devient une barre, pas des centaines de pastilles', async () => {
    reponses.GET = () => json({ data: Array.from({ length: 31 }, (_, i) => photo(`p${i}`, '05-01')) })
    const { container } = await ouvrir()
    expect(container.querySelectorAll('.kpi')[1].querySelector('.kx-ticks')).not.toBeNull()
    expect(container.querySelector('.kx-dots')).toBeNull()
  })

  it('lignes abîmées : ni date fausse, ni écran cassé', async () => {
    reponses.GET = () => json({ data: [null, { id: '' }, { id: 'nue' }, { id: 'fausse', taken_at: 'hier', label: '  ', lat: 'x', lng: 3, booking_id: 'inconnu' }] })
    reponses.rapports = () => json({ rapports: [{ id: RAPPORT_A, photos: 'p1' }] })
    localStorage.setItem(CLE, JSON.stringify([null, { id: 'rap_1', linkedPhotoIds: 'nue' }]))
    const { container } = await ouvrir()
    expect(texteDesCartes()).toEqual([['Photo', 'Non associée', 'Aucun rapport associé'], ['Photo', 'Rendez-vous associé', 'Aucun rapport associé']])
    expect(container.textContent).not.toMatch(/undefined|NaN|Invalid/)
  })

  it('sans titre, la photo prend le jour où elle est arrivée, et garde sa date de prise', async () => {
    reponses.GET = () => json({ data: [photo('tardive', '05-01', { created_at: '2030-05-03T08:00:00' })] })
    await ouvrir()
    expect(texteDesCartes()[0].slice(0, 2)).toEqual(['Photo du 03/05/2030', '01/05/2030 à 09:05'])
  })

  it('chaque rendez-vous garde sa couleur quand un autre reçoit une photo plus récente', async () => {
    const couleurs = () => Object.fromEntries(cartes().map((carte) => [carte.querySelector('b')?.textContent, carte.querySelector<HTMLElement>('.ob-tag')?.style.getPropertyValue('--co')]))
    const deux = [photo('a', '05-02', { booking_id: 'r1', label: 'A' }), photo('b', '05-03', { booking_id: 'r3', label: 'B' })]
    reponses.GET = () => json({ data: deux })
    const { unmount } = await ouvrir()
    const avant = couleurs()
    expect(avant.A).not.toBe(avant.B)
    unmount()
    reponses.GET = () => json({ data: [photo('c', '05-14', { booking_id: 'r1', label: 'C' }), ...deux] })
    await ouvrir()
    expect(couleurs()).toEqual({ ...avant, C: avant.A })
  })

  it('image illisible : l’appareil photo prend sa place', async () => {
    const { container } = await ouvrir()
    expect(container.querySelectorAll('.fo-img img')).toHaveLength(3)
    fireEvent.error(container.querySelector('.fo-img img')!)
    expect(cartes()[0].querySelector('.fo-img img')).toBeNull()
    expect(cartes()[0].querySelector('.fo-img .i')).not.toBeNull()
  })

  it('le mode d’emploi est ouvert, sauf au téléphone', async () => {
    const { container, unmount } = await ouvrir()
    expect(container.querySelector('details')).toHaveAttribute('open')
    unmount()
    vi.stubGlobal('innerWidth', 390)
    expect((await ouvrir()).container.querySelector('details')).not.toHaveAttribute('open')
    vi.unstubAllGlobals()
  })
})

describe('Photos de chantier : lectures', () => {
  it('aucune photo : l’écran le dit et propose d’en ajouter', async () => {
    reponses.GET = () => json({ data: [] })
    const { container } = await ouvrir()
    expect(screen.getByText('Aucune photo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter des photos' })).toBeInTheDocument()
    expect(screen.getByText('Comment ça marche ?')).toBeInTheDocument()
    expect(container.querySelector('.kpi')).toBeNull()
  })

  it('lecture en échec : un nouvel essai, et jamais « aucune photo »', async () => {
    reponses.GET = () => json({ error: 'panne' }, 500)
    await ouvrir()
    expect(screen.getByRole('alert')).toHaveTextContent('Les photos n\'ont pas pu être chargées.')
    expect(screen.queryByText('Aucune photo')).toBeNull()
    reponses.GET = () => json({ data: PHOTOS })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(cartes()).toHaveLength(3))
  })

  it('accès refusé : pas de nouvel essai proposé', async () => {
    reponses.GET = () => json({ error: 'non' }, 403)
    await ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent('Votre compte n\'a pas accès aux photos de chantier.')
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ajouter des photos' })).toBeNull()
  })

  it.each([
    ['non lus', () => json({}, 500), toutOuvrir, 'Non chargé'],
    ['fermés à ce compte', () => json({}, 403), ferme({ ecrans: ['rapports'], modules: ['rapports'] }), "Pas d'accès"],
    ['coupés par le serveur', () => json({ rapports: [], plafondsAtteints: { rapports: 1 } }), toutOuvrir, 'Liste incomplète'],
  ])('rapports %s : l’indicateur le dit, et aucune photo n’est dite sans rapport', async (_nom, rapports, droits, phrase) => {
    reponses.rapports = rapports
    const { container } = await ouvrir({ droits })
    expect(indicateurs(container)[2]).toBe(`Dans un rapport — ${phrase}`)
    expect(screen.queryByText('Aucun rapport associé')).toBeNull()
  })

  it('attend les rapports, mais pas plus de quelques secondes', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true, now: new Date(2030, 4, 15, 12) })
    reponses.rapports = () => new Promise(() => {})
    render(element())
    await waitFor(() => expect(appels('GET')).toHaveLength(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(screen.queryAllByRole('figure')).toHaveLength(0)
    await act(async () => { await vi.advanceTimersByTimeAsync(7000) })
    expect(cartes()).toHaveLength(3)
    expect(screen.queryByText('Aucun rapport associé')).toBeNull()
  })

  it.each([
    ['rendez-vous', /^RDV\s:/, 'Rendez-vous non chargés.', { lectureReservations: 'en échec' as const, bookings: [] }],
    ['rapports', /^Rapport\s:/, 'Rapports en ligne non chargés.', {}],
  ])('%s non lus : la fenêtre le dit, et non qu’il n’y en a aucun', async (_nom, bouton, phrase, props) => {
    localStorage.clear()
    reponses.rapports = () => json({}, 500)
    await ouvrir(props)
    geste(bouton)
    expect(fenetre().getByText(phrase)).toBeInTheDocument()
    expect(fenetre().queryByText(/créé/)).toBeNull()
  })

  it('compte invité : une photo reliée à un rendez-vous qu’il ne lit pas n’est pas dite « Non associée »', async () => {
    await ouvrir({ artisan: { ...artisan, fiche_societe_id: 'fiche-societe' } as unknown as Artisan, bookings: [] })
    expect(texteDesCartes().map((textes) => textes[textes.length - 2])).toEqual(['Rendez-vous associé', 'Rendez-vous associé', 'Non associée'])
    expect(appels('GET')[0][0]).toContain('artisan_id=fiche-societe')
    geste(/^RDV\s:/)
    expect(fenetre().getByRole('radio', { name: 'Rendez-vous associé' })).toBeChecked()
    expect(fenetre().getByText("Les rendez-vous de la société ne s'affichent pas dans ce compte.")).toBeInTheDocument()
  })
})

describe('Photos de chantier : gestes', () => {
  it('compte en lecture seule : il voit et agrandit, sans rien pouvoir changer', async () => {
    await ouvrir({ droits: ferme({ modules: ['photos_chantier', 'rapports'] }) })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter des photos' })).toBeNull()
    expect(within(cartes()[0]).getAllByRole('button').map((b) => propre(b.getAttribute('aria-label') ?? ''))).toEqual(['Agrandir : Joints'])
  })

  it('droit sur les photos seulement : le bouton « Rapport » manque', async () => {
    await ouvrir({ droits: ferme({ modules: ['rapports'] }) })
    expect(within(cartes()[0]).getAllByRole('button').map((b) => b.textContent)).toEqual(['', 'RDV', ''])
  })

  it('agrandit une photo ; un clic ou Échap la referme et rend le focus', async () => {
    await ouvrir()
    const image = within(cartes()[1]).getByRole('button', { name: /^Agrandir\s: Mur levé$/ })
    image.focus()
    fireEvent.click(image)
    expect(screen.getByRole('dialog', { name: 'Mur levé' })).toHaveTextContent('Mur levé · 04/05/2030 · Mur du jardin · 07/05/2030 à 09:05 · 41.50000, -8.25000')
    expect(screen.getByRole('button', { name: 'Fermer' })).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(image).toHaveFocus()
    fireEvent.click(image)
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('associe une photo à un rendez-vous, puis relit la liste', async () => {
    await ouvrir()
    geste(/^RDV\s:/, 2)
    // Annulé, un rendez-vous n'est plus proposé.
    expect(fenetre().getAllByRole('radio').map((r) => propre(r.closest('label')?.querySelector('span:last-child')?.textContent))).toEqual([
      'Aucun (dissocier)', 'Rendez-vous09/05/2030', 'Mur du jardin04/05/2030 à 09:15 · Ana Exemple · Rue A',
    ])
    choisir(/Mur du jardin/)
    valider('Associer')
    await fermee()
    expect(JSON.parse(String(appels('PATCH')[0][1]?.body))).toEqual({ photo_id: 'p3', booking_id: 'r1' })
    expect(toast.success).toHaveBeenCalledWith('Photo associée au rendez-vous «\u00a004/05/2030 · Mur du jardin\u00a0»')
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
  })

  it.each([['fr', 'Rechercher un rendez-vous', /^RDV\s:/, 'Associer', 'Aucun résultat.'], ['pt', 'Pesquisar uma marcação', /^Marcação:/, 'Associar', 'Nenhum resultado.']])(
    'plus de douze rendez-vous (%s) : une recherche retrouve le bon, sans perdre la ligne choisie', async (langueDuTest, nom, bouton, action, rien) => {
      langue.courante = langueDuTest
      const bookings = Array.from({ length: 13 }, (_, i) => ({
        id: `r${i}`, status: 'confirmed', booking_date: `2030-04-${10 + i}`, booking_time: '08:00', services: { name: i % 2 ? 'Façade' : 'Toiture' }, client_name: `Cliente ${i}`,
      }) as unknown as Booking)
      reponses.GET = () => json({ data: [photo('p1', '05-14', { booking_id: 'r0' })] })
      await ouvrir({ bookings })
      geste(bouton)
      const montrees = () => fenetre().getAllByRole('radio').map((radio) => (radio as HTMLInputElement).value)
      const chercher = (texte: string) => fireEvent.change(fenetre().getByRole('searchbox', { name: nom }), { target: { value: texte } })
      expect(montrees()).toHaveLength(14)
      // Sans accent ni ordre, dans le nom comme dans le détail ; la photo est reliée à r0.
      chercher('21/04 facade')
      expect(montrees()).toEqual(['r11', 'r0'])
      chercher('introuvable')
      expect(montrees()).toEqual(['r0'])
      expect(fenetre().getByRole('status')).toHaveTextContent(rien)
      chercher('cliente 7')
      choisir(/Cliente 7/)
      expect(montrees()).toEqual(['r7'])
      valider(action)
      await fermee()
      expect(JSON.parse(String(appels('PATCH')[0][1]?.body))).toEqual({ photo_id: 'p1', booking_id: 'r7' })
    })

  it('douze rendez-vous ou moins : pas de recherche', async () => {
    await ouvrir({ bookings: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, status: 'confirmed', booking_date: `2030-04-${10 + i}` }) as unknown as Booking) })
    geste(/^RDV\s:/)
    expect(fenetre().getAllByRole('radio')).toHaveLength(13)
    expect(fenetre().queryByRole('searchbox')).toBeNull()
  })

  it('garde le rendez-vous annulé d’une photo parmi les choix, et sait la dissocier', async () => {
    reponses.GET = () => json({ data: [{ ...PHOTOS[0], booking_id: 'r2' }] })
    await ouvrir()
    geste(/^RDV\s:/)
    expect(fenetre().getByRole('radio', { name: /Annulé/ })).toBeChecked()
    choisir(/Aucun/)
    valider('Associer')
    await fermee()
    expect(JSON.parse(String(appels('PATCH')[0][1]?.body))).toEqual({ photo_id: 'p2', booking_id: null })
    expect(toast.success).toHaveBeenCalledWith('Photo dissociée')
  })

  it('même choix : rien n’est envoyé', async () => {
    await ouvrir()
    geste(/^RDV\s:/)
    valider('Associer')
    await fermee()
    geste(/^Rapport\s:/)
    valider('Associer')
    await fermee()
    expect([appels('PATCH'), appels('POST', '/api/btp'), toast.success.mock.calls]).toEqual([[], [], []])
  })

  it.each([
    ['interdit', () => json({}, 403), 'Votre compte ne permet pas de modifier les photos.'], ['en panne', () => json({}, 500), "Le changement n'a pas été enregistré. Réessayez dans un instant."],
    ['après la fin de la session', () => json({}, 401), 'La session a expiré. Reconnectez-vous.'],
    ['sans réponse', () => Promise.reject(new Error('réseau')), 'Le serveur ne répond pas. Vérifiez la connexion, puis réessayez.'],
  ])('rendez-vous %s : la fenêtre reste, avec le choix et la raison', async (_nom, reponse, message) => {
    reponses.PATCH = reponse
    await ouvrir()
    geste(/^RDV\s:/, 2)
    choisir(/Mur du jardin/)
    valider('Associer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent(message)
    expect(fenetre().getByRole('radio', { name: /Mur du jardin/ })).toBeChecked()
    expect(appels('GET')).toHaveLength(1)
  })

  it('range une photo dans un rapport : la base et l’appareil suivent, l’étiquette aussi', async () => {
    await ouvrir()
    geste(/^Rapport\s:/, 1)
    expect(fenetre().getAllByRole('radio').map((r) => propre(r.closest('label')?.querySelector('span:last-child')?.textContent))).toEqual([
      'Aucun rapport', 'RAP-B08/05/2030', 'MaçonnerieRAP-A · Ana Exemple · 02/05/2030',
    ])
    choisir(/RAP-B/)
    valider('Associer')
    await fermee()
    expect(JSON.parse(String(appels('POST', '/api/btp')[0][1]?.body))).toEqual({ table: 'rapports_btp', action: 'update', id: RAPPORT_B, data: { photos: ['p2'] } })
    expect(toast.success).toHaveBeenCalledWith('Photo associée au rapport RAP-B')
    expect(texteDesCartes()[1]).toContain('RAP-B')
  })

  it('rapport absent de cet appareil : rien n’est enregistré, et la fenêtre dit quoi faire', async () => {
    localStorage.clear()
    await ouvrir()
    geste(/^Rapport\s:/, 1)
    choisir(/RAP-B/)
    valider('Associer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent("Rien n'est enregistré : ce rapport n'est pas encore sur cet appareil. Ouvrez une fois l'écran Rapports de chantier, puis revenez ici.")
    expect(appels('POST', '/api/btp')).toHaveLength(0)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('rapport gardé ici sans sa copie en ligne : un message d’erreur, pas de succès', async () => {
    reponses.lien = () => json({}, 500)
    await ouvrir()
    geste(/^Rapport\s:/)
    choisir(/Aucun rapport/)
    valider('Associer')
    await fermee()
    expect(toast.error).toHaveBeenCalledWith("Modification gardée sur cet appareil : la copie en ligne du rapport n'a pas pu être mise à jour.", { id: 'btp-ecriture-rapports' })
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('aucun rapport : la fenêtre le dit', async () => {
    localStorage.clear()
    reponses.rapports = () => json({ rapports: [] })
    await ouvrir()
    geste(/^Rapport\s:/)
    expect(fenetre().getByText('Aucun rapport créé.')).toBeInTheDocument()
  })

  it('supprime une photo après avoir dit de quel rapport elle disparaît', async () => {
    await ouvrir()
    geste(/^Supprimer/)
    expect(fenetre().getByText(/La photo/)).toHaveTextContent("La photo « Joints » va être supprimée et n'apparaîtra plus dans le rapport RAP-A. Cette action est irréversible.")
    valider('Supprimer')
    await fermee()
    expect(appels('DELETE')[0][0]).toBe('/api/artisan-photos?id=p1')
    expect(toast.success).toHaveBeenCalledWith('Photo supprimée')
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
  })

  it('rapport sans numéro : ni étiquette vide, ni « le rapport Rapport »', async () => {
    reponses.rapports = () => json({ rapports: [{ id: RAPPORT_A, contenu: {}, photos: ['p1'] }] })
    await ouvrir()
    expect(texteDesCartes()[0]).toContain('Rapport')
    geste(/^Supprimer/)
    expect(fenetre().getByText(/La photo/)).toHaveTextContent("va être supprimée et n'apparaîtra plus dans son rapport. Cette")
  })

  it.each([
    ['sortie du filtre', /^RDV\s:/, () => { choisir(/Mur du jardin/); valider('Associer') }, PHOTOS.map((une) => ({ ...une, booking_id: 'r1' }))],
    ['supprimée', /^Supprimer/, () => valider('Supprimer'), PHOTOS.slice(0, 2)],
  ])('photo %s : la fenêtre attend la relecture, puis le focus va à l’écran, pas en haut de la page', async (_nom, bouton, confirmer, relues) => {
    const { container } = await ouvrir()
    container.querySelector('.view, .wrap')?.classList.add('vfx-main')
    filtrer(/Non associées/)
    within(cartes()[0]).getByRole('button', { name: bouton }).focus()
    geste(bouton)
    let relue = () => {}
    reponses.GET = () => new Promise((resoudre) => { relue = () => resoudre(json({ data: relues })) })
    confirmer()
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
    expect(screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')).not.toBeNull()
    relue()
    await fermee()
    await waitFor(() => expect(document.activeElement).toHaveClass('vfx-main'))
  })

  it('photo déjà supprimée ailleurs : la fenêtre le dit, et la liste est relue', async () => {
    reponses.DELETE = () => json({ error: 'Photo introuvable' }, 404)
    reponses.PATCH = reponses.DELETE
    await ouvrir()
    geste(/^Supprimer/)
    reponses.GET = () => json({ data: PHOTOS.slice(0, 1) })
    valider('Supprimer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent("Cette photo n'existe plus : elle a été supprimée entre-temps.")
    await waitFor(() => expect(cartes()).toHaveLength(1))
    fireEvent.keyDown(window, { key: 'Escape' })
    geste(/^RDV\s:/)
    choisir(/Aucun/)
    valider('Associer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent(/n'existe plus/)
    await waitFor(() => expect(appels('GET')).toHaveLength(3))
  })

  it('relecture en échec après un geste : les photos restent, et un message le dit', async () => {
    await ouvrir()
    reponses.GET = () => json({}, 500)
    geste(/^Supprimer/)
    valider('Supprimer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La liste des photos n'a pas pu être mise à jour."))
    expect(cartes()).toHaveLength(3)
  })
})

describe('Photos de chantier : envoi', () => {
  const fichier = (nom: string, type = 'image/jpeg') => new File(['x'], nom, { type })
  const envoyer = (...fichiers: File[]) => fireEvent.change(screen.getByLabelText('Ajouter des photos', { selector: 'input' }), { target: { files: fichiers } })

  it('envoie les fichiers un par un, dit où il en est, puis montre toutes les photos', async () => {
    const attentes: Array<() => void> = []
    reponses.POST = () => new Promise((resoudre) => { attentes.push(() => resoudre(json({ success: true }))) })
    await ouvrir()
    filtrer(/Mur du jardin/)
    envoyer(fichier('a.jpg'), fichier('b.jpg'))
    const bouton = await screen.findByRole('button', { name: 'Envoi… 0/2' })
    expect(bouton).toHaveAttribute('aria-busy', 'true')
    const rouvrir = vi.spyOn(HTMLInputElement.prototype, 'click')
    fireEvent.click(bouton)
    expect(rouvrir).not.toHaveBeenCalled()
    await waitFor(() => expect(attentes).toHaveLength(1))
    attentes[0]()
    expect(await screen.findByRole('button', { name: 'Envoi… 1/2' })).toBeInTheDocument()
    await waitFor(() => expect(attentes).toHaveLength(2))
    attentes[1]()
    expect(await screen.findByRole('button', { name: 'Ajouter des photos' })).toBeInTheDocument()
    expect(toast.success).toHaveBeenCalledWith('2 photos ajoutées')
    await waitFor(() => expect(cartes()).toHaveLength(3))
  })

  it('session expirée : rien ne part, et le même choix peut être refait', async () => {
    await ouvrir()
    const champ = screen.getByLabelText<HTMLInputElement>('Ajouter des photos', { selector: 'input' })
    const vider = vi.spyOn(champ, 'value', 'set')
    connexion.jeton = undefined
    envoyer(fichier('a.jpg'))
    await waitFor(() => expect(toast.error.mock.calls).toEqual([['La session a expiré. Reconnectez-vous.']]))
    expect(appels('POST')).toHaveLength(0)
    expect(vider).toHaveBeenCalledWith('')
  })

  it('dit pourquoi chaque fichier est refusé, sans arrêter les autres', async () => {
    reponses.POST = vi.fn().mockResolvedValueOnce(json({}, 400)).mockResolvedValueOnce(json({}, 429)).mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(json({ success: true }))
    await ouvrir()
    envoyer(fichier('plan.pdf', 'application/pdf'), fichier('mur.heic', 'image/heic'), fichier('trop.jpg'), fichier('coupe.jpg'), fichier('autre.pdf', 'application/pdf'), fichier('SOUS-WINDOWS.HEIC', ''), fichier('bonne.jpg'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1 photo ajoutée'))
    expect(toast.error.mock.calls.map(([message]) => message)).toEqual([
      "plan.pdf, autre.pdf : ce n'est pas une image", 'mur.heic, SOUS-WINDOWS.HEIC : format non accepté : utilisez JPEG, PNG, GIF ou WebP (pas HEIC)',
      "trop.jpg : trop d'envois en une minute : renvoyez dans une minute", 'coupe.jpg : connexion coupée : réessayez',
    ])
  })
})

describe('Photos de chantier : en portugais', () => {
  it('tout l’écran et ses fenêtres parlent portugais, avec le mot du logiciel pour un rendez-vous', async () => {
    langue.courante = 'pt'
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Fotos 3 última a 14/05', 'Associadas a marcações 2/3 1 por associar', 'Num relatório 1/3 2 sem relatório', 'Marcações fotografadas 1 2 fotos a 04/05',
    ])
    const dits = [...paroles(container)]
    for (const bouton of [/^Marcação:/, /^Relatório:/, /^Eliminar/, /^Ampliar/]) {
      geste(bouton)
      dits.push(...paroles(screen.queryByRole('alertdialog') ?? screen.getByRole('dialog')))
      fireEvent.keyDown(window, { key: 'Escape' })
      await fermee()
    }
    expect(dits.filter((mot) => /rendez|rapport\b|supprimer|associée|chantier|annuler|fermer|toutes|photo\b/i.test(mot) && !/^(Chantiers)$/.test(mot))).toEqual([])
    expect(dits).toEqual(expect.arrayContaining(['Todas', 'Não associadas', 'Associar a uma marcação', 'Associar a um relatório', 'Eliminar a foto']))
  })

  it('accorde au pluriel à partir de deux, et à zéro', async () => {
    langue.courante = 'pt'
    reponses.GET = () => json({ data: [] })
    await ouvrir()
    expect(screen.getByText('0 fotos · 0 marcações')).toBeInTheDocument()
  })
})
