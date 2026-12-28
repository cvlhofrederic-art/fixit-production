/** Messages du design final, ce qui s'écrit : messages, ordres de service, documents. Rien ne se perd ni ne part deux fois. */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ferme, propre } from '../helpers/ecran-final'
import { appels, conversation, faireRelire, message, ordre, recevoirDuTempsReel, serveur } from '../helpers/messagerie-simulee'
import { blocDeLOrdre, bouton, champ, cliquer, compte, converser, ecrire, envoyer, fenetre, ordreRecu, ouvrir, ouvrirLaFiche, preparer, reservation, retenir, textes } from '../helpers/messages-finaux'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/messagerie-simulee')).moduleSupabase())
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: vi.fn() }))

beforeEach(() => {
  preparer()
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const dits = (genre: 'error' | 'success') => vi.mocked(toast[genre]).mock.calls.map(([texte]) => propre(String(texte)))
const attendre = () => act(async () => { await new Promise((suite) => { setTimeout(suite, 30) }) })
const envois = () => appels('envoi').map(({ corps }) => corps)
const actions = () => appels('action').map(({ corps }) => corps)
const remplir = (nom: RegExp, value: string) => fireEvent.change(fenetre().getByLabelText(nom), { target: { value } })
const champHeure = () => fenetre().getByLabelText(/Heure d'arrivée/, { selector: 'input[type=time]' })
const saisirLHeure = (value: string) => fireEvent.change(champHeure(), { target: { value } })
const valider = async (nom: string) => { await cliquer(fenetre().getByRole('button', { name: nom })) }

async function ouvrirLaConversation(nom = 'Régie Un', premier = 'Premier message', plus: Parameters<typeof ouvrir>[1] = {}) {
  const rendu = await ouvrir('fr', plus)
  await converser(nom)
  await screen.findByText(premier)
  return rendu
}

describe('envoyer un message', () => {
  it('part une fois, avec le nom du contact ; le champ se vide et la bulle s’affiche', async () => {
    await ouvrirLaConversation()
    const lacher = retenir('envoi')
    ecrire('  Je passe demain  ')
    await envoyer()
    await envoyer()
    expect(champ()).toHaveValue('  Je passe demain  ')
    await lacher()
    await attendre()
    expect(envois()).toEqual([{
      artisan_user_id: compte(), sender_id: compte(), contact_id: 'contact-c1', contact_type: 'pro', contact_name: 'Régie Un', content: 'Je passe demain', type: 'text', metadata: { cote: 'artisan' },
    }])
    expect(champ()).toHaveValue('')
    expect(screen.getAllByText('Je passe demain')).toHaveLength(1)
    expect(dits('error')).toEqual([])
  })

  it('un message vide ne part pas', async () => {
    await ouvrirLaConversation()
    ecrire('   ')
    await envoyer()
    expect(envois()).toEqual([])
  })

  it.each([
    [409, 'Particulier Deux', 'Bonjour de Deux', "Le message n'est pas parti : ce client n'a pas de rendez-vous avec votre société."],
    [429, 'Régie Un', 'Premier message', 'Trop de messages en une minute. Attendez un peu : votre texte est gardé.'],
    [403, 'Régie Un', 'Premier message', "Le message n'est pas parti. Votre texte est gardé."],
    // Session fermée ailleurs pendant qu'on écrivait.
    [401, 'Régie Un', 'Premier message', "Le message n'est pas parti. Votre texte est gardé."],
  ])('refus %i : il se dit, et le texte reste', async (statut, nom, premier, phrase) => {
    await ouvrirLaConversation(nom, premier)
    serveur.refus.envoi = statut
    ecrire('Mon texte')
    await envoyer()
    await attendre()
    expect(dits('error')).toEqual([phrase])
    expect(champ()).toHaveValue('Mon texte')
    expect(envois()).toHaveLength(1)
  })

  it('réponse perdue mais message enregistré : il est retrouvé, jamais renvoyé', async () => {
    await ouvrirLaConversation()
    Object.assign(serveur, { refus: { envoi: 'reseau' }, reponsePerdue: true })
    ecrire('Une seule fois')
    await envoyer()
    await attendre()
    expect([envois().length, champ().value, dits('error')]).toEqual([1, '', []])
    expect(screen.getAllByText('Une seule fois')).toHaveLength(1)
  })

  it('réponse perdue et message non enregistré : un ancien message identique ne fait pas croire qu’il est parti', async () => {
    serveur.messages.push(message('c1', 'Bien reçu', { metadata: { cote: 'artisan' } }))
    await ouvrirLaConversation()
    serveur.refus.envoi = 'reseau'
    ecrire('Bien reçu')
    await envoyer()
    await attendre()
    expect(dits('error')).toEqual(["Le message n'est pas parti. Votre texte est gardé."])
    expect(champ()).toHaveValue('Bien reçu')
  })

  it('réseau coupé pour tout : l’envoi se dit non confirmé, et le texte reste', async () => {
    await ouvrirLaConversation()
    Object.assign(serveur.refus, { envoi: 'reseau', messages: 'reseau', listes: 'reseau' })
    ecrire('Peut-être')
    await envoyer()
    await attendre()
    expect(dits('error')).toEqual(['Envoi non confirmé : relisez la conversation avant de renvoyer. Votre texte est gardé.'])
    expect(champ()).toHaveValue('Peut-être')
  })

  it('ce qui est tapé pendant l’envoi reste ; un texte commencé attend son contact', async () => {
    await ouvrirLaConversation()
    const lacher = retenir('envoi')
    ecrire('Premier')
    await envoyer()
    ecrire('Premier et la suite')
    await lacher()
    await attendre()
    // Ce qui est parti ne repartira pas avec la suite.
    expect(champ()).toHaveValue('et la suite')
    await converser('Particulier Deux')
    expect(champ()).toHaveValue('')
    await converser('Régie Un')
    expect(champ()).toHaveValue('et la suite')
  })

  it('réseau coupé juste après l’envoi : la copie locale, plus ancienne, n’efface ni le message envoyé ni celui reçu', async () => {
    await ouvrirLaConversation()
    serveur.refus.messages = 'reseau'
    ecrire('Bien parti')
    await envoyer()
    await attendre()
    await recevoirDuTempsReel('INSERT', message('c1', 'Bien reçu'))
    await faireRelire(5_000)
    expect(textes('.msgs .msg > span').slice(-2)).toEqual(['Bien parti', 'Bien reçu'])
  })

  it('texte réécrit pendant l’envoi : il reste entier', async () => {
    await ouvrirLaConversation()
    const lacher = retenir('envoi')
    ecrire('Premier')
    await envoyer()
    ecrire('Tout autre chose')
    await lacher()
    await attendre()
    expect(champ()).toHaveValue('Tout autre chose')
  })

  it('Entrée restée enfoncée après un refus ne renvoie pas le message', async () => {
    await ouvrirLaConversation()
    expect(fireEvent.keyDown(champ(), { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(champ(), { key: 'Enter', repeat: true })).toBe(false)
  })

  it('deux conversations envoient en même temps : chaque message chez son contact, un refus ne touche pas l’autre', async () => {
    await ouvrirLaConversation()
    let lacherPremier = () => {}
    serveur.attente.envoi = new Promise<void>((suite) => { lacherPremier = suite })
    ecrire('Pour la régie')
    await envoyer()
    await converser('Particulier Deux')
    await screen.findByText('Bonjour de Deux')
    delete serveur.attente.envoi
    ecrire('Pour Deux')
    await envoyer()
    await attendre()
    expect(champ()).toHaveValue('')
    serveur.refus.envoi = 403
    await act(async () => { lacherPremier() })
    await attendre()
    expect(envois().map((corps) => [corps?.contact_id, corps?.contact_type, corps?.content])).toEqual([['contact-c1', 'pro', 'Pour la régie'], ['contact-c2', 'particulier', 'Pour Deux']])
    expect(textes('.msgs .msg > span')).toEqual(['Bonjour de Deux', 'Pour Deux'])
    await converser('Régie Un')
    expect(champ()).toHaveValue('Pour la régie')
  })

  it('une relecture partie avant l’envoi arrive après : le message envoyé ne disparaît pas', async () => {
    await ouvrirLaConversation()
    let lacherLAncienne = () => {}
    const avant = [...serveur.messages]
    const lire = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementationOnce(async () => {
      await new Promise<void>((suite) => { lacherLAncienne = suite })
      return { ok: true, status: 200, json: async () => ({ messages: structuredClone(avant.filter((m) => m.conversation_id === 'c1')) }) } as Response
    })
    await faireRelire(5_000)
    vi.mocked(fetch).mockImplementation(lire)
    ecrire('Bien parti')
    await envoyer()
    await attendre()
    expect(screen.getAllByText('Bien parti')).toHaveLength(1)
    await act(async () => { lacherLAncienne() })
    await attendre()
    expect(screen.getAllByText('Bien parti')).toHaveLength(1)
  })

  it('l’écran se ferme pendant la saisie : le texte est encore là au retour', async () => {
    const { props } = await ouvrirLaConversation()
    ecrire('À finir')
    cleanup()
    await ouvrir('fr', { artisan: props.artisan })
    await converser('Régie Un')
    expect(champ()).toHaveValue('À finir')
  })

  it('écran quitté pendant l’envoi : au retour, le texte gardé ne peut pas partir deux fois, puis il s’efface', async () => {
    const { props } = await ouvrirLaConversation()
    const lacher = retenir('envoi')
    ecrire('Une fois')
    await envoyer()
    cleanup()
    await ouvrir('fr', { artisan: props.artisan })
    await converser('Régie Un')
    expect(champ()).toHaveValue('Une fois')
    await envoyer()
    await lacher()
    await attendre()
    expect(envois()).toHaveLength(1)
    expect(champ()).toHaveValue('')
  })

  it('conversation changée pendant l’envoi : le message n’apparaît pas chez l’autre contact', async () => {
    await ouvrirLaConversation()
    const lacher = retenir('envoi')
    ecrire('Pour la régie')
    await envoyer()
    await converser('Particulier Deux')
    await screen.findByText('Bonjour de Deux')
    retenir('messages')
    await lacher()
    await attendre()
    expect(textes('.msgs .msg > span')).toEqual(['Bonjour de Deux'])
  })

  it('message déjà relu quand la réponse de l’envoi arrive : une seule bulle', async () => {
    await ouvrirLaConversation()
    const parti = message('c1', 'Une seule fois', { sender_id: compte() })
    Object.assign(serveur, { enregistre: false, envoye: { message: parti } })
    const lacher = retenir('envoi')
    ecrire('Une seule fois')
    await envoyer()
    serveur.messages.push(parti)
    await faireRelire(5_000)
    expect(screen.getAllByText('Une seule fois')).toHaveLength(1)
    retenir('messages')
    await lacher()
    await attendre()
    expect(screen.getAllByText('Une seule fois')).toHaveLength(1)
  })

  it('le champ se vide dès que le message est enregistré, sans attendre la liste', async () => {
    await ouvrirLaConversation()
    retenir('listes')
    ecrire('Enregistré')
    await envoyer()
    await attendre()
    expect(champ()).toHaveValue('')
  })

  it('un contact à la fois particulier et professionnel : deux conversations, deux textes commencés', async () => {
    serveur.conversations.push(conversation('c3', 'Régie Un', { contact_id: 'contact-c1', contact_type: 'particulier', last_message_preview: 'Côté privé' }))
    serveur.messages.push(message('c3', 'Message privé'))
    await ouvrirLaConversation('Côté privé', 'Message privé')
    ecrire('Texte privé')
    await converser('Réparer la gouttière')
    expect(await screen.findByText('Premier message')).toBeInTheDocument()
    expect(textes('.conv.on .mg-l2 small')).toEqual(['Réparer la gouttière'])
    expect(champ()).toHaveValue('')
    await converser('Côté privé')
    expect(await screen.findByText('Message privé')).toBeInTheDocument()
    expect(champ()).toHaveValue('Texte privé')
  })

  it('une réponse rapide remplit le champ, sans envoyer', async () => {
    await ouvrirLaConversation('Particulier Deux', 'Bonjour de Deux')
    await cliquer(bouton('Accès requis'))
    expect(propre(champ().value)).toBe("Nous avons besoin d'accéder au logement. Quand pouvez-vous nous ouvrir ?")
    expect(envois()).toEqual([])
  })
})

describe('nouvelle conversation', () => {
  beforeEach(() => {
    serveur.clients = [{ id: 'neuf', name: 'Zoé Essai', address: '3 rue du Test, 69001 Lyon' }, { id: 'contact-c2', name: 'Particulier Deux' }, { id: null, name: 'Sans compte' }, { id: 'x', name: ' ' }]
  })

  it('un client déjà en conversation la rouvre', async () => {
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    await waitFor(() => expect(textes('.nc-l b')).toEqual(['Particulier Deux', 'Zoé Essai']))
    await cliquer(fenetre().getByRole('button', { name: /Particulier Deux/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Bonjour de Deux')).toBeInTheDocument()
  })

  it('sinon elle naît avec le premier message, au nom du client', async () => {
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    fireEvent.change(fenetre().getByRole('searchbox'), { target: { value: 'lyon' } })
    await cliquer(await screen.findByRole('button', { name: /Zoé Essai/ }))
    expect(textes('.chat-h small')).toEqual(['Particulier · Lyon'])
    expect(textes('.msgs')).toEqual(['Pas encore de messages. Écrivez le premier.'])
    expect(envois()).toEqual([])
    ecrire('Bonjour Zoé')
    await envoyer()
    expect(await screen.findByText('Bonjour Zoé', { selector: '.msg span' })).toBeInTheDocument()
    expect(envois()).toEqual([expect.objectContaining({ contact_id: 'neuf', contact_type: 'particulier', contact_name: 'Zoé Essai', content: 'Bonjour Zoé' })])
    // Le second message va dans la même conversation.
    ecrire('Encore')
    await envoyer()
    await screen.findByText('Encore', { selector: '.msg span' })
    expect(serveur.conversations.filter((c) => c.contact_id === 'neuf')).toHaveLength(1)
  })

  it('le client écrit pendant qu’on lui écrit pour la première fois : sa conversation s’ouvre à la place de la page blanche', async () => {
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    await cliquer(await screen.findByRole('button', { name: /Zoé Essai/ }))
    ecrire('Je commence')
    serveur.conversations.push(conversation('née', 'Zoé Essai', { contact_id: 'neuf', contact_type: 'particulier' }))
    serveur.messages.push(message('née', 'Vous êtes là ?'))
    await faireRelire(8_000)
    expect(await screen.findByText('Vous êtes là ?')).toBeInTheDocument()
    expect(champ()).toHaveValue('Je commence')
  })

  it('un donneur d’ordre, que ses rendez-vous rangent parmi les clients : c’est sa conversation professionnelle qui s’ouvre', async () => {
    serveur.ordres = [ordreRecu('o1', 'en_attente', { mission_id: 'r-1' }), ordreRecu('o2', 'accepte', { mission_id: 'r-2' }, 'c9', 'Régie Neuf')]
    // Le premier porte le même compte que la conversation ; le second, celui du gestionnaire qui a passé l'ordre.
    serveur.clients = [{ id: 'contact-c1', name: 'Régie Un', bookings: [{ id: 'r-1' }] }, { id: 'gestionnaire', name: 'Régie Neuf', bookings: [{ id: 'r-2' }] }, { id: 'neuf', name: 'Zoé Essai', bookings: [{ id: 'r-3' }] }]
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    await waitFor(() => expect(textes('.nc-l .bdg')).toEqual(['Pro', 'Pro', 'Particulier']))
    await cliquer(fenetre().getByRole('button', { name: /Régie Neuf/ }))
    ecrire('Bonjour')
    await envoyer()
    await attendre()
    expect(envois()).toEqual([expect.objectContaining({ contact_id: 'contact-c9', contact_type: 'pro', content: 'Bonjour' })])
    await cliquer(bouton('Nouvelle conversation'))
    await cliquer(await screen.findByRole('button', { name: /Régie Un\s*Pro/ }))
    expect(await screen.findByText('Premier message')).toBeInTheDocument()
  })

  it('liste des conversations jamais lue : ni « pas encore de messages », ni message déclaré parti sans le savoir', async () => {
    serveur.conversations.push(conversation('ancienne', 'Zoé Essai', { contact_id: 'neuf', contact_type: 'particulier' }))
    serveur.messages.push(message('ancienne', 'Bonjour', { metadata: { cote: 'artisan' } }))
    serveur.refus.listes = 500
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    await cliquer(await screen.findByRole('button', { name: /Zoé Essai/ }))
    expect(textes('.msgs')).toEqual(['Messages non chargés. Réessayer'])
    ecrire('Bonjour')
    delete serveur.refus.listes
    serveur.refus.envoi = 'reseau'
    await envoyer()
    await attendre()
    expect(dits('error')).toEqual(['Envoi non confirmé : relisez la conversation avant de renvoyer. Votre texte est gardé.'])
    expect(champ()).toHaveValue('Bonjour')
  })

  it('clients non chargés : le dire et réessayer', async () => {
    serveur.refus.clients = 500
    await ouvrir()
    await cliquer(bouton('Nouvelle conversation'))
    await waitFor(() => expect(textes('.nc-l')).toEqual(['Clients non chargés. Réessayer']))
    delete serveur.refus.clients
    await valider('Réessayer')
    await waitFor(() => expect(textes('.nc-l b')).toHaveLength(2))
  })
})

describe('accepter un ordre', () => {
  const ouvrirLaFenetre = async (plus: Parameters<typeof ouvrir>[1] = {}) => {
    const rendu = await ouvrir('fr', plus)
    await cliquer(blocDeLOrdre('o1').getByRole('button', { name: 'Accepter' }))
    await waitFor(() => expect(fenetre().getByRole('button', { name: "Confirmer et bloquer l'agenda" })).toBeEnabled())
    return rendu
  }
  const CONFIRMER = "Confirmer et bloquer l'agenda"

  it('les heures libres du jour demandé, d’après l’agenda ; l’heure et la durée choisies partent', async () => {
    serveur.evenements = [{ date: '2026-10-13', heureDebut: '08:00', heureFin: '09:30', statut: 'prevu' }]
    const { props } = await ouvrirLaFenetre({ reservations: [reservation('r-1', { booking_time: '18:30:00' })] })
    expect(appels('agenda')[0].url).toContain('du=2026-10-13&au=2026-10-13')
    expect(textes('.os-vl span')).toEqual(['10:00', '11:00', '14:00', ''])
    fireEvent.click(fenetre().getByRole('radio', { name: /14:00/ }))
    remplir(/Durée/, '120')
    expect(textes('.dlg [role=status]')).toEqual(['Créneau bloqué : 14:00 → 16:00'])
    await valider(CONFIRMER)
    await attendre()
    expect(actions()).toEqual([{ artisan_user_id: compte(), artisan_name: 'Entreprise Essai', message_id: 'o1', action: 'accepte', arrival_time: '14:00', duration_hours: '2' }])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(dits('success')).toEqual(['Ordre de service accepté · 13/10/2026, 14:00 → 16:00'])
    expect(textes('.os-kt b')).toEqual(['0', '1', '0', '0'])
    expect(props.relireReservations).toHaveBeenCalled()
  })

  it('une autre heure : obligatoire, et un rendez-vous qui gêne se dit sans interdire', async () => {
    await ouvrirLaFenetre({ reservations: [reservation('r-1', { booking_time: '11:00:00', duration_minutes: 90 })] })
    fireEvent.click(fenetre().getByRole('radio', { name: /Autre heure/ }))
    saisirLHeure('')
    await valider(CONFIRMER)
    expect(fenetre().getByRole('alert')).toHaveTextContent("Indiquez l'heure d'arrivée.")
    expect(actions()).toEqual([])
    saisirLHeure('10:15')
    expect(textes('.dlg .jn-nt')).toEqual(["Un rendez-vous est déjà noté dans l'agenda de 11:00 à 12:30."])
    await valider(CONFIRMER)
    await attendre()
    expect(actions()).toEqual([expect.objectContaining({ arrival_time: '10:15', duration_hours: '4' })])
  })

  it('une absence enregistrée en base compte, même si la page ne l’a pas encore lue', async () => {
    serveur.absences = [{ id: 'a1', start_date: '2026-10-12', end_date: '2026-10-14', reason: 'Congés' }]
    await ouvrirLaFenetre()
    expect(screen.queryAllByRole('radio')).toEqual([])
    expect(textes('.dlg .jn-nt')).toEqual(["L'agenda indique une absence ce jour-là."])
  })

  it.each(['absences', 'agenda'] as const)('lecture en panne (%s) : aucune heure annoncée libre', async (genre) => {
    serveur.refus[genre] = 'reseau'
    await ouvrirLaFenetre()
    expect(screen.queryAllByRole('radio')).toEqual([])
    expect(textes('.dlg .jn-nt')).toEqual(["L'agenda de la société n'a pas été consulté : vérifiez que l'heure est libre."])
  })

  it('une journée entière déjà prise se dit ainsi, sans « de 00:00 à 00:00 »', async () => {
    serveur.evenements = [{ date: '2026-10-13', journeeEntiere: true, statut: 'prevu' }]
    await ouvrirLaFenetre()
    expect(textes('.dlg .jn-nt')).toEqual(["Un rendez-vous occupe déjà toute la journée dans l'agenda."])
  })

  it('date passée, jour férié, absence : dits dans la fenêtre', async () => {
    const poser = (date_souhaitee: string) => { serveur.ordres[0].ordre_mission = { ...ordre('c1', 'en_attente').ordre_mission as object, date_souhaitee } }
    poser('2026-10-11')
    await ouvrirLaFenetre()
    expect(textes('.dlg .jn-nt').map((t) => t?.split(/[.:]/)[0]?.trim())).toEqual(['La date souhaitée est passée', "Le jour demandé n'est pas travaillé"])
    expect(screen.queryAllByRole('radio')).toEqual([])
    cleanup()
    poser('2026-10-13')
    await ouvrirLaFenetre({ isDateAbsent: () => ({ absent: true }) })
    expect(textes('.dlg .jn-nt')).toEqual(["L'agenda indique une absence ce jour-là."])
  })

  it('agenda illisible : aucune heure annoncée libre, et la fenêtre le dit', async () => {
    serveur.refus.agenda = 503
    await ouvrirLaFenetre()
    expect(screen.queryAllByRole('radio')).toEqual([])
    expect(textes('.dlg .jn-nt')).toEqual(["L'agenda de la société n'a pas été consulté : vérifiez que l'heure est libre."])
    expect(champHeure()).toHaveValue('09:00')
  })

  it('tant que l’agenda n’a pas répondu, on ne confirme pas une heure au hasard', async () => {
    const lacher = retenir('agenda')
    await ouvrir()
    await cliquer(blocDeLOrdre('o1').getByRole('button', { name: 'Accepter' }))
    expect(fenetre().getByRole('button', { name: CONFIRMER })).toBeDisabled()
    expect(textes('.dlg [role=status]')).toEqual(["Lecture de l'agenda…"])
    await lacher()
    await waitFor(() => expect(textes('.os-vl span')).toEqual(['09:00', '10:00', '14:00', '']))
  })

  it('refus : la fenêtre garde la saisie et le dit ; l’ordre n’a pas bougé', async () => {
    serveur.refus.action = 400
    await ouvrirLaFenetre()
    fireEvent.click(fenetre().getByRole('radio', { name: /10:00/ }))
    await valider(CONFIRMER)
    await waitFor(() => expect(fenetre().getByRole('alert')).toHaveTextContent("Rien n'a été enregistré. Réessayez."))
    expect(fenetre().getByRole('radio', { name: /10:00/ })).toBeChecked()
    expect(textes('.os-kt b')).toEqual(['1', '0', '0', '0'])
  })

  it('depuis la fiche : le créneau choisi part directement, une seule fois', async () => {
    await ouvrir()
    await ouvrirLaFiche('o1')
    await waitFor(() => expect(textes('.os-vl')).toHaveLength(4))
    const accepter = bouton(/^Accepter pour/)
    const lacher = retenir('action')
    await cliquer(accepter)
    await cliquer(accepter)
    await lacher()
    await attendre()
    expect(actions()).toEqual([expect.objectContaining({ action: 'accepte', arrival_time: '09:00', duration_hours: '4' })])
    expect(textes('.os-ps li b')).toEqual(['Reçu', 'Planifié', 'En cours', 'Terminé'])
    expect(textes('.os-ps li')[1]).toBe('PlanifiéMar 13/1009:00')
  })

  it('« Autre heure » de la fiche ouvre la fenêtre sur la saisie', async () => {
    await ouvrir()
    await ouvrirLaFiche('o1')
    await waitFor(() => expect(textes('.os-vl')).toHaveLength(4))
    await cliquer(bouton(/Autre heure/))
    expect(fenetre().getByRole('radio', { name: /Autre heure/ })).toBeChecked()
    expect(champHeure()).toBeInTheDocument()
  })
})

describe('faire avancer un ordre', () => {
  const agir = async (nom: string) => { await cliquer(blocDeLOrdre('o1').getByRole('button', { name: nom })); await attendre() }

  it('refuser, puis démarrer et terminer : dit une fois, la liste suit', async () => {
    const { props } = await ouvrir()
    await agir('Refuser')
    expect([dits('success'), textes('.os-kt b')]).toEqual([['Ordre de service refusé'], ['0', '0', '0', '0']])
    expect(props.relireReservations).toHaveBeenCalledTimes(1)
    cleanup()
    serveur.ordres[0].ordre_mission = { ...serveur.ordres[0].ordre_mission as object, statut: 'accepte' }
    await ouvrir()
    await agir('Démarrer')
    await agir('Terminer')
    expect(dits('success').slice(1)).toEqual(['Intervention démarrée', 'Ordre de service terminé'])
    expect(actions().map((corps) => corps?.action)).toEqual(['refuse', 'en_cours', 'termine'])
  })

  it('déjà traité ailleurs (409) : on le dit et l’état du serveur s’affiche', async () => {
    await ouvrir()
    serveur.refus.action = 409
    serveur.ordres[0].ordre_mission = { ...serveur.ordres[0].ordre_mission as object, statut: 'termine' }
    await agir('Refuser')
    expect(dits('error')).toEqual(['Cet ordre de service a changé entre-temps : vous voyez son état actuel.'])
    expect(textes('.os-kt b')).toEqual(['0', '0', '0', '1'])
  })

  it.each([
    [true, {}, 'success', 'Ordre de service refusé'],
    [false, {}, 'error', "Rien n'a été enregistré. Réessayez."],
    [false, { ordres: 'reseau' }, 'error', "Réponse non reçue : vérifiez l'état de l'ordre avant de recommencer."],
  ] as const)('réponse perdue (enregistré : %s) : l’état relu décide de ce qui est dit', async (reponsePerdue, refus, genre, phrase) => {
    await ouvrir()
    Object.assign(serveur, { refus: { action: 'reseau', ...refus }, reponsePerdue })
    await agir('Refuser')
    expect(dits(genre)).toEqual([phrase])
    expect(actions()).toHaveLength(1)
  })

  it('réponse perdue, et un collègue a accepté à une autre heure : son heure est montrée, pas la mienne annoncée', async () => {
    await ouvrir()
    await ouvrirLaFiche('o1')
    await waitFor(() => expect(textes('.os-vl')).toHaveLength(4))
    serveur.refus.action = 'reseau'
    serveur.ordres[0].ordre_mission = { ...serveur.ordres[0].ordre_mission as object, statut: 'accepte', arrival_time: '16:00', duration_minutes: 60 }
    await cliquer(bouton(/^Accepter pour/))
    await attendre()
    expect([dits('success'), dits('error')]).toEqual([[], ['Cet ordre de service a changé entre-temps : vous voyez son état actuel.']])
    expect(textes('.os-ps li')[1]).toContain('16:00')
  })

  it.each([['liste', 'Refuser'], ['fiche', /^Accepter pour/]] as const)('pendant l’envoi (%s), le bouton garde le clavier et ne fait plus rien', async (lieu, nom) => {
    await ouvrir()
    if (lieu === 'fiche') {
      await ouvrirLaFiche('o1')
      await waitFor(() => expect(textes('.os-vl')).toHaveLength(4))
    }
    const geste = blocDeLOrdre('o1').getByRole('button', { name: nom })
    const lacher = retenir('action')
    geste.focus()
    await cliquer(geste)
    expect(geste).toHaveFocus()
    expect(geste).toHaveAttribute('aria-disabled', 'true')
    await cliquer(geste)
    await cliquer(blocDeLOrdre('o1').getAllByRole('button', { name: /^Accepter/ })[0])
    expect(screen.queryByRole('dialog')).toBeNull()
    await lacher()
    await attendre()
    expect(actions()).toHaveLength(1)
  })

  it('second clic d’un double clic : « Démarrer » devenu « Terminer » ne termine pas l’ordre', async () => {
    serveur.ordres[0].ordre_mission = { ...serveur.ordres[0].ordre_mission as object, statut: 'accepte' }
    await ouvrir()
    await agir('Démarrer')
    await act(async () => { fireEvent.click(blocDeLOrdre('o1').getByRole('button', { name: 'Terminer' }), { detail: 2 }) })
    await attendre()
    expect(actions().map((corps) => corps?.action)).toEqual(['en_cours'])
  })

  it('dans la conversation, la carte de l’ordre avance aussi', async () => {
    await ouvrirLaConversation()
    await agir('Refuser')
    expect(textes('.msgs .os-pr b')).toEqual(['Refusé'])
    expect(blocDeLOrdre('o1').queryByRole('button', { name: 'Accepter' })).toBeNull()
  })
})

describe('envoyer un document', () => {
  const ouvrirLaFenetre = async (plus: Parameters<typeof ouvrir>[1] = {}) => {
    await ouvrirLaConversation('Régie Un', 'Premier message', plus)
    await cliquer(bouton('Envoyer un document'))
  }

  it('seulement à un professionnel', async () => {
    await ouvrirLaConversation('Particulier Deux', 'Bonjour de Deux')
    expect(screen.queryByRole('button', { name: 'Envoyer un document' })).toBeNull()
  })

  it('champs manquants : en rouge, rien ne part ; puis la carte part', async () => {
    await ouvrirLaFenetre()
    expect(textes('.dlg .jn-nt')).toEqual(["Le destinataire reçoit une carte avec ces informations. Le PDF n'est pas joint."])
    await valider('Envoyer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Remplissez les champs en rouge.')
    expect(fenetre().getAllByRole('textbox').filter((c) => c.getAttribute('aria-invalid') === 'true')).toHaveLength(3)
    remplir(/Référence/, 'DEV-7')
    remplir(/Montant/, '1.234,50')
    remplir(/Description/, 'Façade')
    await valider('Envoyer')
    await attendre()
    expect(envois()).toEqual([expect.objectContaining({
      metadata: { cote: 'artisan', document: { type: 'devis', reference: 'DEV-7', montant_ttc: 1234.5, description: 'Façade', date: '2026-10-12' } },
    })])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(dits('success')).toEqual(['Document envoyé : DEV-7'])
  })

  it('un montant illisible ne devient pas un autre montant', async () => {
    await ouvrirLaFenetre()
    remplir(/Référence/, 'DEV-7')
    remplir(/Description/, 'Façade')
    remplir(/Montant/, '1.234')
    await valider('Envoyer')
    expect(fenetre().getByLabelText(/Montant/)).toHaveAttribute('aria-invalid', 'true')
    expect(envois()).toEqual([])
  })

  it('reprend un document enregistré ; un rapport n’a pas de montant', async () => {
    const devis = { id: 'd1', docType: 'devis', status: 'envoye', docNumber: 'DEV-2026-3', docTitle: 'Toiture', clientName: 'Régie Un', docDate: '2026-10-02', lines: [{ id: 1, description: 'Tuiles', qty: 1, priceHT: 100, tvaRate: 20, totalHT: 100 }], tvaEnabled: true }
    await ouvrirLaFenetre({ documentsEnregistres: [devis] as never })
    const choix = fenetre().getByLabelText<HTMLSelectElement>(/document enregistré/)
    fireEvent.change(choix, { target: { value: choix.options[1].value } })
    expect(fenetre().getByLabelText(/Référence/)).toHaveValue('DEV-2026-3')
    expect(fenetre().getByLabelText(/Montant/)).toHaveValue('120,00')
    remplir(/Type/, 'rapport')
    expect(fenetre().queryByLabelText(/Montant/)).toBeNull()
  })

  it('écran quitté pendant l’envoi : un second document attend la réponse du premier, et la fenêtre le dit', async () => {
    const saisir = () => { remplir(/Référence/, 'DEV-7'); remplir(/Montant/, '10'); remplir(/Description/, 'Façade') }
    const { props } = await ouvrirLaConversation()
    await cliquer(bouton('Envoyer un document'))
    saisir()
    const lacher = retenir('envoi')
    await valider('Envoyer')
    cleanup()
    await ouvrirLaFenetre({ artisan: props.artisan })
    saisir()
    await valider('Envoyer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Un document est déjà en cours d\'envoi vers ce contact. Attendez sa réponse.')
    await lacher()
    await attendre()
    expect(envois()).toHaveLength(1)
  })

  it('refus : la fenêtre reste ouverte avec sa saisie', async () => {
    serveur.refus.envoi = 400
    await ouvrirLaFenetre()
    remplir(/Référence/, 'DEV-7')
    remplir(/Montant/, '10')
    remplir(/Description/, 'Façade')
    await valider('Envoyer')
    await waitFor(() => expect(fenetre().getByRole('alert')).toHaveTextContent("Le document n'est pas parti."))
    expect(fenetre().getByLabelText(/Référence/)).toHaveValue('DEV-7')
  })
})

it('droits retirés : le hook n’écrit rien en lecture seule', async () => {
  await ouvrir('fr', { droits: ferme({ modules: ['messages'] }) as never })
  await ouvrirLaFiche('o1')
  await attendre()
  expect([envois(), actions()]).toEqual([[], []])
})
