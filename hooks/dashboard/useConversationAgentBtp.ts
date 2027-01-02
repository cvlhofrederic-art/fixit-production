import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { demanderAgentBtp, EchecAgentBtp } from '@/components/dashboard/btp/agents-ia/demander-agent'
import type { AgentBtp, LangueAgentBtp } from '@/lib/btp/agents/agents'
import {
  ajouterQuestion, changerFil, changerMessage, conversationOuverte, historiquePourLAgent, lireFil, nouvelId, ouvrirNouvelle,
  retenirLeCompte, suivreLesFils, trouverMessage, type CarteChantier, type FilAgent, type MessageAgent, type PanneAgent,
} from '@/lib/btp/agents/conversations'
import { estRefuse, relireSaisie, saisieDuChantier, type ChampChantier } from '@/lib/btp/agents/saisie-chantier'
import { supabase } from '@/lib/supabase'
import { useCreationChantierFixy } from './useCreationChantierFixy'

/** Limite de la route, dite avant l'envoi : au-delà, la question reviendrait refusée. */
export const LETTRES_D_UNE_QUESTION = 4000

const CREE = { fr: 'Chantier créé par Fixy', pt: 'Obra criada pelo Fixy' }

export interface EntreeConversation {
  agent: AgentBtp
  langue: LangueAgentBtp
  /** Fiche de la société et compte titulaire, comme pour l'écran Chantiers. */
  artisanId: string
  userId: string
}

function panneDe(erreur: unknown): PanneAgent {
  const statut = erreur instanceof EchecAgentBtp ? erreur.statut : undefined
  if (statut === 429) return 'limite'
  return statut === 401 || statut === 403 ? 'accès' : 'panne'
}

/**
 * Conversations d'un compte avec un agent IA : questions, réponses, chantiers proposés par Fixy. L'état vit hors de l'écran
 * (lib/btp/agents/conversations.ts) : une réponse ou une création qui arrive après qu'on l'a quitté y trouve sa place.
 */
export function useConversationAgentBtp({ agent, langue, artisanId, userId }: EntreeConversation) {
  const lire = () => lireFil(artisanId, agent)
  const fil = useSyncExternalStore(suivreLesFils, lire, lire)
  const creerChantier = useCreationChantierFixy({ artisanId, userId })
  const changer = useCallback((geste: (fil: FilAgent) => FilAgent) => changerFil(artisanId, agent, geste), [artisanId, agent])

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => { if (session?.user) retenirLeCompte(session.user.id) })
  }, [])

  const demander = async (question: string, idReponse: number, messages: readonly MessageAgent[]) => {
    let reponse: Partial<MessageAgent>
    try {
      const { texte, action } = await demanderAgentBtp(agent, question, langue, historiquePourLAgent(messages, langue))
      reponse = { texte, carte: action ? { etat: 'à confirmer', saisie: saisieDuChantier(action.chantier) } : undefined }
    } catch (error_) {
      console.error('[agents-ia] question sans réponse :', error_)
      reponse = { panne: panneDe(error_) }
    }
    changer((actuel) => changerMessage(actuel, idReponse, (message) => ({ ...message, ...reponse, enAttente: false })))
  }

  /** Faux si rien n'est parti : question vide ou trop longue, ou réponse encore attendue dans cette conversation. */
  const poser = (texte: string): boolean => {
    const question = texte.trim()
    // Relu ici, et non dans le rendu : deux clics rapprochés voient le même écran.
    const { messages } = conversationOuverte(lireFil(artisanId, agent))
    if (!question || question.length > LETTRES_D_UNE_QUESTION || messages.some(({ enAttente }) => enAttente)) return false
    const idReponse = nouvelId()
    changer((actuel) => ajouterQuestion(actuel, question, idReponse))
    void demander(question, idReponse, messages)
    return true
  }

  const changerCarte = (idMessage: number, nouvelle: Partial<CarteChantier>) =>
    changer((actuel) => changerMessage(actuel, idMessage, (message) => (message.carte ? { ...message, carte: { ...message.carte, ...nouvelle } } : message)))

  const carteAConfirmer = (idMessage: number): CarteChantier | undefined => {
    const carte = trouverMessage(lireFil(artisanId, agent), idMessage)?.carte
    return carte?.etat === 'à confirmer' ? carte : undefined
  }

  /** `illisibles` : champs à moitié tapés, que le navigateur rend vides. */
  const confirmer = async (idMessage: number, illisibles: readonly string[]): Promise<void> => {
    const carte = carteAConfirmer(idMessage)
    if (!carte) return
    const chantier = relireSaisie(carte.saisie, illisibles)
    if (estRefuse(chantier)) return changerCarte(idMessage, { refus: chantier, echec: undefined })
    // La carte change d'état avant l'envoi : un second clic, même après un retour sur l'écran, n'en trouve plus à confirmer.
    changerCarte(idMessage, { etat: 'envoi', refus: undefined, echec: undefined })
    // Par défaut l'issue est inconnue (réponse du serveur sans le chantier) : la carte ne revient pas sans rien dire.
    let echec: CarteChantier['echec'] = { raison: '', refusee: false }
    const cree = await creerChantier(chantier, { surEchec: (raison, refusee) => { echec = { raison, refusee } } })
    if (!cree) return changerCarte(idMessage, { etat: 'à confirmer', echec })
    // Le nom tel qu'il est enregistré : la confirmation le cite.
    changerCarte(idMessage, { etat: 'créé', idCree: cree.id, saisie: saisieDuChantier(chantier) })
    toast.success(CREE[langue])
  }

  return {
    fil,
    ouverte: conversationOuverte(fil),
    poser,
    ecrire: (brouillon: string) => changer((actuel) => ({ ...actuel, brouillon })),
    nouvelle: () => changer(ouvrirNouvelle),
    ouvrir: (id: number) => changer((actuel) => ({ ...actuel, ouverte: id })),
    corriger: (idMessage: number, champ: ChampChantier, valeur: string) => {
      const carte = carteAConfirmer(idMessage)
      if (carte) changerCarte(idMessage, { saisie: { ...carte.saisie, [champ]: valeur }, refus: undefined })
    },
    confirmer,
    ignorer: (idMessage: number) => { if (carteAConfirmer(idMessage)) changerCarte(idMessage, { etat: 'ignoré' }) },
  }
}

export type ConversationAgentBtp = ReturnType<typeof useConversationAgentBtp>
