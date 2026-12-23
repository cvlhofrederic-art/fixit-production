// tests/components/formulaire-devis-anglais.test.tsx
//
// Formulaire de devis des pages anglaises de Porto (components/en/QuoteRequestForm.tsx : neuf pages de service et
// /en/emergency-home-repair-porto/). Le site envoie lui-même la demande et ses photos (POST /api/quote-request, couvert par
// tests/api/quote-request.test.ts), et ne l'annonce envoyée qu'une fois acceptée. En cas d'échec, rien n'est perdu : la
// demande reste à l'écran, avec des liens WhatsApp et e-mail qui la contiennent. Avant #1074 (22/12/2026), l'écran final
// annonçait « Quote Request Sent! » sans que rien ne soit parti.

import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, createEvent, cleanup, act } from '@testing-library/react'
import QuoteRequestForm from '@/components/en/QuoteRequestForm'

// La réduction elle-même (canvas, absent de jsdom) est couverte par ses propres tests.
const { reduire, alerter } = vi.hoisted(() => ({ reduire: vi.fn(), alerter: vi.fn() }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: reduire }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: alerter }))

const SAISIE = {
  description: 'Leak under the sink & a slow drain.\nWater is off.',
  name: 'Jane Doe',
  phone: '+351 900 000 000',
  email: 'jane@example.test',
  address: 'Foz do Douro, Porto',
}

/** Du poids d'une photo de téléphone : deux dépassent 10 Mo avant d'être réduites, plus après. */
const PHOTO = Object.defineProperty(new File(['photo d’origine'], 'leak.heic', { type: 'image/heic' }), 'size', { value: 6_000_000 })
const REDUITE = new Blob(['réduite'], { type: 'image/jpeg' })

const envoi = vi.fn<(adresse: string, options: { method: string; body: FormData; signal: AbortSignal }) => Promise<Response>>()

beforeEach(() => {
  envoi.mockReset().mockImplementation(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', envoi)
  reduire.mockReset().mockResolvedValue({ dataUrl: '', redimensionnee: true, blob: REDUITE })
  alerter.mockReset()
  // Absent de jsdom ; sert à l'aperçu des photos.
  URL.createObjectURL = vi.fn(() => 'blob:apercu')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Saisit un champ désigné par son libellé, comme le fait un lecteur d'écran. */
const saisir = (libelle: string, value: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value } })

/** Clic de souris ou appui du doigt à un instant donné, en millisecondes. `detail` : 2 pour le deuxième clic d'un double clic. */
const cliquer = (texte: string, instant: number, detail = 1) => {
  const bouton = screen.getByText(texte)
  const clic = createEvent.click(bouton, { detail })
  Object.defineProperty(clic, 'timeStamp', { value: instant })
  fireEvent(bouton, clic)
}

/** Remplit les trois étapes comme un visiteur, et valide. */
function demander({ photos = [], urgence = false, description = SAISIE.description }: { photos?: File[]; urgence?: boolean; description?: string } = {}) {
  const { container } = render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" isEmergency={urgence} />)
  saisir('Describe the issue or work needed', description)
  fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
  if (photos.length > 0) fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: photos } })
  fireEvent.click(screen.getByText('Next: Your Details'))
  saisir('Full name *', SAISIE.name)
  saisir('Phone number *', SAISIE.phone)
  saisir('Email', SAISIE.email)
  saisir('Address / Area in Porto', SAISIE.address)
  fireEvent.click(screen.getByText(urgence ? 'Send Urgent Request' : 'Get Free Quote'))
  return container
}

/** Demande que le serveur refuse avec ce statut : rend le conteneur une fois l'échec affiché. */
async function demanderEnVain(statut: number, options?: Parameters<typeof demander>[0]) {
  envoi.mockResolvedValueOnce(new Response(null, { status: statut }))
  const container = demander(options)
  await screen.findByRole('alert')
  return container
}

/** Adresse du premier lien qui commence par `debut`. */
const adresse = (container: HTMLElement, debut: string) =>
  container.querySelector(`a[href^="${debut}"]`)?.getAttribute('href') ?? 'lien:absent'

const parametres = (container: HTMLElement, debut: string) => new URL(adresse(container, debut)).searchParams

describe('formulaire de devis des pages anglaises : le site envoie la demande', () => {
  it('« Request sent » ne s’affiche qu’une fois la demande acceptée ; d’ici là, rien ne bouge et rien ne part en double', async () => {
    let accepter = (_: Response) => {}
    envoi.mockReturnValueOnce(new Promise((resoudre) => { accepter = resoudre }))
    const container = demander({ photos: [PHOTO, PHOTO] })
    await vi.waitFor(() => expect(envoi).toHaveBeenCalledTimes(1))

    expect(container.textContent).not.toMatch(/\bsent\b/i)
    expect(screen.getByLabelText('Full name *').closest('fieldset')?.disabled).toBe(true)
    fireEvent.click(screen.getByText('Sending…'))
    fireEvent.click(screen.getByText('Describe'))
    expect(screen.queryByText('Sending…')).not.toBeNull()

    await act(async () => accepter(Response.json({ ok: true })))
    expect(document.activeElement?.textContent).toBe('Request sent')
    expect(container.textContent).toContain('We have received your request and your 2 photos, and we will get back to you within 24 hours.')
    expect(envoi).toHaveBeenCalledTimes(1)
  })

  it('tout ce que le visiteur a saisi part, avec ses photos réduites', async () => {
    demander({ photos: [PHOTO] })
    await screen.findByText('Request sent')
    const [adresseEnvoi, { method, body }] = envoi.mock.calls[0]
    expect([method, adresseEnvoi]).toEqual(['POST', '/api/quote-request'])
    const { photos, ...champs } = Object.fromEntries(body)
    expect(champs).toEqual({ service: 'Plumber', ...SAISIE })
    expect(photos).toMatchObject({ type: 'image/jpeg', size: REDUITE.size })
    expect(reduire).toHaveBeenCalledWith(PHOTO, 1600, undefined, { type: 'image/jpeg', qualite: 0.8 })
  })

  it('photo que le navigateur ne sait pas lire : elle part telle quelle', async () => {
    reduire.mockResolvedValueOnce({ dataUrl: '', redimensionnee: false })
    demander({ photos: [PHOTO] })
    await screen.findByText('Request sent')
    expect(envoi.mock.calls[0][1].body.get('photos')).toMatchObject({ name: 'leak.heic', size: PHOTO.size })
  })

  it('urgence : la demande le dit, et l’écran final n’annonce pas une réponse sous 24 heures', async () => {
    const container = demander({ urgence: true })
    await screen.findByText('Request sent')
    expect(envoi.mock.calls[0][1].body.has('urgent')).toBe(true)
    expect(container.textContent).not.toContain('24 hours')
  })
})

describe('formulaire de devis des pages anglaises : un échec est dit, et la demande n’est pas perdue', () => {
  it.each([
    [500, 'Your request could not be sent. The problem is on our side'],
    [403, 'Your request could not be sent. The problem is on our side'],
    [429, 'Too many attempts in a row.'],
    [413, 'Your photos are too large'],
    [415, 'One of your files is not a photo'],
  ])('refus %i : « %s », puis un nouvel essai aboutit avec la même saisie', async (statut, debut) => {
    const container = await demanderEnVain(statut)
    expect(screen.getByRole('alert').textContent).toMatch(new RegExp(`^${debut}`))
    expect(container.textContent).not.toContain('Request sent')

    fireEvent.click(screen.getByText('Get Free Quote'))
    await screen.findByText('Request sent')
    expect(Object.fromEntries(envoi.mock.calls[1][1].body)).toEqual({ service: 'Plumber', ...SAISIE })
    // Seules les pannes de notre côté sont signalées, sans rien de ce que le visiteur a saisi.
    expect(alerter.mock.calls).toEqual(debut.includes('our side') ? [[`Devis EN non envoyé (${statut})`, 'error']] : [])
  })

  it('connexion coupée, ou aucune réponse au bout d’une minute : même message', async () => {
    envoi.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    demander()
    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection')
    vi.useFakeTimers()
    envoi.mockImplementationOnce((_, { signal }) => new Promise((_, rejeter) => signal.addEventListener('abort', () => rejeter(signal.reason))))
    fireEvent.click(screen.getByText('Get Free Quote'))
    await act(() => vi.advanceTimersByTimeAsync(59_000))
    expect(screen.queryByRole('alert')).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(screen.getByRole('alert').textContent).toContain('Check your connection')
    vi.useRealTimers()
    expect(alerter).not.toHaveBeenCalled()
  })

  it('photo effacée ou modifiée depuis son choix : le message le dit, rien ne part ; retirée, l’alerte disparaît', async () => {
    reduire.mockRejectedValueOnce(new DOMException('The file could not be read', 'NotReadableError'))
    demander({ photos: [PHOTO] })
    expect((await screen.findByRole('alert')).textContent).toMatch(/^One of your files is not a photo we can open\. Remove it/)
    expect(envoi).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Photos'))
    fireEvent.click(screen.getByText('×'))
    fireEvent.click(screen.getByText('Next: Your Details'))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByText('Get Free Quote'))
    await screen.findByText('Request sent')
  })

  it('plus de 10 Mo de photos que le navigateur ne sait pas réduire : refusées avant l’envoi', async () => {
    reduire.mockResolvedValue({ dataUrl: '', redimensionnee: false })
    const lourde = (size: number) => Object.defineProperty(new File([''], 'leak.heic'), 'size', { value: size })
    demander({ photos: [lourde(5_000_000), lourde(5_000_001)] })
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Your photos are too large/)
    expect(envoi).not.toHaveBeenCalled()
    cleanup()
    demander({ photos: [lourde(5_000_000), lourde(5_000_000)] })
    await screen.findByText('Request sent')
  })

  it('en secours, la demande est entière par WhatsApp comme par e-mail, et on peut appeler', async () => {
    const container = await demanderEnVain(500)
    const email = parametres(container, 'mailto:contact@vitfix.io?')
    expect(email.get('subject')).toBe('Quote Request - Plumber in Porto')
    const whatsapp = parametres(container, 'https://wa.me/').get('text') ?? ''
    expect(whatsapp).toMatch(/^Hi VITFIX, I need help in Porto\. Service: Plumber\n/)
    for (const valeur of Object.values(SAISIE)) {
      expect(email.get('body')).toContain(valeur)
      expect(whatsapp).toContain(valeur)
    }
    for (const texte of [screen.getByRole('alert').textContent, email.get('body'), whatsapp]) expect(texte).not.toMatch(/photo/i)
    expect(adresse(container, 'tel:')).toBe('tel:+351912014971')
  })

  it('photos choisies : l’écran et la demande de secours disent de les joindre ; urgence : l’objet de l’e-mail le dit', async () => {
    const container = await demanderEnVain(500, { photos: [PHOTO], urgence: true })
    expect(screen.getByRole('alert').textContent).toContain('with your photos attached')
    const email = parametres(container, 'mailto:contact@vitfix.io?')
    for (const texte of [email.get('body'), parametres(container, 'https://wa.me/').get('text')]) {
      expect(texte).toContain('Photos: please attach your photos to this message before sending.')
    }
    expect(email.get('subject')).toBe('URGENT: Quote Request - Plumber in Porto')
  })
})

// Trouvé sur les pages publiées le 22/12/2026, après #1074.
describe('formulaire de devis des pages anglaises : la saisie du visiteur compte et n’est pas perdue', () => {
  it('longue description : le champ accepte 20 000 caractères, la moitié de ce que la route accepte', () => {
    render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    expect(screen.getByLabelText('Describe the issue or work needed')).toHaveAttribute('maxlength', '20000')
  })

  it('texte déjà dans le champ quand la page devient active (« Précédent », chargement lent) : on peut continuer', () => {
    const formulaire = <QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(formulaire)
    ;(container.querySelector('textarea') as HTMLTextAreaElement).value = SAISIE.description
    render(formulaire, { container, hydrate: true })
    fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
    fireEvent.click(screen.getByText('Back'))
    expect((screen.getByLabelText('Describe the issue or work needed') as HTMLTextAreaElement).value).toBe(SAISIE.description)
  })

  it('moitiés d’emoji dans un texte collé : la page tient, et la demande de secours s’en passe, emojis entiers gardés', async () => {
    const container = await demanderEnVain(500, { description: `\udebf ${SAISIE.description} \ud83d\udebf \ud83d Thanks` })
    for (const texte of [parametres(container, 'mailto:contact@vitfix.io?').get('body'), parametres(container, 'https://wa.me/').get('text')]) {
      expect(texte).toContain(`${SAISIE.description} \ud83d\udebf  Thanks`)
    }
  })

  it('double clic sur « Next » : le deuxième clic, tombé sur l’étape qui vient de s’afficher, est ignoré', async () => {
    render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    cliquer('Next: Add Photos (Optional)', 10_000)
    for (const bouton of ['Back', 'Next: Your Details']) {
      cliquer(bouton, 10_300)
      expect(screen.queryByText('Click to add photos')).not.toBeNull()
    }
    cliquer('Next: Your Details', 10_600)
    saisir('Full name *', SAISIE.name)
    saisir('Phone number *', SAISIE.phone)
    cliquer('Get Free Quote', 10_900)
    expect(envoi).not.toHaveBeenCalled()
    cliquer('Get Free Quote', 11_200)
    await screen.findByText('Request sent')
  })

  it('double clic sur « Back », et double clic lent : le deuxième clic est ignoré aussi', () => {
    render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    cliquer('Next: Add Photos (Optional)', 10_000)
    cliquer('Back', 12_000)
    cliquer('Next: Add Photos (Optional)', 12_200, 2)
    expect(screen.queryByText('Describe the issue or work needed')).not.toBeNull()

    cliquer('Next: Add Photos (Optional)', 14_000)
    cliquer('Next: Your Details', 16_000)
    cliquer('Back', 18_000)
    cliquer('Back', 18_200, 2)
    expect(screen.queryByText('Click to add photos')).not.toBeNull()

    cliquer('Next: Your Details', 20_000)
    cliquer('Back', 20_700, 2) // double clic lent : plus d'une demi-seconde entre les deux
    expect(screen.queryByText('Full name *')).not.toBeNull()
    cliquer('Back', 20_700) // au même instant, un clic simple est voulu
    expect(screen.queryByText('Click to add photos')).not.toBeNull()
    cliquer('Back', 21_800, 2) // passé une seconde, plus rien n'est ignoré
    expect(screen.queryByText('Describe the issue or work needed')).not.toBeNull()
  })

  it('photo retirée par erreur : le champ est vidé après chaque choix, sinon le navigateur ignore la même photo', () => {
    const { container } = render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
    const champ = container.querySelector('input[type="file"]') as HTMLInputElement
    // Comme un navigateur, vider le champ vide aussi sa liste de fichiers : elle doit être lue avant.
    const vider = vi.spyOn(champ, 'value', 'set').mockImplementation(() => { Object.defineProperty(champ, 'files', { configurable: true, value: [] }) })
    fireEvent.change(champ, { target: { files: [new File(['x'], 'leak.jpg', { type: 'image/jpeg' })] } })
    expect(vider).toHaveBeenCalledWith('')
    expect(screen.getByAltText('Photo 1')).toBeTruthy()
  })
})
