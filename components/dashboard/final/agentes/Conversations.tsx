import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import type { ConversationAgentBtp } from '@/hooks/dashboard/useConversationAgentBtp'
import type { Conversation } from '@/lib/btp/agents/conversations'
import { compte, jourMois, POINT } from '../commun/formats'
import { useFenetreEtroite } from '../commun/useTelephone'

const UNE_MINUTE = 60_000

/** L'heure de l'écran, relue deux fois par minute : « il y a 3 min » avance sans rien toucher. */
function useMaintenant(): number {
  const [maintenant, setMaintenant] = useState(() => Date.now())
  useEffect(() => {
    const horloge = setInterval(() => setMaintenant(Date.now()), UNE_MINUTE / 2)
    return () => clearInterval(horloge)
  }, [])
  return maintenant
}

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** « maintenant », « il y a 5 min », puis l'heure ; avec le jour si la page est restée ouverte jusqu'au lendemain. */
export function momentDe(quand: number, maintenant: number, isPt: boolean): string {
  const minutes = Math.round((maintenant - quand) / UNE_MINUTE)
  if (minutes < 1) return isPt ? 'agora' : 'maintenant'
  if (minutes < 60) return isPt ? `há ${minutes} min` : `il y a ${minutes} min`
  const date = new Date(quand)
  const heure = `${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`
  return date.toDateString() === new Date(maintenant).toDateString() ? heure : `${jourMois(date)} ${heure}`
}

function resume({ messages, quand }: Conversation, maintenant: number, isPt: boolean): string {
  const questions = messages.filter(({ de }) => de === 'moi').length
  const moment = momentDe(quand, maintenant, isPt)
  const [une, plusieurs] = isPt ? ['pergunta', 'perguntas'] : ['question', 'questions']
  return questions ? `${compte(questions, une, plusieurs, isPt)}${POINT}${moment}` : moment
}

interface ConversationsProps extends Pick<ConversationAgentBtp, 'fil' | 'ouverte' | 'ouvrir'> {
  id: string
  nouvelle: () => void
  isPt: boolean
}

export function Conversations({ id, fil, ouverte, ouvrir, nouvelle, isPt }: Readonly<ConversationsProps>) {
  const maintenant = useMaintenant()
  const sansTitre = isPt ? 'Nova conversa' : 'Nouvelle conversation'
  return (
    <aside className="card agt-side" id={id} aria-label={isPt ? 'Conversas' : 'Conversations'}>
      <div className="agt-sh"><span className="oc-h">{isPt ? 'CONVERSAS' : 'CONVERSATIONS'}</span></div>
      <button type="button" className="btn btn-y agt-new" onClick={nouvelle}><Plus className="i" aria-hidden="true" />{sansTitre}</button>
      <div className="agt-list">
        {fil.conversations.map((conversation) => (
          <button
            key={conversation.id} type="button" className={conversation.id === ouverte.id ? 'agt-ci on' : 'agt-ci'}
            aria-current={conversation.id === ouverte.id ? 'true' : undefined} onClick={() => ouvrir(conversation.id)}
          >
            <b>{conversation.titre || sansTitre}</b><small>{resume(conversation, maintenant, isPt)}</small>
          </button>
        ))}
        <SansTrace ou="liste" isPt={isPt} />
      </div>
    </aside>
  )
}

/** Sous cette largeur, la liste passe au-dessus de la conversation : une ligne de plus la pousserait vers le bas, l'avis va alors en tête de la conversation. */
const COTE_A_COTE = 900

/** Vrai quand la liste passe au-dessus de la conversation. */
export const useListeAuDessus = (): boolean => useFenetreEtroite(COTE_A_COTE)

/** Rien n'est enregistré : le dire avant que quelqu'un compte retrouver une réponse demain. */
export function SansTrace({ ou, isPt }: Readonly<{ ou: 'liste' | 'conversation'; isPt: boolean }>) {
  const auDessus = useListeAuDessus()
  if (auDessus === (ou === 'liste')) return null
  return <p className="cap agt-vz">{isPt ? 'As conversas ficam aqui até fechar ou recarregar a página.' : "Les conversations restent ici jusqu'à la fermeture ou au rechargement de la page."}</p>
}
