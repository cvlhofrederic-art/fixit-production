/** Messages du design final : ce que l'écran montre, dans les deux langues, selon les droits, et quand une lecture échoue. */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ferme, paroles, propre } from '../helpers/ecran-final'
import { appels, conversation, faireRelire, message, recevoirDuTempsReel, serveur } from '../helpers/messagerie-simulee'
import { blocDeLOrdre, bouton, champ, cliquer, compte, converser, ordreRecu, ouvrir, ouvrirLaFiche, preparer, reservation, retenir, textes } from '../helpers/messages-finaux'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/messagerie-simulee')).moduleSupabase())
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: vi.fn() }))

type Droits = NonNullable<Parameters<typeof ouvrir>[1]>['droits']
const LECTURE_SEULE = ferme({ modules: ['messages'] }) as Droits

beforeEach(preparer)
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const noms = () => textes('.conv .mg-n')
const vue = () => document.querySelector('.mg2')!.className
const chercher = (texte: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: texte } })
const boutonsDe = (id: string) => blocDeLOrdre(id).getAllByRole('button').map((b) => propre(b.textContent) || b.getAttribute('title'))

describe('conversations', () => {
  it('les plus récentes d’abord, avec l’aperçu, l’heure et les non lus ; chaque onglet compte les siens', async () => {
    await ouvrir()
    expect(noms()).toEqual(['Particulier Deux', 'Régie Un'])
    expect([textes('.conv .mg-hr'), textes('.conv small'), textes('.conv .mg-nl')]).toEqual([['3 h', 'Hier'], ['Merci à vous', 'Réparer la gouttière'], ['3', '2']])
    expect(textes('.mg-tabs button')).toEqual(['Tous5', 'Particulier3', 'Pro2'])
    await cliquer(screen.getByRole('tab', { name: /^Pro/ }))
    expect(noms()).toEqual(['Régie Un'])
  })

  it('la recherche lit le nom et l’aperçu, et dit quand rien ne correspond', async () => {
    await ouvrir()
    chercher('gouttiere')
    expect(noms()).toEqual(['Régie Un'])
    chercher('introuvable')
    expect(noms()).toEqual([])
    expect(textes('.conv-l .vazio')).toEqual(['Aucune conversation'])
  })

  it('compte vide : rien n’est inventé, et l’on peut commencer', async () => {
    Object.assign(serveur, { conversations: [], messages: [], ordres: [] })
    await ouvrir()
    expect(textes('.conv-l .vazio')).toEqual(["Aucune conversation pour l'instant"])
    expect(textes('.os-ht p')).toEqual(["Aucun ordre de service pour l'instant"])
    expect(textes('.os-kt b')).toEqual(['0', '0', '0', '0'])
    expect(document.body.textContent).not.toContain('traité')
    expect(bouton('Nouvelle conversation')).toBeEnabled()
  })

  it('cinquante conversations d’un même type, la limite du serveur : la liste se dit incomplète', async () => {
    const particulier = conversation('p1', 'Cliente', { contact_type: 'particulier' })
    serveur.conversations = [particulier, ...Array.from({ length: 49 }, (_, i) => conversation(`n${i}`, `Contact ${i}`, { contact_type: 'pro' }))]
    await ouvrir()
    expect(textes('.conv-l .cap')).toEqual([])
    cleanup()
    serveur.conversations.push(conversation('n49', 'Contact 49', { contact_type: 'pro' }))
    await ouvrir()
    expect(textes('.conv-l .cap')).toEqual(['Liste incomplète : les 50 conversations les plus récentes de chaque type.'])
  })

  it('l’heure d’un message avance d’elle-même, sans rien de neuf sur le serveur', async () => {
    serveur.conversations = [conversation('c1', 'Régie Un', { last_message_at: new Date(2026, 9, 12, 9, 48).toISOString() })]
    await ouvrir()
    expect(textes('.mg-hr')).toEqual(['12 min'])
    vi.setSystemTime(new Date(2026, 9, 12, 10, 3))
    await faireRelire(30_000)
    expect(textes('.mg-hr')).toEqual(['15 min'])
  })

  it('liste non chargée : le dire, jamais « aucune conversation », et réessayer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    serveur.refus.listes = 500
    await ouvrir()
    expect(textes('.conv-l .vazio')).toEqual(['Conversations non chargées. Réessayer'])
    delete serveur.refus.listes
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(noms()).toHaveLength(2))
  })

  it('liste gardée de la dernière fois, jamais relue : elle se dit non actualisée', async () => {
    const { props } = await ouvrir()
    await waitFor(() => expect(textes('.conv')).toHaveLength(2))
    cleanup()
    serveur.refus.listes = 'reseau'
    await ouvrir('fr', { artisan: props.artisan })
    expect(textes('.conv')).toHaveLength(2)
    expect(textes('.conv-l .cap')).toEqual(['Liste non actualisée. Réessayer'])
    delete serveur.refus.listes
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(textes('.conv-l .cap')).toEqual([]))
  })

  it('une conversation abîmée ne casse pas la liste', async () => {
    serveur.conversations.push(conversation('c3', '', { contact_name: null, last_message_at: null, last_message_preview: null, unread_count: null }))
    await ouvrir()
    expect([...noms()].sort((a, b) => String(a).localeCompare(String(b)))).toEqual(['Contact', 'Particulier Deux', 'Régie Un'])
  })
})

describe('fil d’une conversation', () => {
  it('chaque bulle de son côté, avec qui et quand ; un message lu par l’autre a sa double coche', async () => {
    const hier = new Date(2026, 9, 11, 9, 0).toISOString()
    serveur.messages = [
      message('c1', 'Reçu\nsur deux lignes', { created_at: hier }),
      message('c1', 'Envoyé', { metadata: { cote: 'artisan' }, read: true, created_at: hier }),
      message('c1', 'Pas encore lu', { metadata: { cote: 'artisan' }, created_at: hier }),
      message('c1', '✅ Mission acceptée', { type: 'system', metadata: { statut: 'accepte' } }),
      message('c1', '📄 Devis', { metadata: { cote: 'artisan', document: { type: 'devis', reference: 'DEV-9', montant_ttc: 1234.5, description: 'Façade', date: '2026-10-01' } }, created_at: hier }),
    ]
    await ouvrir()
    await converser('Régie Un')
    expect(textes('.msg')).toEqual(['Reçusur deux lignesRégie Un · Hier, 09:00', 'EnvoyéHier, 09:00', 'Pas encore luHier, 09:00', expect.stringMatching(/^DevisDEV-91 234,50 € TTCFaçade01\/10\/2026Hier, 09:00$/)])
    expect([...document.querySelectorAll('.msg')].map((m) => m.classList.contains('eu'))).toEqual([false, true, true, true])
    expect(screen.getAllByRole('img', { name: 'Lu' })).toHaveLength(1)
    expect(textes('.msgs .cap')).toEqual(['Ordre de service accepté'])
  })

  it('photo : s’ouvre en grand ; sans adresse, ou vocal, elle renvoie aux messages du rendez-vous', async () => {
    serveur.messages = [
      message('c2', 'Façade', { type: 'photo', metadata: { url: 'https://images.exemple/facade.jpg' } }),
      message('c2', 'Photo', { type: 'photo', metadata: { booking_id: 'r-1' } }),
      message('c2', '🎤 Message vocal', { type: 'voice', metadata: { booking_id: 'inconnu' } }),
    ]
    const { props } = await ouvrir('fr', { reservations: [reservation('r-1')] })
    await converser('Particulier Deux')
    await cliquer(await screen.findByRole('button', { name: /^Agrandir\s· Façade$/ }))
    expect(screen.getByRole('dialog', { name: 'Façade' })).toBeInTheDocument()
    await cliquer(bouton('Fermer'))
    const [photo, vocal] = screen.getAllByRole('button', { name: 'Ouvrir les messages du rendez-vous' })
    await cliquer(photo)
    expect(props.ouvrirMessagesDuRendezVous).toHaveBeenCalledWith(reservation('r-1'))
    // Rendez-vous que la page n'a pas chargé : l'agenda.
    await cliquer(vocal)
    expect(props.aller).toHaveBeenCalledWith('calendar')
  })

  it('photo reçue sans adresse : « Photo reçue » ; la sienne, « Photo »', async () => {
    serveur.messages = [message('c2', '', { type: 'photo', metadata: {} }), message('c2', '', { type: 'photo', metadata: { cote: 'artisan' } })]
    await ouvrir()
    await converser('Particulier Deux')
    await waitFor(() => expect(textes('.msgs .msg').map((bulle) => bulle?.split(/Particulier|Aujourd|Hier/)[0]?.trim())).toEqual(['Photo reçue', 'Photo']))
  })

  it('devis signé par le client : dit dans la langue de l’écran, avec le rendez-vous où l’agenda se bloque', async () => {
    serveur.messages = [message('c2', '✅ Devis signé N°ORC-7', { metadata: { booking_id: 'r-1' } }), message('c2', 'Autre message', { metadata: { booking_id: 'r-1' } })]
    const { props } = await ouvrir('pt', { reservations: [reservation('r-1')] })
    await converser('Particulier Deux')
    expect(await screen.findByText('Orçamento assinado: ORC-7')).toBeInTheDocument()
    expect(textes('.msgs .msg .link')).toHaveLength(1)
    await cliquer(bouton('Abrir as mensagens da marcação'))
    expect(props.ouvrirMessagesDuRendezVous).toHaveBeenCalledWith(reservation('r-1'))
  })

  it('un ordre accepté garde l’heure et la durée promises, que le serveur écrit en français', async () => {
    serveur.messages = [
      ordreRecu('o1', 'accepte', { arrival_time: '9:00', duration_minutes: 240 }), ordreRecu('o2', 'accepte'),
      ...['o1', 'o2'].map((id) => message('c1', '✅ Mission acceptée', { type: 'system', metadata: { statut: 'accepte', ordre_message_id: id } })),
      message('c1', '✅ Mission terminée', { type: 'system', metadata: { statut: 'termine', ordre_message_id: 'o1' } }),
    ]
    await ouvrir()
    await converser('Régie Un')
    await waitFor(() => expect(textes('.msgs > .cap')).toEqual(['Ordre de service accepté · 09:00 → 13:00', 'Ordre de service accepté', 'Ordre de service terminé']))
  })

  it('deux cents messages, la limite du serveur : les plus anciens manquent, et c’est dit', async () => {
    serveur.messages = Array.from({ length: 200 }, (_, i) => message('c1', `Message ${i}`))
    await ouvrir()
    await converser('Régie Un')
    await screen.findByText('Message 199')
    expect(textes('.msgs > .cap')).toEqual(['Seuls les 200 derniers messages sont affichés.'])
  })

  it('fil non chargé : le dire et réessayer ; jamais les messages de la conversation précédente', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await ouvrir()
    await converser('Régie Un')
    await screen.findByText('Premier message')
    serveur.refus.messages = 500
    await converser('Particulier Deux')
    expect(textes('.msgs')).toEqual(['Messages non chargés. Réessayer'])
    delete serveur.refus.messages
    await cliquer(bouton('Réessayer'))
    expect(await screen.findByText('Bonjour de Deux')).toBeInTheDocument()
  })

  it('réponse tardive d’une conversation quittée : elle ne remplace pas celle qu’on lit', async () => {
    const lacher = retenir('messages')
    await ouvrir()
    await converser('Régie Un')
    delete serveur.attente.messages
    await converser('Particulier Deux')
    await screen.findByText('Bonjour de Deux')
    await lacher()
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
    expect(textes('.msgs .msg')).toEqual([expect.stringContaining('Bonjour de Deux')])
  })

  it('un message arrive : il s’affiche sans rouvrir la conversation', async () => {
    await ouvrir()
    await converser('Régie Un')
    const recu = message('c1', 'Tout juste arrivé')
    serveur.messages.push(recu)
    await recevoirDuTempsReel('INSERT', recu)
    expect(screen.getByText('Tout juste arrivé')).toBeInTheDocument()
  })

  it('un message arrive pendant qu’on écrit en relisant plus haut : ni le texte ni la lecture ne bougent', async () => {
    await ouvrir()
    await converser('Régie Un')
    await screen.findByText('Premier message')
    fireEvent.change(champ(), { target: { value: 'Je réponds' } })
    champ().focus()
    const fil = screen.getByRole('log')
    Object.defineProperties(fil, { scrollHeight: { value: 1000 }, clientHeight: { value: 300 } })
    const recevoir = async (texte: string) => {
      const recu = message('c1', texte)
      serveur.messages.push(recu)
      await recevoirDuTempsReel('INSERT', recu)
    }
    fireEvent.scroll(fil, { target: { scrollTop: 100 } })
    await recevoir('Pendant la saisie')
    expect([fil.scrollTop, champ().value, document.activeElement === champ()]).toEqual([100, 'Je réponds', true])
    // Revenu en bas, la suite se voit.
    fireEvent.scroll(fil, { target: { scrollTop: 690 } })
    await recevoir('Encore un')
    expect(fil.scrollTop).toBe(1000)
  })
})

describe('ordres de service', () => {
  const DIVERS = () => [
    ordreRecu('o1', 'en_attente', { titre: 'Réparer la gouttière', urgence: 'urgente' }), ordreRecu('o2', 'en_attente'), ordreRecu('o3', 'accepte', { arrival_time: '14:00' }),
    ordreRecu('o4', 'en_cours'), ordreRecu('o5', 'termine'), ordreRecu('o6', 'refuse'),
  ]

  it('compteurs, résumé et gestes de chaque étape', async () => {
    serveur.ordres = DIVERS()
    await ouvrir()
    expect(textes('.os-kt')).toEqual(['2À traiter', '1Planifiés', '1En cours', '1Terminés'])
    expect([textes('.os-ht p'), textes('.mg-os0 small')]).toEqual([['2 ordres attendent votre réponse'], ['2 à traiter · 2 en suivi']])
    const converse = 'Ouvrir la conversation'
    expect(boutonsDe('o1')).toEqual(['Réparer la gouttière', 'Accepter', 'Refuser', converse])
    expect(['o3', 'o4', 'o5', 'o6'].map((id) => boutonsDe(id).slice(1))).toEqual([['Démarrer', converse], ['Terminer', converse], ['Facturer', converse], [converse]])
    expect(textes('[data-ordre=o3] .os-dt')).toEqual(['Mar 13/10 · 14:00'])
  })

  it('un compteur filtre, un second clic ou « Tout afficher » montre tout', async () => {
    serveur.ordres = DIVERS()
    await ouvrir()
    const affiches = () => [...document.querySelectorAll<HTMLElement>('[data-ordre]')].map((e) => e.dataset.ordre)
    await cliquer(bouton(/En cours/))
    expect(affiches()).toEqual(['o4'])
    expect(bouton(/1\s*En cours/)).toHaveAttribute('aria-pressed', 'true')
    await cliquer(bouton('Tout afficher'))
    expect(affiches()).toEqual(['o1', 'o2', 'o4', 'o3', 'o5', 'o6'])
  })

  it('tout est traité : dit seulement si un ordre est connu', async () => {
    serveur.ordres = [ordreRecu('o5', 'termine')]
    await ouvrir()
    expect(textes('.os-ht p')).toEqual(['tout est traité'])
  })

  it('lecture refusée : un tiret aux compteurs, jamais zéro, et un bouton pour réessayer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    serveur.refus.ordres = 500
    await ouvrir()
    expect(new Set(textes('.os-kt b'))).toEqual(new Set(['—']))
    expect(textes('.os-vz b')).toEqual(['Ordres de service non chargés'])
    delete serveur.refus.ordres
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(textes('.os-kt b')).toEqual(['1', '0', '0', '0']))
  })

  it('une liste vide rendue par une panne n’efface pas les ordres connus', async () => {
    await ouvrir()
    serveur.ordres = []
    await faireRelire(60_000)
    expect(textes('.os-kt b')).toEqual(['1', '0', '0', '0'])
  })

  it('cent ordres rendus : les compteurs ne se disent plus complets, ni « tout est traité »', async () => {
    serveur.ordres = Array.from({ length: 100 }, (_, i) => ordreRecu(`n${i}`, 'termine'))
    await ouvrir()
    expect([textes('.os-ht p'), textes('.mg-os0 small'), textes('.os-vz b')]).toEqual([['Liste incomplète'], ['Liste incomplète'], ['Aucun ordre à traiter dans cette liste']])
    cleanup()
    serveur.ordres = [ordreRecu('o1', 'en_attente'), ...serveur.ordres.slice(1)]
    await ouvrir()
    expect(textes('.os-ht p')).toEqual(['1 ordre attend votre réponse · Liste incomplète'])
    expect(document.querySelector('.mg-os0 small')).toHaveAttribute('title', 'Liste incomplète')
  })

  it('un nom ou une adresse sans espace se coupe à la ligne, partout où il s’affiche en entier', async () => {
    const [long, rue] = ['n'.repeat(60), 'r'.repeat(60)]
    Object.assign(serveur, { conversations: [conversation('c1', long)], ordres: [ordreRecu('o1', 'en_attente', { adresse: rue }, 'c1', long)] })
    await ouvrir()
    const coupes = (...selecteurs: string[]) => selecteurs.map((s) => document.querySelector<HTMLElement>(s)!.style.overflowWrap)
    const carte = coupes('.os-c .os-ct p', '.os-c .os-i.p')
    await cliquer(bouton('Accepter'))
    const fenetreOuverte = coupes('.dlg .jn-cx small')
    await cliquer(bouton('Annuler'))
    await ouvrirLaFiche('o1')
    const fiche = coupes('.os-cl .c2')
    await converser(long)
    expect([carte, fenetreOuverte, fiche, coupes('.chat-h .c2')].flat()).toEqual(Array(5).fill('anywhere'))
  })

  it('un ordre annoncé en temps réel relit la liste ; un simple message, non', async () => {
    await ouvrir()
    serveur.appels = []
    await recevoirDuTempsReel('INSERT', message('c1', 'Bonjour'))
    expect(appels('ordres')).toHaveLength(0)
    const neuf = ordreRecu('o9', 'en_attente')
    serveur.ordres = [...serveur.ordres, neuf]
    await recevoirDuTempsReel('INSERT', neuf)
    expect(textes('.os-kt b')).toEqual(['2', '0', '0', '0'])
  })

  it('devis et facture reprennent l’ordre ; sans le droit, pas de bouton', async () => {
    serveur.ordres = [ordreRecu('o5', 'termine', { titre: 'Toiture', description: 'Tuiles', adresse: '2 rue du Test', date_souhaitee: '2026-10-01' })]
    const { props } = await ouvrir()
    await cliquer(blocDeLOrdre('o5').getByRole('button', { name: 'Facturer' }))
    const mission = { titre: 'Toiture', description: 'Tuiles', adresse: '2 rue du Test', date_souhaitee: '2026-10-01', contactName: 'Régie Un' }
    expect(props.facturer).toHaveBeenCalledWith(mission)
    await ouvrirLaFiche('o5')
    await cliquer(bouton('Devis'))
    expect(props.proposerDevis).toHaveBeenCalledWith(mission)
    cleanup()
    await ouvrir('fr', { droits: ferme({ modules: ['devis', 'factures'] }) as Droits })
    await ouvrirLaFiche('o5')
    expect(screen.queryByRole('button', { name: 'Devis' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Facturer' })).toBeNull()
  })
})

describe('fiche d’un ordre', () => {
  it('frise, détails et téléphone du donneur d’ordre ; l’heure libre choisie passe au bouton', async () => {
    serveur.clients = [{ id: 'contact-c1', name: 'Régie Un', phone: '01 00 00 00 01' }]
    await ouvrir()
    await ouvrirLaFiche('o1')
    await waitFor(() => expect(textes('.os-vl')).toHaveLength(4))
    expect(textes('.os-ps li')).toEqual(['À traiterreçu hier', 'Planifié', 'En cours', 'Terminé'])
    expect(textes('.os-dl > div')).toEqual(['Adresse1 rue des Essais', 'Date souhaitéeMar 13/10', 'PrioritéNormale', 'Téléphone01 00 00 00 01'])
    expect(screen.getByRole('link', { name: '01 00 00 00 01' })).toHaveAttribute('href', 'tel:0100000001')
    await cliquer(screen.getByRole('button', { name: /14:00/ }))
    expect(bouton(/^Accepter pour/)).toHaveTextContent('Accepter pour Mar 13/10, 14:00')
  })

  it('sans numéro ni téléphone, rien n’est inventé ; un ordre refusé n’a pas de frise', async () => {
    serveur.ordres = [ordreRecu('o6', 'refuse')]
    await ouvrir()
    await ouvrirLaFiche('o6')
    expect(document.querySelector('.os-fh .ref')).toBeNull()
    expect(document.querySelector('.os-ps')).toBeNull()
    expect(textes('.os-nao')).toEqual(['Ordre refusé'])
    expect(textes('.os-dl dt')).toEqual(['Adresse', 'Intervention', 'Priorité', 'Reçu'])
  })

  it('passe d’un ordre à l’autre, puis revient à la liste', async () => {
    serveur.ordres = [ordreRecu('o1', 'en_attente'), ordreRecu('o5', 'termine')]
    await ouvrir()
    await ouvrirLaFiche('o1')
    expect([textes('.os-nv > span'), bouton('Précédent').hasAttribute('disabled')]).toEqual([['1 sur 2'], true])
    await cliquer(bouton('Suivant'))
    expect(textes('.os-f h2')).toEqual(['Ordre o5'])
    await cliquer(bouton('Tous les ordres'))
    expect(document.querySelector('.os-f')).toBeNull()
  })
})

describe('téléphone : une vue à la fois', () => {
  afterEach(() => { globalThis.innerWidth = 1024 })

  it('liste, ordres, fiche, conversation ; le bouton Retour du navigateur referme la dernière', async () => {
    globalThis.innerWidth = 390
    const { props } = await ouvrir()
    expect(vue()).not.toMatch(/tem-/)
    await cliquer(document.querySelector('.mg-os0')!)
    expect(vue()).toContain('tem-os')
    expect(bouton('Retour aux conversations')).toHaveFocus()
    await ouvrirLaFiche('o1')
    expect(bouton('Tous les ordres')).toHaveFocus()
    await cliquer(bouton('Répondre'))
    expect(bouton('Retour aux conversations')).toHaveFocus()
    expect(vue()).toContain('tem-conv')
    expect(props.degagerLeBas).toHaveBeenLastCalledWith(104)
    act(() => { history.back() })
    await waitFor(() => expect(textes('.os-f h2')).toEqual(['Réparer la gouttière']))
    expect(props.degagerLeBas).toHaveBeenLastCalledWith(0)
    await cliquer(bouton('Tous les ordres'))
    await cliquer(bouton('Retour aux conversations'))
    expect(vue()).not.toMatch(/tem-/)
  })
})

describe('droits', () => {
  it('lecture seule : tout se lit, rien ne s’écrit', async () => {
    await ouvrir('fr', { droits: LECTURE_SEULE })
    expect(screen.queryByRole('button', { name: 'Nouvelle conversation' })).toBeNull()
    expect(boutonsDe('o1')).toEqual(['Réparer la gouttière', 'Ouvrir la conversation'])
    await ouvrirLaFiche('o1')
    await waitFor(() => expect(appels('agenda').length).toBeGreaterThan(0))
    expect(textes('.os-fa button')).toEqual(['Ouvrir la conversation'])
    await converser('Régie Un')
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Envoyer un document' })).toBeNull()
    expect(within(document.querySelector<HTMLElement>('.msgs')!).queryByRole('button', { name: 'Accepter' })).toBeNull()
  })

  it('clients fermés à ce compte : rien n’est demandé, et la fenêtre le dit', async () => {
    await ouvrir('fr', { droits: ferme({ ecrans: ['clients'] }) as Droits })
    await cliquer(bouton('Nouvelle conversation'))
    expect(textes('.nc-l')).toEqual(["Pas d'accès aux clients de la société."])
    expect(appels('clients')).toHaveLength(0)
  })

  it('compte invité : il ne lit pas l’agenda de la société, et n’ouvre pas les messages d’un rendez-vous', async () => {
    serveur.messages.push(message('c2', 'Photo', { type: 'photo', metadata: { booking_id: 'r-1' } }))
    await ouvrir('fr', { artisan: { id: 'fiche-invite', user_id: compte(), company_name: 'Entreprise Essai', fiche_societe_id: 'fiche-societe' } as never })
    await ouvrirLaFiche('o1')
    expect(appels('agenda')).toHaveLength(0)
    expect(textes('.os-fa button')).toEqual(['Accepter', 'Refuser', 'Répondre'])
    await converser('Particulier Deux')
    await screen.findByText('Bonjour de Deux')
    expect(screen.queryByRole('button', { name: 'Ouvrir les messages du rendez-vous' })).toBeNull()
  })
})

describe('langues', () => {
  const FRANCAIS = /\b(ordre|message|envoyer|réessayer|hier|aujourd|devis|terminé|en cours|refuser|accepter|répondre|jour|heure|durée|adresse)\b/i

  it('en portugais, aucun mot de l’écran ne reste en français', async () => {
    serveur.conversations = [conversation('c1', 'Gestora Um', { last_message_preview: 'Ordre de mission' }), conversation('c2', 'Cliente Dois', { contact_type: 'particulier', last_message_preview: 'Photo' })]
    const parado = ordreRecu('o1', 'en_attente', { titre: 'Reparar a caleira', description: 'Pinga na fachada', adresse: 'Rua do Ensaio 1', date_souhaitee: '2026-10-10', urgence: 'haute' }, 'c1', 'Gestora Um')
    serveur.ordres = [parado, ordreRecu('o4', 'en_cours', { titre: 'Pintura', description: '', adresse: '' }, 'c1', 'Gestora Um')]
    serveur.messages = [parado, message('c1', '✅ Mission acceptée', { type: 'system', metadata: { statut: 'accepte' } }), message('c1', '🎤 Message vocal', { type: 'voice' })]
    await ouvrir('pt')
    const dits = [...paroles(document.body)]
    await ouvrirLaFiche('o1')
    dits.push(...paroles(document.body))
    await cliquer(bouton('Responder'))
    await screen.findByText('Ordem de serviço aceite')
    dits.push(...paroles(document.body), champ().placeholder)
    expect(dits.filter((texte) => FRANCAIS.test(texte))).toEqual([])
    expect(dits).toEqual(expect.arrayContaining(['Mensagens', 'Ordens de serviço', 'Nova conversa', 'Aceitar', 'Recusar', 'Escreva uma mensagem']))
    expect(dits.join(' ')).toContain('fim de semana')
  })
})

describe('ouverture', () => {
  it('rien d’affirmé tant que les ordres ne sont pas lus', async () => {
    const lacher = retenir('ordres')
    const pret = ouvrir()
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 50) }) })
    expect(document.querySelector('.mg2')).toBeNull()
    expect(document.body.textContent).not.toContain('Aucun ordre')
    await lacher()
    await pret
    expect(textes('.os-kt b')).toEqual(['1', '0', '0', '0'])
  })
})
