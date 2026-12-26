/**
 * Serveur de la messagerie de la société simulé pour les essais d'écran : conversations, messages, ordres de service et
 * clients tenus en mémoire, chaque appel noté, un refus programmable par genre d'appel, et le temps réel déclenché à la
 * main. Identifiants et libellés inventés.
 */
import { act } from '@testing-library/react'
import { vi } from 'vitest'

export type Ligne = Record<string, unknown>
/** Ce que l'écran demande : les deux listes de conversations, un fil, un envoi, une action sur un ordre, les ordres, les clients. */
export type Genre = 'listes' | 'messages' | 'envoi' | 'action' | 'ordres' | 'clients'
interface Appel { genre: Genre; url: string; corps?: Ligne }

export const COMPTE = '10000000-0000-4000-8000-000000000001'
export const SOCIETE = { id: 'fiche-1', user_id: COMPTE, company_name: 'Entreprise Essai' }

export const serveur = {
  conversations: [] as Ligne[],
  messages: [] as Ligne[],
  ordres: [] as Ligne[],
  clients: [] as Ligne[],
  appels: [] as Appel[],
  /** Statut rendu, ou `reseau` : la requête échoue sans réponse. */
  refus: {} as Partial<Record<Genre, number | 'reseau'>>,
  /** Réponses retenues : l'essai les laisse partir quand il veut. */
  attente: {} as Partial<Record<Genre, Promise<unknown>>>,
  /** Ce que rend un envoi réussi. */
  envoye: {} as Ligne,
}

export const appels = (genre: Genre) => serveur.appels.filter((appel) => appel.genre === genre)

let rangDuMessage = 0

export const conversation = (id: string, nom: string, plus: Ligne = {}): Ligne => ({
  id, artisan_id: COMPTE, contact_id: `contact-${id}`, contact_type: 'pro', contact_name: nom, contact_avatar: '',
  last_message_at: '2026-10-11T09:00:00Z', last_message_preview: `Aperçu de ${nom}`, unread_count: 0, created_at: '2026-10-11T08:00:00Z', ...plus,
})

/** Message reçu ; `metadata: { cote: 'artisan' }` pour un message de la société. */
export const message = (conv: string, content: string, plus: Ligne = {}): Ligne => ({
  id: `m${++rangDuMessage}`, conversation_id: conv, sender_id: `contact-${conv}`, type: 'text', content,
  metadata: { cote: 'donneur_ordre' }, read: false, created_at: '2026-10-11T09:00:00Z', ...plus,
})

export const ordre = (conv: string, statut: string, plus: Ligne = {}, message_: Ligne = {}): Ligne => message(conv, '', {
  type: 'ordre_mission', metadata: {},
  ordre_mission: { titre: `Ordre ${statut}`, adresse: '1 rue des Essais', date_souhaitee: '2026-10-13', description: 'À faire', urgence: 'normale', statut, ...plus },
  ...message_,
})

function genreDe(url: string, methode: string): Genre {
  if (methode === 'POST') return 'envoi'
  if (methode === 'PATCH') return 'action'
  if (url.includes('/api/artisan-clients')) return 'clients'
  if (url.includes('type=ordre_mission')) return 'ordres'
  return url.includes('conversation_id=') ? 'messages' : 'listes'
}

function contenu(genre: Genre, url: string): unknown {
  const parametres = new URL(url, 'http://essai').searchParams
  const reponses: Record<Genre, () => unknown> = {
    listes: () => ({ conversations: serveur.conversations.filter((c) => c.contact_type === parametres.get('contact_type')) }),
    messages: () => ({ messages: serveur.messages.filter((m) => m.conversation_id === parametres.get('conversation_id')) }),
    envoi: () => ({ message: {}, conversation_id: 'c1', ...serveur.envoye }),
    action: () => ({ success: true }),
    ordres: () => ({ ordres: serveur.ordres }),
    clients: () => ({ clients: serveur.clients }),
  }
  return reponses[genre]()
}

const servir = async (url: string | URL | Request, init?: RequestInit) => {
  const adresse = String(url)
  const genre = genreDe(adresse, init?.method ?? 'GET')
  serveur.appels.push({ genre, url: adresse, corps: init?.body ? JSON.parse(String(init.body)) : undefined })
  await serveur.attente[genre]
  const refus = serveur.refus[genre]
  if (refus === 'reseau') throw new TypeError('Failed to fetch')
  const statut = refus ?? 200
  // Copie, comme une vraie réponse : l'écran ne partage aucun objet avec le serveur.
  return { ok: statut < 400, status: statut, json: async () => structuredClone(refus ? { error: 'refus' } : contenu(genre, adresse)) } as Response
}

/** Temps réel : les abonnements posés par l'écran, à déclencher à la main. */
const abonnements: { event: string; recevoir: (envoi: { new: Ligne }) => void }[] = []
export const retirerCanal = vi.fn()

export const recevoirDuTempsReel = (event: 'INSERT' | 'UPDATE', ligne: Ligne) => act(async () => {
  // Le dernier abonnement seul : l'écran se réabonne quand la conversation ouverte change.
  abonnements.filter((a) => a.event === event).slice(-1).forEach(({ recevoir }) => recevoir({ new: ligne }))
})

/** Module `@/lib/supabase` : une session ouverte et un canal. */
export const moduleSupabase = () => {
  const canal = {
    on: (_genre: string, { event }: { event: string }, recevoir: (envoi: { new: Ligne }) => void) => {
      abonnements.push({ event, recevoir })
      return canal
    },
  }
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }) },
      channel: () => canal, removeChannel: retirerCanal, from: vi.fn(),
    },
  }
}

/** Relectures régulières de l'écran (toutes les secondes ou plus), déclenchées à la main ; les autres minuteries restent vraies. */
let relectures: { id: number; fn: () => void; ms: number }[] = []
export const relecturesEnCours = () => relectures.map(({ ms }) => ms).sort((a, b) => a - b)
export const faireRelire = (ms: number) => act(async () => { relectures.filter((r) => r.ms === ms).forEach(({ fn }) => fn()) })

function retenirLesRelectures() {
  relectures = []
  let rang = 1_000_000
  const [poser, retirer] = [globalThis.setInterval, globalThis.clearInterval]
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms = 0) => {
    if (ms < 1000) return poser(fn, ms)
    relectures.push({ id: ++rang, fn, ms })
    return rang
  }) as typeof setInterval)
  vi.spyOn(globalThis, 'clearInterval').mockImplementation((id) => {
    relectures = relectures.filter((r) => r.id !== (id as unknown as number))
    retirer(id)
  })
}

/** À appeler avant chaque essai : serveur vide, aucun refus, stockage du navigateur vide. */
export function preparerMessagerie() {
  localStorage.clear()
  Object.assign(serveur, { conversations: [], messages: [], ordres: [], clients: [], appels: [], refus: {}, attente: {}, envoye: {} })
  abonnements.length = 0
  retirerCanal.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
  retenirLesRelectures()
  globalThis.fetch = vi.fn(servir) as typeof fetch
}
