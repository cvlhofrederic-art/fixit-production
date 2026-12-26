'use client'

/**
 * Page d'un agent IA du logiciel BTP (Fixy, Max Expert, Léa, Alfredo, Tempo), rubrique « Agents IA » du menu.
 * Reprise de la page agent du dashboard syndic v54 (demande du 28/11/2026) : même composant `AgentChatPage`, même
 * fonctionnement (historique envoyé à chaque question, action de Fixy exécutée seulement après « Confirmer »). Aux
 * couleurs et à la police du tableau de bord BTP pro (29/11/2026) : AgentsIaBtp.module.css donne aux variables --v54-*
 * de la page les valeurs du thème BTP V5 (jaune, gris, cartes blanches). Avatars propres au BTP depuis le 30/11/2026
 * (lib/btp/agents/avatars.ts) : ceux du syndic restent les siens.
 *
 * Les réponses viennent de POST /api/btp/agent (Groq, relais Workers AI, comme les autres IA du BTP), qui lit les données de la société selon les
 * droits du compte. L'action de Fixy (créer un chantier) passe par le même chemin que l'écran Chantiers.
 */
import { useCallback, useState } from 'react'
import { AgentChatPage } from '@/components/syndic-dashboard/v54/primitives/agent-chat-page'
import type { AgentChatMessage, AgentReponse } from '@/components/syndic-dashboard/v54/primitives/agent-chat-page/AgentChatPage'
import { ToastProvider } from '@/components/syndic-dashboard/v54/primitives/toast'
import { V54LocaleProvider } from '@/lib/syndic/v54/i18n/context'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { AgentBtp, LangueAgentBtp } from '@/lib/btp/agents/agents'
import type { Country } from '@/lib/config/companyTypes'
import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import { confirmationChantierCree, decrireActionFixyBtp } from '@/lib/btp/agents/actions-fixy'
import { demanderAgentBtp } from './demander-agent'
import { textesAgentBtp } from './agents-btp.messages'
import styles from './AgentsIaBtp.module.css'

export interface AgentsIaBtpProps {
  agent: AgentBtp
  isPt: boolean
  /** Fiche de la société et compte titulaire : clé du cache des chantiers, comme l'écran Chantiers. */
  artisanId: string
  userId: string
  /** Pays de la fiche de la société : sujets proposés par Max Expert. Le serveur le relit pour ses réponses. */
  pays?: Country
}

export default function AgentsIaBtp({ agent, isPt, artisanId, userId, pays }: Readonly<AgentsIaBtpProps>) {
  const langue: LangueAgentBtp = isPt ? 'pt' : 'fr'
  const textes = textesAgentBtp(agent, langue, pays)
  // Création d'un chantier proposée par Fixy : même hook que l'écran Chantiers (POST /api/btp, cache, relecture).
  // Ni reprise des anciennes données du navigateur ni message de chargement : cette page n'affiche pas la liste.
  const { add } = useBTPData({ table: 'chantiers', artisanId, userId, autoImport: false, annoncerEchecs: false })
  // « + Nouvelle conversation » repart d'un fil vide (la page est remontée) au lieu d'un simple message.
  const [fil, setFil] = useState(0)

  const onAsk = useCallback(async (message: string, historique: AgentChatMessage[]): Promise<string | AgentReponse> => {
    const { texte, action } = await demanderAgentBtp(agent, message, langue, historique)
    if (!action) return texte
    const description = decrireActionFixyBtp(action, langue)
    return {
      texte,
      action: {
        ...description,
        executer: async () => {
          const cree = await add({ ...action.chantier, statut: 'En attente' })
          // Refus du serveur ou coupure : le hook en affiche la raison, la page signale l'échec de l'action et la carte
          // reste proposée pour réessayer.
          if (!cree) throw new Error('création du chantier refusée')
          return confirmationChantierCree(action.chantier.titre, langue)
        },
      },
    }
  }, [agent, langue, add])

  return (
    <div className={styles.cadre} data-agent-btp={agent}>
      <V54LocaleProvider locale={isPt ? 'pt-PT' : 'fr-FR'}>
        <ToastProvider>
          {/* Zone étirée sur toute la hauteur disponible (AgentsIaBtp.module.css) ; les notifications restent à côté. */}
          <div className={styles.zone} data-zone-agent="">
            {/* key : un fil par agent (passer de Fixy à Max ne transmet pas la conversation de Fixy à Max). */}
            <AgentChatPage
              key={`${agent}-${fil}`}
              mascot={AVATARS_AGENTS_BTP[agent]}
              name={textes.name}
              title={textes.title}
              intro={textes.intro}
              suggestions={textes.suggestions}
              conversations={[]}
              onAsk={onAsk}
              onNewConversation={() => setFil((n) => n + 1)}
            />
          </div>
        </ToastProvider>
      </V54LocaleProvider>
    </div>
  )
}
