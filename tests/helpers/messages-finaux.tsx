/**
 * Écran Messages du design final monté avec sa vraie logique, pour ses essais, devant le serveur simulé de la messagerie.
 * Rien n'est réel : nous sommes le lundi 12 octobre 2026 à 10 h, et tous les noms sont inventés.
 */
import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import MensagensFinal from '@/components/dashboard/final/mensagens/MensagensFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Booking } from '@/lib/types'
import { propre, toutOuvrir } from './ecran-final'
import { conversation, message, ordre, preparerMessagerie, serveur, SOCIETE, type Ligne } from './messagerie-simulee'

type Props = Parameters<typeof MensagensFinal>[0]
type Langue = 'fr' | 'pt'

export const MAINTENANT = new Date(2026, 9, 12, 10, 0, 0)

/** Chaque essai a sa société : les textes commencés d'un essai ne passent pas au suivant. */
let numero = 0
export const compte = () => `10000000-0000-4000-8000-${String(numero).padStart(12, '0')}`

export const reservation = (id: string, plus: Ligne = {}): Booking => ({
  id, artisan_id: 'f', status: 'confirmed', booking_date: '2026-10-13', booking_time: '09:00:00', duration_minutes: 60, notes: 'Client: Jean Essai', ...plus,
}) as unknown as Booking

/** Ordre de la liste, avec son donneur d'ordre comme la route le joint. */
export const ordreRecu = (id: string, statut: string, plus: Ligne = {}, conv = 'c1', nom = 'Régie Un'): Ligne =>
  ordre(conv, statut, { titre: `Ordre ${id}`, ...plus }, { id, conversations: { contact_id: `contact-${conv}`, contact_name: nom } })

/** Avant chaque essai : une régie et un particulier, un ordre qui attend, un serveur qui enregistre. */
export function preparer(): void {
  numero += 1
  preparerMessagerie()
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  const attend = ordreRecu('o1', 'en_attente', { titre: 'Réparer la gouttière' })
  Object.assign(serveur, {
    enregistre: true,
    conversations: [
      conversation('c1', 'Régie Un', { unread_count: 2, last_message_preview: 'Ordre de mission' }),
      conversation('c2', 'Particulier Deux', { contact_type: 'particulier', last_message_at: new Date(2026, 9, 12, 7).toISOString(), unread_count: 3, last_message_preview: 'Merci à vous' }),
    ],
    messages: [message('c1', 'Premier message'), attend, message('c2', 'Bonjour de Deux')],
    ordres: [attend],
  })
}

const PRESENT = { absent: false }

export async function ouvrir(langue: Langue = 'fr', plus: Partial<Props> = {}) {
  const props: Props = {
    artisan: { ...SOCIETE, user_id: compte(), id: `fiche-${numero}`, language: langue } as unknown as Props['artisan'],
    droits: toutOuvrir as Props['droits'], rubrique: 'Rubrique', aller: vi.fn(), ouvrirChantier: vi.fn(), onConversationRead: vi.fn(), documentsEnregistres: [],
    reservations: [], lectureReservations: 'faite', relireReservations: vi.fn(), isDateAbsent: () => PRESENT, ouvrirMessagesDuRendezVous: vi.fn(), degagerLeBas: vi.fn(),
    proposerDevis: vi.fn(), facturer: vi.fn(), ...plus,
  }
  const rendu = render(<StrictMode><LanguageProvider initialLocale={langue}><div className="v5-ct"><MensagensFinal {...props} /></div></LanguageProvider></StrictMode>)
  await waitFor(() => expect(rendu.container.querySelector('.mg2')).not.toBeNull(), { timeout: 15_000 })
  await act(async () => undefined)
  return { ...rendu, props }
}

export const cliquer = async (element: Element) => { await act(async () => { fireEvent.click(element) }) }
export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
export const fenetre = () => within(screen.getByRole('dialog'))
export const champ = () => screen.getByPlaceholderText<HTMLInputElement>(/Écrivez un message|Escreva uma mensagem/)
export const ecrire = (texte: string) => { fireEvent.change(champ(), { target: { value: texte } }) }
export const envoyer = async () => { await act(async () => { fireEvent.submit(champ().closest('form')!) }) }

const lignes = (selecteur: string) => [...document.querySelectorAll<HTMLElement>(selecteur)]
export const textes = (selecteur: string) => lignes(selecteur).map((e) => propre(e.textContent))
/** Ouvre une conversation depuis la liste de gauche. */
export const converser = async (nom: string) => { await cliquer(lignes('.conv').find((e) => e.textContent?.includes(nom))!) }
/** Carte ou ligne d'un ordre dans la liste, ou sa fiche. */
export const blocDeLOrdre = (id: string) => within(document.querySelector<HTMLElement>(`[data-ordre="${id}"]`)!)
/** Fiche d'un ordre, ouverte par son titre. */
export const ouvrirLaFiche = async (id: string) => { await cliquer(document.querySelector(`[data-ordre="${id}"] .os-ab`)!) }
/** Réponse retenue jusqu'à `lacher`. */
export function retenir(genre: 'envoi' | 'action' | 'agenda' | 'absences' | 'ordres' | 'messages' | 'listes') {
  let lacher = () => {}
  serveur.attente[genre] = new Promise<void>((suite) => { lacher = suite })
  return () => act(async () => { delete serveur.attente[genre]; lacher(); await Promise.resolve() })
}
