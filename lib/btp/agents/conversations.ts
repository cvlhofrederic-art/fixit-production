/**
 * Conversations avec les agents IA d'une société, gardées dans la mémoire de la page et nulle part ailleurs : elles
 * survivent au passage d'un écran à l'autre, pas à un rechargement. Jamais dans le stockage du navigateur, dont les clés
 * `fixit_*` partent au serveur.
 */
import type { MessageHistoriqueBtp } from '@/components/dashboard/btp/agents-ia/demander-agent'
import { confirmationChantierCree } from './actions-fixy'
import type { AgentBtp, LangueAgentBtp } from './agents'
import type { ChampRefuse, SaisieChantier } from './saisie-chantier'

/** Chantier proposé par Fixy sous une réponse. Rien n'est créé tant qu'il est « à confirmer ». */
export interface CarteChantier {
  etat: 'à confirmer' | 'envoi' | 'créé' | 'ignoré'
  saisie: SaisieChantier
  refus?: ChampRefuse
  /** Dernière création sans suite. `refusee` : le serveur l'a dit ; sinon le chantier est peut-être enregistré. */
  echec?: { raison: string; refusee: boolean }
  idCree?: string
}

/** Pourquoi l'agent n'a pas répondu : trop de questions à la minute, compte sans accès, ou panne. */
export type PanneAgent = 'limite' | 'accès' | 'panne'

export interface MessageAgent {
  id: number
  de: 'moi' | 'agent'
  texte: string
  enAttente?: boolean
  panne?: PanneAgent
  carte?: CarteChantier
}

export interface Conversation {
  id: number
  /** Première question ; vide tant qu'aucune n'est posée. */
  titre: string
  messages: readonly MessageAgent[]
  /** Moment de la dernière question. */
  quand: number
}

export interface FilAgent {
  /** La plus récente d'abord ; il y en a toujours une. */
  conversations: readonly Conversation[]
  ouverte: number
  /** Question tapée, pas encore envoyée : elle attend le retour sur l'écran. */
  brouillon: string
}

const fils = new Map<string, FilAgent>()
const abonnes = new Set<() => void>()
let compteRetenu: string | undefined
/** Jamais remis à zéro : une réponse tardive d'un autre compte ne trouve aucun message à remplir. */
let dernierId = 0

export const nouvelId = (): number => ++dernierId

const conversationVide = (): Conversation => ({ id: nouvelId(), titre: '', messages: [], quand: Date.now() })

const cle = (societe: string, agent: AgentBtp): string => `${societe} ${agent}`

export function lireFil(societe: string, agent: AgentBtp): FilAgent {
  const connu = fils.get(cle(societe, agent))
  if (connu) return connu
  const vide = conversationVide()
  const fil: FilAgent = { conversations: [vide], ouverte: vide.id, brouillon: '' }
  fils.set(cle(societe, agent), fil)
  return fil
}

export function changerFil(societe: string, agent: AgentBtp, changer: (fil: FilAgent) => FilAgent): void {
  fils.set(cle(societe, agent), changer(lireFil(societe, agent)))
  abonnes.forEach((prevenir) => prevenir())
}

export function suivreLesFils(prevenir: () => void): () => void {
  abonnes.add(prevenir)
  return () => { abonnes.delete(prevenir) }
}

/** Un autre compte s'est connecté dans la même page : il ne lit rien de ce qu'a demandé le précédent. */
export function retenirLeCompte(compte: string): void {
  const autre = compteRetenu !== undefined && compteRetenu !== compte
  compteRetenu = compte
  if (!autre) return
  fils.clear()
  abonnes.forEach((prevenir) => prevenir())
}

export const conversationOuverte = ({ conversations, ouverte }: FilAgent): Conversation =>
  conversations.find(({ id }) => id === ouverte) ?? conversations[0]

const LETTRES_DU_TITRE = 42

const titreDeLaQuestion = (question: string): string => {
  const lettres = [...question]
  return lettres.length > LETTRES_DU_TITRE ? `${lettres.slice(0, LETTRES_DU_TITRE - 2).join('')}…` : question
}

/** La question et la réponse attendue s'ajoutent à la conversation ouverte. */
export function ajouterQuestion(fil: FilAgent, question: string, idReponse: number): FilAgent {
  const messages: MessageAgent[] = [{ id: nouvelId(), de: 'moi', texte: question }, { id: idReponse, de: 'agent', texte: '', enAttente: true }]
  const conversations = fil.conversations.map((conversation) => (conversation.id === conversationOuverte(fil).id
    ? { ...conversation, titre: conversation.titre || titreDeLaQuestion(question), messages: [...conversation.messages, ...messages], quand: Date.now() }
    : conversation))
  return { ...fil, conversations }
}

/** Une conversation vide en tête de la liste, ou celle qui attend déjà sa première question. */
export function ouvrirNouvelle(fil: FilAgent): FilAgent {
  const dejaVide = fil.conversations.find(({ messages }) => messages.length === 0)
  if (dejaVide) return { ...fil, ouverte: dejaVide.id }
  const vide = conversationVide()
  return { ...fil, conversations: [vide, ...fil.conversations], ouverte: vide.id }
}

export const trouverMessage = (fil: FilAgent, idMessage: number): MessageAgent | undefined =>
  fil.conversations.flatMap(({ messages }) => messages).find(({ id }) => id === idMessage)

/** Change un message là où il est, même si une autre conversation est ouverte. */
export function changerMessage(fil: FilAgent, idMessage: number, changer: (message: MessageAgent) => MessageAgent): FilAgent {
  const conversations = fil.conversations.map((conversation) => (conversation.messages.some(({ id }) => id === idMessage)
    ? { ...conversation, messages: conversation.messages.map((message) => (message.id === idMessage ? changer(message) : message)) }
    : conversation))
  return { ...fil, conversations }
}

/** Ce que l'agent relit : questions et réponses, un chantier créé compris. Une panne ne vient pas de lui. */
export function historiquePourLAgent(messages: readonly MessageAgent[], langue: LangueAgentBtp): MessageHistoriqueBtp[] {
  return messages.flatMap(({ de, texte, enAttente, panne, carte }): MessageHistoriqueBtp[] => {
    if (enAttente || panne) return []
    const dit: MessageHistoriqueBtp = { role: de === 'moi' ? 'user' : 'assistant', content: texte }
    return carte?.etat === 'créé' ? [dit, { role: 'assistant', content: confirmationChantierCree(carte.saisie.titre, langue) }] : [dit]
  })
}
