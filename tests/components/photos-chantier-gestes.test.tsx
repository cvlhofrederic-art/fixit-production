// Photos de chantier, écran partagé par l'artisan et la société : lecture, filtres, envoi, suppression, rattachement à un
// rendez-vous et rapports affichés, avec le contenu exact de chaque appel. Écrits sur l'écran d'avant la sortie de sa
// logique dans des hooks : ce qui y est constaté, défauts compris, ne doit pas changer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Artisan, Booking } from '@/lib/types'

const session = vi.hoisted(() => ({ jeton: 'tok' as string | undefined }))
const toast = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: session.jeton ? { access_token: session.jeton } : null } }) } },
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (cle: string) => cle.replace('proDash.photos.', '') }) }))
vi.mock('next/image', () => ({ default: ({ src }: { src: string }) => <i data-testid="agrandie" data-src={src} /> }))

import PhotosChantierSection from '@/components/dashboard/PhotosChantierSection'

const artisan = { id: 'fiche-1', user_id: 'compte-1' } as unknown as Artisan
const rendezVous = (id: string, status: string, nom?: string) => (
  { id, status, booking_date: '2030-05-04', services: nom ? { name: nom } : undefined }) as unknown as Booking
const RENDEZ_VOUS = [
  rendezVous('r1', 'confirmed', 'Visite'), rendezVous('r2', 'cancelled', 'Annulé'), rendezVous('r3', 'pending'),
  rendezVous('r4', 'completed', 'Pose'), rendezVous('r5', 'confirmed', 'Dépose'), rendezVous('r6', 'confirmed', 'Métré'),
  rendezVous('r7', 'confirmed', 'Sixième'),
]
const PHOTOS = [
  { id: 'p1', url: 'https://essai.test/1.jpg', booking_id: 'r1', taken_at: '2030-05-01T09:05:00Z', label: 'Mur', lat: 41.1235, lng: -8.5, source: 'desktop' },
  { id: 'p2', url: 'https://essai.test/2.jpg', booking_id: null },
]

type Reponse = () => Response | Promise<Response>
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
/** Réponse à chaque sorte d'appel ; chaque essai change celles qui le concernent. */
let reponses: Record<'GET' | 'POST' | 'PATCH' | 'DELETE' | 'rapports', Reponse>

const appels = (methode: string) => vi.mocked(fetch).mock.calls
  .filter(([adresse, options]) => String(adresse).startsWith('/api/artisan-photos') && (options?.method ?? 'GET') === methode)
const ouvrir = async (props: Partial<Parameters<typeof PhotosChantierSection>[0]> = {}) => {
  const vue = render(<PhotosChantierSection artisan={artisan} bookings={RENDEZ_VOUS} orgRole="pro_societe" {...props} />)
  await waitFor(() => expect(screen.queryByText('chargement')).toBeNull())
  return vue
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })

beforeEach(() => {
  localStorage.clear()
  session.jeton = 'tok'
  Object.values(toast).forEach((message) => message.mockClear())
  reponses = {
    GET: () => json({ data: PHOTOS }), POST: () => json({ success: true }), PATCH: () => json({ success: true }),
    DELETE: () => json({ success: true }), rapports: () => json({ rapports: [] }),
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse, options) => (
    String(adresse).startsWith('/api/btp') ? reponses.rapports() : reponses[(options?.method ?? 'GET') as 'GET']()))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

describe('Photos de chantier : lecture et filtres', () => {
  it('lit les photos de la fiche, puis celles du filtre choisi, avec le jeton du compte', async () => {
    await ouvrir()
    fireEvent.click(bouton(/nonAssociees/))
    fireEvent.click(bouton('Visite — 2030-05-04'))
    await waitFor(() => expect(appels('GET')).toHaveLength(3))
    expect(appels('GET')).toEqual(['', '&unassigned=true', '&booking_id=r1'].map((filtre) => (
      [`/api/artisan-photos?artisan_id=fiche-1${filtre}`, { headers: { Authorization: 'Bearer tok' } }])))
  })

  it('un salarié invité lit les photos rangées sous la fiche de sa société', async () => {
    await ouvrir({ artisan: { ...artisan, id: 'salarie', fiche_societe_id: 'fiche-societe' } as unknown as Artisan })
    expect(appels('GET')[0][0]).toBe('/api/artisan-photos?artisan_id=fiche-societe')
  })

  it('propose les cinq premiers rendez-vous qui ne sont pas annulés, et les compte tous', async () => {
    await ouvrir()
    const filtres = screen.getAllByRole('button').map((b) => b.textContent).filter((texte) => texte?.includes('2030-05-04'))
    expect(filtres).toEqual(['Visite', 'RDV', 'Pose', 'Dépose', 'Métré'].map((nom) => `${nom} — 2030-05-04`))
    expect(screen.getByText('2 photos · 6 chantier')).toBeInTheDocument()
  })

  it('montre la position, la source, le rendez-vous et l’heure de chaque photo', async () => {
    await ouvrir()
    const [premiere, seconde] = screen.getAllByRole('img').map((image) => image.closest('.v5-card'))
    expect(premiere).toHaveTextContent(/41\.1235, -8\.5000.*desktop.*01\/05\/2030.*\d\d:05.*Visite — 2030-05-04.*aucunRapportLie/)
    expect(seconde).toHaveTextContent(/mobile.*nonAssociee.*aucunRapportLie/)
    expect(screen.getAllByRole('img').map((image) => image.getAttribute('alt'))).toEqual(['Mur', 'title'])
  })

  it.each([['société', 'pro_societe', 1], ['artisan', 'artisan', 0]])('lecture refusée, %s : liste vide et message ou non', async (_nom, orgRole, messages) => {
    reponses.GET = () => json({ error: 'Accès refusé' }, 403)
    await ouvrir({ orgRole })
    expect(screen.getByText('aucunePhoto')).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalledTimes(messages)
  })

  it('lecture coupée : un message le dit à tous', async () => {
    reponses.GET = () => Promise.reject(new Error('réseau'))
    await ouvrir({ orgRole: 'artisan' })
    expect(toast.error).toHaveBeenCalledWith('erreurChargementPhotos')
  })

  it('agrandit une photo, et la referme', async () => {
    await ouvrir()
    fireEvent.click(screen.getByAltText('Mur'))
    expect(screen.getByTestId('agrandie')).toHaveAttribute('data-src', PHOTOS[0].url)
    fireEvent.click(bouton('fermerPhoto'))
    expect(screen.queryByTestId('agrandie')).toBeNull()
  })
})

describe('Photos de chantier : envoi', () => {
  const fichier = (nom: string, type = 'image/jpeg') => new File(['x'], nom, { type })
  const choisir = async (...fichiers: File[]) => {
    const { container } = await ouvrir()
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: fichiers } })
    await waitFor(() => expect(bouton(/ajouterPhotos/)).toBeEnabled())
  }

  it('envoie les images une par une, avec la fiche, la source et l’heure, puis relit la liste', async () => {
    await choisir(fichier('a.jpg'), fichier('b.png', 'image/png'))
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
    const envois = appels('POST').map(([adresse, options]) => ({ adresse, entetes: options?.headers, corps: Object.fromEntries(options?.body as FormData) }))
    expect(envois).toEqual(['a.jpg', 'b.png'].map((name) => ({
      adresse: '/api/artisan-photos', entetes: { Authorization: 'Bearer tok' },
      corps: { file: expect.objectContaining({ name }), artisan_id: 'fiche-1', source: 'desktop', taken_at: expect.stringMatching(/^\d{4}-.*Z$/) },
    })))
    expect(toast.success).toHaveBeenCalledWith('2 photosAjoutees')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('un fichier qui n’est pas une image n’est pas envoyé ; un refus du serveur est compté', async () => {
    reponses.POST = vi.fn().mockResolvedValueOnce(json({ error: 'non' }, 400)).mockResolvedValue(json({ success: true }))
    await choisir(fichier('plan.pdf', 'application/pdf'), fichier('refusee.jpg'), fichier('bonne.jpg'))
    expect(appels('POST')).toHaveLength(2)
    expect(toast.success).toHaveBeenCalledWith('1 photosAjoutees')
    expect(toast.error.mock.calls).toEqual([['plan.pdf : typeNonSupporte'], ['2 photosEnErreur']])
  })

  it('coupure du réseau : l’envoi s’arrête là, un seul message, la liste n’est pas relue', async () => {
    reponses.POST = vi.fn().mockResolvedValueOnce(json({ success: true })).mockRejectedValue(new Error('réseau'))
    await choisir(fichier('a.jpg'), fichier('b.jpg'), fichier('c.jpg'))
    expect(appels('POST')).toHaveLength(2)
    expect(toast.error.mock.calls).toEqual([['erreurUpload']])
    expect(toast.success).not.toHaveBeenCalled()
    expect(appels('GET')).toHaveLength(1)
  })

  it('session expirée : rien ne part', async () => {
    session.jeton = undefined
    await choisir(fichier('a.jpg'))
    expect(appels('POST')).toHaveLength(0)
    expect(toast.error.mock.calls).toEqual([['sessionExpiree']])
  })
})

describe('Photos de chantier : suppression et rendez-vous', () => {
  it('ne supprime qu’après accord, puis relit la liste', async () => {
    const demande = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    await ouvrir()
    const [supprimer] = screen.getAllByRole('button', { name: 'supprimerLaPhoto' })
    fireEvent.click(supprimer)
    expect(appels('DELETE')).toHaveLength(0)
    fireEvent.click(supprimer)
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
    expect(demande).toHaveBeenCalledWith('supprimerPhoto')
    expect(appels('DELETE')).toEqual([['/api/artisan-photos?id=p1', { method: 'DELETE', headers: { Authorization: 'Bearer tok' } }]])
  })

  it.each([['choisi', 'r4', 'r4'], ['retiré', '', null]])('rendez-vous %s : la photo est modifiée, le choix se ferme et la liste est relue', async (_nom, valeur, envoye) => {
    await ouvrir()
    fireEvent.click(screen.getAllByRole('button', { name: /chantier$/ })[0])
    const choix = screen.getByRole('combobox')
    expect([...choix.querySelectorAll('option')].map((option) => option.value)).toEqual(['', 'r1', 'r3', 'r4', 'r5', 'r6', 'r7'])
    fireEvent.change(choix, { target: { value: valeur } })
    await waitFor(() => expect(appels('GET')).toHaveLength(2))
    expect(appels('PATCH')).toEqual([['/api/artisan-photos', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' }, body: JSON.stringify({ photo_id: 'p1', booking_id: envoye }),
    }]])
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull())
  })

  it('réseau coupé : le message le dit, le choix reste ouvert et la liste n’est pas relue', async () => {
    reponses.PATCH = () => Promise.reject(new Error('réseau'))
    reponses.DELETE = reponses.PATCH
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await ouvrir({ orgRole: 'artisan' })
    fireEvent.click(screen.getAllByRole('button', { name: 'supprimerLaPhoto' })[1])
    fireEvent.click(screen.getAllByRole('button', { name: /chantier$/ })[0])
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r1' } })
    await waitFor(() => expect(toast.error.mock.calls).toEqual([['erreurSuppression'], ['erreurAttributionPhoto']]))
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(appels('GET')).toHaveLength(1)
  })
})

describe('Photos de chantier : rapports', () => {
  const CLE = 'fixit_rapports_fiche-1'
  const ouvrirLeChoix = () => {
    fireEvent.click(screen.getAllByRole('button', { name: /rapport$/ })[0])
    return () => [...screen.getByRole('combobox').querySelectorAll('option')].slice(1).map((option) => option.textContent)
  }

  it('la base l’emporte sur l’appareil, dont les rapports absents de la base restent', async () => {
    localStorage.setItem(CLE, JSON.stringify([
      { id: 'commun', rapportNumber: 'RAP-ANCIEN', linkedPhotoIds: [] },
      { id: 'rap_1', rapportNumber: 'RAP-LOCAL', clientName: 'Client local', interventionDate: '2030-01-02' },
    ]))
    reponses.rapports = () => json({ rapports: [
      { id: 'commun', titre: 'RAP-1', date: '2030-02-03', contenu: { clientName: 'Client' }, photos: ['p1'] },
      { id: 'nu', titre: null, contenu: { rapportNumber: 'RAP-2', interventionDate: '2030-04-05' }, photos: null },
    ] })
    await ouvrir()
    expect(await screen.findByText(/RAP-1 — Client$/)).toBeInTheDocument()
    expect(ouvrirLeChoix()()).toEqual(['RAP-1 — Client — 2030-02-03', 'RAP-2 — Client — 2030-04-05', 'RAP-LOCAL — Client local — 2030-01-02'])
  })

  it('rapport connu seulement en base : rien ne s’enregistre et rien ne le dit', async () => {
    reponses.rapports = () => json({ rapports: [{ id: 'enligne', titre: 'RAP-9', photos: [] }] })
    await ouvrir()
    const options = ouvrirLeChoix()
    await waitFor(() => expect(options()).toHaveLength(1))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'enligne' } })
    expect(localStorage.getItem(CLE)).toBe('[]')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(vi.mocked(fetch).mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('aucun rapport : le choix le dit', async () => {
    localStorage.setItem(CLE, 'illisible')
    await ouvrir()
    ouvrirLeChoix()
    expect(screen.getByText('aucunRapportCree')).toBeInTheDocument()
  })
})
