/** Messages d'un rendez-vous dans le design final : lire, écrire, photo, vocal, devis signé. Rien ne se perd ni ne part deux fois. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MessagesRendezVous from '@/components/dashboard/final/mensagens/MessagesRendezVous'
import type { Booking, ChatMessage } from '@/lib/types'
import { LanguageProvider } from '@/lib/i18n/context'
import { paroles, propre } from '../helpers/ecran-final'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } } }))

const RENDEZ_VOUS: Booking = { id: 'r-1', artisan_id: 'fiche-1', status: 'confirmed', booking_date: '2026-10-20', booking_time: '09:30:00', services: { name: 'Peinture' } }
let rang = 0
const recu = (content: string, plus: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `b${++rang}`, booking_id: 'r-1', sender_role: 'client', sender_name: 'Client Essai', content, type: 'text', created_at: new Date(2026, 9, 12, 8, 15).toISOString(), ...plus,
})

type Panne = number | 'reseau' | 'perdue'
const serveur = { messages: [] as ChatMessage[], lecture: undefined as Panne | undefined, envoi: undefined as Panne | undefined, depot: undefined as Panne | undefined, envois: [] as Record<string, unknown>[], depots: [] as FormData[], attente: undefined as Promise<void> | undefined }

const repondre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
function echouer(panne: Panne | undefined): Response | null {
  if (panne === 'reseau') throw new TypeError('Failed to fetch')
  return typeof panne === 'number' ? repondre({ error: 'refus' }, panne) : null
}

async function simuler(adresse: string, { method = 'GET', body, headers }: RequestInit = {}): Promise<Response> {
  expect(headers).toMatchObject({ Authorization: 'Bearer jeton-essai' })
  if (adresse === '/api/upload') {
    serveur.depots.push(body as FormData)
    return echouer(serveur.depot) ?? repondre({ url: `https://fichiers.exemple/${serveur.depots.length}` })
  }
  if (method === 'GET') {
    expect(adresse).toBe('/api/booking-messages?booking_id=r-1')
    return echouer(serveur.lecture) ?? repondre({ data: serveur.messages })
  }
  await serveur.attente
  const corps = JSON.parse(String(body)) as Record<string, string>
  serveur.envois.push(corps)
  const refus = echouer(serveur.envoi)
  if (refus) return refus
  const enregistre = recu(corps.content, { sender_role: 'artisan', type: corps.type ?? 'text', attachment_url: corps.attachment_url })
  serveur.messages = [...serveur.messages, enregistre]
  if (serveur.envoi === 'perdue') throw new TypeError('Failed to fetch')
  return repondre({ data: enregistre })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 12, 10) })
  Object.assign(serveur, { messages: [recu('Bonjour')], lecture: undefined, envoi: undefined, depot: undefined, envois: [], depots: [], attente: undefined })
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.stubGlobal('fetch', vi.fn(simuler))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

/** Envois retenus jusqu'à `lacher`. */
function retenir() {
  let laisser = () => {}
  serveur.attente = new Promise<void>((suite) => { laisser = suite })
  return async () => { laisser(); await attendre() }
}
const attendre = () => act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
/** Un compte par essai : les textes commencés sont gardés par compte. */
let compte = 0
async function ouvrir(langue: 'fr' | 'pt' = 'fr', plus: Partial<Parameters<typeof MessagesRendezVous>[0]> = {}) {
  const props = { rendezVous: RENDEZ_VOUS, compte: `compte-${++compte}`, bloquerAgenda: vi.fn(), enBlocage: null, fermer: vi.fn(), ...plus }
  const rendu = render(<LanguageProvider initialLocale={langue}><MessagesRendezVous {...props} /></LanguageProvider>)
  await attendre()
  return { ...rendu, props }
}
const fenetre = () => within(screen.getByRole('dialog', { name: /Peinture/ }))
const bulles = () => [...document.querySelectorAll('.msg')].map((bulle) => propre(bulle.textContent))
const champ = () => fenetre().getByRole<HTMLInputElement>('textbox', { name: 'Message' })
const cliquer = async (nom: string | RegExp) => { fireEvent.click(fenetre().getByRole('button', { name: nom })); await attendre() }
const envoyer = async (texte: string) => { fireEvent.change(champ(), { target: { value: texte } }); await cliquer('Envoyer') }
const joindre = async () => {
  fireEvent.change(fenetre().getByLabelText('Envoyer une photo', { selector: 'input' }), { target: { files: [new File(['image'], 'facade.jpg', { type: 'image/jpeg' })] } })
  await attendre()
}
const erreur = () => propre(fenetre().getByRole('alert').textContent)

describe('lire', () => {
  it('le sujet, puis chaque genre de message de son côté', async () => {
    serveur.messages = [
      recu('Bonjour\nÀ bientôt'),
      recu('Merci', { sender_role: 'artisan' }),
      recu('Nous vous répondrons vite', { sender_role: 'artisan', type: 'auto_reply' }),
      recu('', { type: 'voice', attachment_url: 'https://fichiers.exemple/voix' }),
      recu('', { sender_role: 'artisan', type: 'devis_sent', metadata: { docNumber: 'DEV-9', totalStr: '120,00 €', docTitle: 'Façade' } }),
      recu('', { sender_role: 'artisan', type: 'devis_sent', metadata: { docNumber: 'DEV-8', totalStr: '90,00 €', signed: true, signer_name: 'Client Essai' } }),
      recu('', { sender_name: undefined, sender_role: 'system', content: 'Rendez-vous confirmé', created_at: 'illisible' }),
    ]
    await ouvrir()
    expect(propre(screen.getByRole('heading').textContent)).toBe('Peinture · 20/10/2026, 09:30')
    expect(bulles()).toEqual([
      "BonjourÀ bientôtClient Essai · Aujourd'hui, 08:15", "MerciAujourd'hui, 08:15", "Nous vous répondrons viteRéponse automatique · Aujourd'hui, 08:15",
      "Message vocalClient Essai · Aujourd'hui, 08:15", "Devis envoyéDEV-9120,00 €FaçadeEn attente de la signature du clientAujourd'hui, 08:15",
      "Devis signéDEV-890,00 €Signé par Client EssaiAujourd'hui, 08:15", 'Rendez-vous confirméClient',
    ])
    expect([...document.querySelectorAll('.msg')].map((bulle) => bulle.classList.contains('eu'))).toEqual([false, true, true, false, true, true, false])
    expect(document.querySelector('audio')).toHaveAttribute('src', 'https://fichiers.exemple/voix')
  })

  it('photo en grand : Échap la referme seule, puis la fenêtre', async () => {
    serveur.messages = [recu('Façade', { type: 'photo', attachment_url: 'https://fichiers.exemple/facade' })]
    const { props } = await ouvrir()
    await cliquer(/^Agrandir\s· Façade$/)
    expect(screen.getByRole('dialog', { name: 'Façade' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Façade' })).toBeNull()
    expect(props.fermer).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(props.fermer).toHaveBeenCalledTimes(1)
  })

  it('vide, non chargé, réservé au gérant : trois phrases différentes', async () => {
    serveur.messages = []
    await ouvrir()
    expect(fenetre().getByText('Pas encore de messages. Écrivez au client.')).toBeInTheDocument()
    cleanup()
    serveur.lecture = 500
    await ouvrir()
    expect(fenetre().getByText(/Messages non chargés/)).toBeInTheDocument()
    Object.assign(serveur, { lecture: undefined, messages: [recu('Enfin')] })
    await cliquer('Réessayer')
    expect(bulles()).toHaveLength(1)
    cleanup()
    serveur.lecture = 403
    await ouvrir()
    expect(fenetre().getByText('Seul le compte du gérant de la société ouvre ces messages.')).toBeInTheDocument()
    expect(fenetre().queryByRole('textbox')).toBeNull()
    expect(fenetre().queryByRole('button', { name: 'Envoyer' })).toBeNull()
  })

  it('en portugais, aucun texte ne reste en français', async () => {
    serveur.messages = [recu('', { type: 'voice', attachment_url: 'https://fichiers.exemple/voix' }), recu('', { type: 'devis_signed', metadata: { docNumber: 'ORC-1', totalStr: '10,00 €', signer_name: 'Cliente', prestationDate: '2026-10-25' } })]
    await ouvrir('pt', { rendezVous: { ...RENDEZ_VOUS, services: null } })
    const dits = [...paroles(document.body)]
    expect(dits).toEqual(expect.arrayContaining(['Mensagens da marcação', 'Orçamento assinado', 'Enviar']))
    expect(dits.filter((texte) => /\b(message|envoyer|devis|signé|rendez-vous|bloquer|photo)\b/i.test(texte))).toEqual([])
  })
})

describe('écrire', () => {
  it('le message part une fois, et le champ se vide', async () => {
    await ouvrir()
    await envoyer(' À demain ')
    expect(serveur.envois).toEqual([{ booking_id: 'r-1', content: 'À demain' }])
    expect([bulles().length, champ().value]).toEqual([2, ''])
  })

  it.each([['fr', 'Écrivez votre message.', 'Envoyer', 'Message'], ['pt', 'Escreva a sua mensagem.', 'Enviar', 'Mensagem']] as const)('champ vide (%s) : le bouton est prêt dès l’ouverture, et dit ce qui manque', async (langue, phrase, bouton, nom) => {
    await ouvrir(langue)
    expect(fenetre().getByRole('button', { name: bouton })).toBeEnabled()
    await cliquer(bouton)
    const saisie = fenetre().getByRole('textbox', { name: nom })
    expect([erreur(), saisie.getAttribute('aria-invalid'), document.activeElement === saisie, serveur.envois]).toEqual([phrase, 'true', true, []])
    fireEvent.change(saisie, { target: { value: 'Oui' } })
    expect(saisie).not.toHaveAttribute('aria-invalid')
    expect(fenetre().queryByRole('alert')).toBeNull()
  })

  it.each([
    [429, undefined, "Le message n'est pas parti. Votre texte est gardé."],
    [500, undefined, "Le message n'est pas parti. Votre texte est gardé."],
    ['reseau', 'reseau', 'Envoi non confirmé : relisez les messages avant de renvoyer.'],
  ] as const)('refus %s : il se dit, et le texte reste', async (envoi, lecture, phrase) => {
    await ouvrir()
    Object.assign(serveur, { envoi, lecture })
    await envoyer('Mon texte')
    expect([erreur(), champ().value]).toEqual([phrase, 'Mon texte'])
    expect(serveur.envois).toHaveLength(1)
  })

  it('réponse perdue : le message enregistré est retrouvé ; un ancien message identique ne compte pas', async () => {
    serveur.messages = [recu('Bien reçu', { sender_role: 'artisan' })]
    await ouvrir()
    serveur.envoi = 'reseau'
    await envoyer('Bien reçu')
    expect(champ()).toHaveValue('Bien reçu')
    serveur.envoi = 'perdue'
    await cliquer('Envoyer')
    expect(champ()).toHaveValue('')
    expect(bulles()).toHaveLength(2)
    expect(fenetre().queryByRole('alert')).toBeNull()
  })

  it('la liste arrive après l’envoi : le message envoyé entre-temps ne disparaît pas', async () => {
    let lacher = () => {}
    const attente = new Promise<void>((suite) => { lacher = suite })
    const avant = [...serveur.messages]
    vi.mocked(fetch).mockImplementationOnce(async () => { await attente; return repondre({ data: avant }) })
    await ouvrir()
    await envoyer('Tout de suite')
    lacher()
    await attendre()
    expect(bulles()).toEqual([expect.stringContaining('Bonjour'), expect.stringContaining('Tout de suite')])
  })

  it('ce qui est tapé pendant l’envoi reste', async () => {
    await ouvrir()
    const lacher = retenir()
    await envoyer('Premier')
    fireEvent.change(champ(), { target: { value: 'Premier et la suite' } })
    await lacher()
    expect([bulles().length, champ().value]).toEqual([2, 'et la suite'])
  })

  it('deux cents messages, la limite du serveur : il ne rend que les premiers ; c’est dit, et le message envoyé reste affiché', async () => {
    const premiers = Array.from({ length: 200 }, (_, i) => recu(`Message ${i}`))
    serveur.messages = premiers
    vi.mocked(fetch).mockImplementation(async (adresse, init) => {
      const reponse = await simuler(String(adresse), init)
      return init?.method === 'POST' ? reponse : repondre({ data: premiers })
    })
    await ouvrir()
    expect(propre(document.querySelector('.msgs .cap')?.textContent ?? null)).toBe('Seuls les 200 premiers messages sont affichés : les plus récents peuvent manquer.')
    await envoyer('Le dernier')
    expect(bulles().at(-1)).toContain('Le dernier')
    serveur.envoi = 'perdue'
    await envoyer('Perdu')
    expect(erreur()).toBe('Envoi non confirmé : relisez les messages avant de renvoyer.')
  })

  it('fenêtre fermée avant l’envoi : le texte commencé est encore là', async () => {
    const { props } = await ouvrir()
    fireEvent.change(champ(), { target: { value: 'À finir' } })
    cleanup()
    await ouvrir('fr', { compte: props.compte })
    expect(champ()).toHaveValue('À finir')
  })
})

describe('photo et message vocal', () => {
  it('la photo est déposée puis envoyée', async () => {
    await ouvrir()
    await joindre()
    expect(Object.fromEntries(serveur.depots[0])).toMatchObject({ bucket: 'booking-attachments', folder: 'messages' })
    expect(serveur.envois).toEqual([{ booking_id: 'r-1', content: '', type: 'photo', attachment_url: 'https://fichiers.exemple/1' }])
    expect(fenetre().getByRole('button', { name: /^Agrandir\s· Photo$/ })).toBeInTheDocument()
  })

  it('envoi refusé : « Renvoyer » reprend la photo sans la déposer deux fois', async () => {
    await ouvrir()
    serveur.envoi = 500
    await joindre()
    expect(erreur()).toBe("La photo n'est pas partie.")
    serveur.envoi = undefined
    await cliquer('Renvoyer')
    expect([serveur.depots.length, serveur.envois.length, bulles().length]).toEqual([1, 2, 2])
    expect(fenetre().queryByRole('button', { name: 'Renvoyer' })).toBeNull()
  })

  it.each([
    [undefined, 'success', 'Photo envoyée.', 2],
    [500, 'error', "La photo n'est pas partie.", 1],
  ] as const)('fenêtre fermée pendant l’envoi (%s) : la suite se dit, et rouverte elle ne l’envoie pas deux fois', async (envoi, genre, phrase, bullesVues) => {
    const { props } = await ouvrir()
    serveur.envoi = envoi
    const lacher = retenir()
    await joindre()
    cleanup()
    await ouvrir('fr', { compte: props.compte })
    // Grisé par `disabled`, il perdrait le clavier.
    expect(fenetre().getByRole('button', { name: 'Envoyer une photo' })).toBeEnabled()
    expect(fenetre().getByRole('button', { name: 'Envoyer une photo' })).toHaveAttribute('aria-disabled', 'true')
    await joindre()
    await cliquer('Enregistrer un message vocal')
    expect(fenetre().queryByText('Enregistrement…')).toBeNull()
    await lacher()
    expect(vi.mocked(toast[genre]).mock.calls).toEqual([[phrase]])
    expect([serveur.depots.length, serveur.envois.length, bulles().length]).toEqual([1, 1, bullesVues])
    expect(fenetre().getByRole('button', { name: 'Envoyer une photo' })).not.toHaveAttribute('aria-disabled')
  })

  it('dépôt refusé : rien n’est envoyé au client', async () => {
    await ouvrir()
    serveur.depot = 413
    await joindre()
    expect([erreur(), serveur.envois]).toEqual(["La photo n'est pas partie.", []])
  })

  describe('micro', () => {
    const piste = { stop: vi.fn() }
    let son = 'x'.repeat(2000)
    class Enregistreur {
      static readonly isTypeSupported = () => true
      state = 'inactive'
      mimeType = 'audio/webm'
      ondataavailable?: (e: { data: Blob }) => void
      onstop?: () => void
      constructor(readonly stream: unknown) {}
      start() { this.state = 'recording' }
      stop() {
        this.state = 'inactive'
        queueMicrotask(() => { this.ondataavailable?.({ data: new Blob([son]) }); this.onstop?.() })
      }
    }
    const autoriser = vi.fn()
    beforeEach(() => {
      piste.stop.mockClear()
      son = 'x'.repeat(2000)
      autoriser.mockReset().mockResolvedValue({ getTracks: () => [piste] })
      vi.stubGlobal('MediaRecorder', Enregistreur)
      vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: autoriser } }))
    })
    const dicter = () => cliquer('Enregistrer un message vocal')

    it('un clic commence, « Arrêter et envoyer » envoie, et le micro est rendu', async () => {
      await ouvrir()
      await dicter()
      expect(fenetre().getByRole('status')).toHaveTextContent('Enregistrement…')
      await cliquer('Arrêter et envoyer')
      expect(serveur.envois).toEqual([{ booking_id: 'r-1', content: '🎤 Message vocal', type: 'voice', attachment_url: 'https://fichiers.exemple/1' }])
      expect(piste.stop).toHaveBeenCalledTimes(1)
      expect(document.querySelector('audio')).toHaveAttribute('src', 'https://fichiers.exemple/1')
    })

    it('« Annuler » ou fermer la fenêtre n’envoie rien, et rend le micro', async () => {
      await ouvrir()
      await dicter()
      await cliquer('Annuler')
      expect(champ()).toBeInTheDocument()
      await dicter()
      cleanup()
      await attendre()
      expect([serveur.depots, serveur.envois, piste.stop.mock.calls.length]).toEqual([[], [], 2])
    })

    it('micro refusé, ou enregistrement trop court : c’est dit, rien ne part', async () => {
      await ouvrir()
      autoriser.mockRejectedValueOnce(new Error('NotAllowedError'))
      await dicter()
      expect(erreur()).toContain("Le micro n'est pas accessible")
      son = 'x'
      await dicter()
      await cliquer('Arrêter et envoyer')
      expect(erreur()).toBe("Enregistrement trop court : rien n'a été envoyé.")
      expect(serveur.depots).toEqual([])
    })
  })
})

describe('devis signé', () => {
  const signe = (prestationDate?: string) => recu('', { type: 'devis_signed', metadata: { docNumber: 'DEV-9', totalStr: '120,00 €', signer_name: 'Client Essai', signed_at: '2026-10-11T10:00:00Z', prestationDate } })

  it('« Bloquer l’agenda » porte le jour prévu ; sans date lisible, pas de bouton', async () => {
    serveur.messages = [signe('2026-10-25'), signe('bientôt'), signe()]
    const { props } = await ouvrir()
    expect(bulles()[0]).toContain('Signé par Client Essai · 11/10/2026')
    expect(fenetre().getAllByRole('button', { name: /Bloquer l'agenda/ })).toHaveLength(1)
    await cliquer(/^Bloquer l'agenda\s· 25\/10\/2026$/)
    expect(props.bloquerAgenda).toHaveBeenCalledWith(serveur.messages[0])
  })

  it('pendant le blocage, on ne peut pas le demander deux fois', async () => {
    serveur.messages = [signe('2026-10-25')]
    await ouvrir('fr', { enBlocage: serveur.messages[0].id })
    await waitFor(() => expect(fenetre().getByRole('button', { name: 'Blocage…' })).toBeDisabled())
  })
})
