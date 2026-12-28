/**
 * Écran Messages actuel, société et artisan : envois, ordres, temps réel, copie locale, onglets. Écrits sur l'ancien
 * code avant d'en sortir la logique (hooks/dashboard/useMessagerie.ts) : ils disent ce que l'écran fait, défauts compris.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appels, COMPTE, conversation, faireRelire, message, ordre, preparerMessagerie, recevoirDuTempsReel, relecturesEnCours, retirerCanal, serveur, SOCIETE,
} from '../helpers/messagerie-simulee'

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle.replace('proDash.messagerie.', ''), locale: 'fr' }), useLocale: () => 'fr' }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/messagerie-simulee')).moduleSupabase())
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: vi.fn() }))

import MessagerieArtisan from '@/components/dashboard/MessagerieArtisan'

const CACHE_LISTE = `fixit_messagerie_convs_${SOCIETE.id}`
const cacheDuFil = (id: string) => `fixit_messagerie_msgs_${SOCIETE.id}_${id}`
const MIEN = { sender_id: COMPTE, metadata: { cote: 'artisan' } }

const champ = () => screen.getByPlaceholderText<HTMLInputElement>('ecrireMessage')
const bouton = (nom: RegExp) => screen.getByRole('button', { name: nom })
const envoyer = (texte: string) => {
  fireEvent.change(champ(), { target: { value: texte } })
  fireEvent.keyDown(champ(), { key: 'Enter' })
}

async function ouvrir(nom: string, premier: string, props: Partial<Parameters<typeof MessagerieArtisan>[0]> = {}) {
  render(<MessagerieArtisan artisan={SOCIETE} orgRole="pro_societe" {...props} />)
  fireEvent.click(await screen.findByText(nom))
  await screen.findByText(premier)
  await waitFor(() => expect(appels('listes')).toHaveLength(4))
  serveur.appels = []
}

beforeEach(() => {
  preparerMessagerie()
  toast.error.mockClear()
  serveur.conversations = [conversation('c1', 'Régie Un'), conversation('c2', 'Particulier Deux', { contact_type: 'particulier', last_message_at: '2026-10-12T09:00:00Z', unread_count: 3 })]
  serveur.messages = [message('c1', 'Premier message'), message('c2', 'Bonjour de Deux')]
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('envoi d’un texte', () => {
  it('la bulle paraît tout de suite, le champ se vide, un seul envoi part avec le nom de la société', async () => {
    await ouvrir('Régie Un', 'Premier message')
    let partir = () => {}
    serveur.attente.envoi = new Promise<void>((suite) => { partir = suite })
    envoyer('  Je passe demain  ')
    expect(screen.getByText('Je passe demain')).toBeInTheDocument()
    expect(champ()).toHaveValue('')
    envoyer('Autre')
    await waitFor(() => expect(appels('envoi')).toHaveLength(1))
    await act(async () => partir())
    await waitFor(() => expect(appels('messages')).toHaveLength(1))
    expect(appels('envoi').map((a) => a.corps)).toEqual([{
      artisan_user_id: COMPTE, contact_id: 'contact-c1', sender_id: COMPTE, contact_type: 'pro', contact_name: 'Entreprise Essai',
      content: 'Je passe demain', type: 'text', metadata: { cote: 'artisan' },
    }])
    // La relecture remplace la bulle provisoire, et la liste reprend l'aperçu.
    await waitFor(() => expect(screen.queryByText('Je passe demain')).not.toBeInTheDocument())
    await waitFor(() => expect(appels('listes')).toHaveLength(2))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('sans réseau : dit une fois, la bulle provisoire reste, rien n’est relu', async () => {
    await ouvrir('Régie Un', 'Premier message')
    serveur.refus.envoi = 'reseau'
    envoyer('Je passe demain')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('erreurEnvoiMessage'))
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Je passe demain')).toBeInTheDocument()
    expect(appels('messages')).toHaveLength(0)
  })
})

describe('ordre de service', () => {
  it('accepter : heure et durée choisies partent avec l’action, puis le fil est relu et la fenêtre se ferme', async () => {
    serveur.messages = [ordre('c1', 'en_attente', {}, { id: 'o1' })]
    await ouvrir('Régie Un', 'Ordre en_attente')
    fireEvent.click(bouton(/accepter/))
    expect(appels('action')).toHaveLength(0)
    expect(screen.getByDisplayValue('09:00')).toBeInTheDocument()
    fireEvent.click(bouton(/^10:30$/))
    fireEvent.click(bouton(/^1 h 30$/))
    expect(screen.getByText(/creneauBloque/)).toHaveTextContent('10:30 → 12:00')
    fireEvent.click(bouton(/confirmerBloquerAgenda/))
    await waitFor(() => expect(screen.queryByText(/creneauBloque/)).not.toBeInTheDocument())
    expect(appels('action').map((a) => a.corps)).toEqual([{
      message_id: 'o1', action: 'accepte', artisan_user_id: COMPTE, artisan_name: 'Entreprise Essai', arrival_time: '10:30', duration_hours: '1.5',
    }])
    expect(appels('messages')).toHaveLength(1)
    await waitFor(() => expect(appels('listes')).toHaveLength(2))
  })

  it.each([
    ['en_attente', /refuser/, 'refuse'], ['accepte', /demarrerIntervention/, 'en_cours'], ['en_cours', /marquerTermine/, 'termine'],
  ])('ordre %s : le bouton envoie l’action suivante', async (statut, nom, action) => {
    serveur.messages = [ordre('c1', statut, {}, { id: 'o1' })]
    await ouvrir('Régie Un', `Ordre ${statut}`)
    fireEvent.click(bouton(nom))
    await waitFor(() => expect(appels('messages')).toHaveLength(1))
    expect(appels('action').map((a) => a.corps)).toEqual([{ message_id: 'o1', action, artisan_user_id: COMPTE, artisan_name: 'Entreprise Essai' }])
  })

  it.each([[409, 1], ['reseau', 0]] as const)('action refusée (%s) : dit une fois ; relu si le serveur a répondu', async (refus, relectures) => {
    serveur.messages = [ordre('c1', 'accepte')]
    await ouvrir('Régie Un', 'Ordre accepte')
    serveur.refus.action = refus
    fireEvent.click(bouton(/demarrerIntervention/))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('erreurActionOrdre'))
    await act(async () => {})
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(appels('messages')).toHaveLength(relectures)
  })

  it('proposer un devis : les données de l’ordre et le nom du contact', async () => {
    serveur.messages = [ordre('c1', 'termine')]
    const onProposerDevis = vi.fn()
    await ouvrir('Régie Un', 'Ordre termine', { onProposerDevis })
    fireEvent.click(bouton(/proposerDevis/))
    expect(onProposerDevis).toHaveBeenCalledExactlyOnceWith({
      titre: 'Ordre termine', description: 'À faire', adresse: '1 rue des Essais', date_souhaitee: '2026-10-13', contactName: 'Régie Un',
    })
  })
})

describe('temps réel', () => {
  it('message reçu dans la conversation ouverte : ajouté une fois ; la liste est relue à chaque fois', async () => {
    await ouvrir('Régie Un', 'Premier message')
    const nouveau = message('c1', 'Arrivé en direct')
    await recevoirDuTempsReel('INSERT', nouveau)
    await recevoirDuTempsReel('INSERT', nouveau)
    expect(screen.getAllByText('Arrivé en direct')).toHaveLength(1)
    await recevoirDuTempsReel('INSERT', message('c1', 'Le mien', MIEN))
    await recevoirDuTempsReel('INSERT', message('c2', 'Ailleurs'))
    expect(screen.queryByText('Le mien')).not.toBeInTheDocument()
    expect(screen.queryByText('Ailleurs')).not.toBeInTheDocument()
    await waitFor(() => expect(appels('listes')).toHaveLength(8))
    expect(appels('messages')).toHaveLength(0)
  })

  it('message modifié : le fil ouvert est relu, sans la liste', async () => {
    await ouvrir('Régie Un', 'Premier message')
    await recevoirDuTempsReel('UPDATE', {})
    await waitFor(() => expect(appels('messages')).toHaveLength(1))
    expect(appels('listes')).toHaveLength(0)
  })

  it('écran quitté : plus d’abonnement ni de relecture', async () => {
    await ouvrir('Régie Un', 'Premier message')
    expect(relecturesEnCours()).toEqual([5000, 8000])
    const avant = retirerCanal.mock.calls.length
    cleanup()
    expect(retirerCanal.mock.calls).toHaveLength(avant + 1)
    expect(relecturesEnCours()).toEqual([])
  })
})

describe('copie locale', () => {
  it('au retour sur l’écran, liste et fil de la dernière fois paraissent sans réponse du serveur', async () => {
    localStorage.setItem(CACHE_LISTE, JSON.stringify([conversation('c9', 'Gardée')]))
    localStorage.setItem(cacheDuFil('c9'), JSON.stringify([message('c9', 'Texte gardé')]))
    serveur.refus = { listes: 'reseau', messages: 'reseau' }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<MessagerieArtisan artisan={SOCIETE} orgRole="pro_societe" />)
    fireEvent.click(screen.getByText('Gardée'))
    expect(screen.getByText('Texte gardé')).toBeInTheDocument()
    await act(async () => {})
    expect(screen.getByText('Texte gardé')).toBeInTheDocument()
  })

  it('liste et fil lus sont gardés ; une autre conversation n’affiche jamais le fil d’avant', async () => {
    await ouvrir('Régie Un', 'Premier message')
    expect(localStorage.getItem(cacheDuFil('c1'))).toContain('Premier message')
    expect(JSON.parse(localStorage.getItem(CACHE_LISTE) ?? '[]').map((c: { id: string }) => c.id)).toEqual(['c2', 'c1'])
    serveur.refus.messages = 500
    fireEvent.click(screen.getByText('Particulier Deux'))
    expect(screen.queryByText('Premier message')).not.toBeInTheDocument()
    expect(await screen.findByText('conversationOuverte')).toBeInTheDocument()
  })

  it('onglet du navigateur caché : aucune relecture', async () => {
    await ouvrir('Régie Un', 'Premier message')
    const cache = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await faireRelire(5000)
    await faireRelire(8000)
    expect(serveur.appels).toHaveLength(0)
    cache.mockReturnValue(false)
    await faireRelire(5000)
    await waitFor(() => expect(appels('messages')).toHaveLength(1))
  })
})

describe('liste', () => {
  const noms = () => ['Particulier Deux', 'Régie Un'].filter((nom) => screen.queryByText(nom))

  it('onglets, non lus et recherche dans le nom ou l’aperçu', async () => {
    render(<MessagerieArtisan artisan={SOCIETE} orgRole="artisan" />)
    await screen.findByText('Régie Un')
    expect(await screen.findByRole('button', { name: 'tabParticulier3' })).toBeInTheDocument()
    fireEvent.click(bouton(/^tabPro$/))
    expect(noms()).toEqual(['Régie Un'])
    fireEvent.click(bouton(/^tabParticulier/))
    expect(noms()).toEqual(['Particulier Deux'])
    fireEvent.click(bouton(/^tabTous$/))
    const recherche = screen.getByPlaceholderText('rechercherConversation')
    fireEvent.change(recherche, { target: { value: 'aperçu de rég' } })
    expect(noms()).toEqual(['Régie Un'])
    fireEvent.change(recherche, { target: { value: 'introuvable' } })
    expect(screen.getByText('aucunResultat')).toBeInTheDocument()
  })

  it('réponses rapides : elles suivent l’onglet, et remplissent le champ sans envoyer', async () => {
    await ouvrir('Régie Un', 'Premier message')
    fireEvent.click(bouton(/Devis envoyé/))
    expect(champ()).toHaveValue('📄 Devis envoyé')
    expect(appels('envoi')).toHaveLength(0)
    fireEvent.click(bouton(/^tabParticulier/))
    expect(bouton(/Accès requis/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Devis envoyé/ })).not.toBeInTheDocument()
  })

  it('nouvelle conversation : mène aux clients', async () => {
    const navigateTo = vi.fn()
    render(<MessagerieArtisan artisan={SOCIETE} orgRole="pro_societe" navigateTo={navigateTo} />)
    fireEvent.click(await screen.findByTitle('newConvTooltip'))
    expect(navigateTo).toHaveBeenCalledExactlyOnceWith('clients')
  })
})
