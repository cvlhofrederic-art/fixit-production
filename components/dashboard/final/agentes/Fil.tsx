import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { AgentBtp } from '@/lib/btp/agents/agents'
import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import type { ConversationAgentBtp } from '@/hooks/dashboard/useConversationAgentBtp'
import type { Conversation, MessageAgent } from '@/lib/btp/agents/conversations'
import { classes, couperUnMotLong } from '../commun/classes'
import type { EntreeEcran } from '../commun/EcranFinal'
import { Tuile } from '../commun/Etiquettes'
import { arriverBulles, arriverReponse, entrerAgent } from '../commun/mouvement'
import { CarteFixy } from './CarteFixy'
import { SansTrace } from './Conversations'
import type { EcranDuMenu } from './ecransCites'
import { Reponse } from './Reponse'
import { PANNES, type PresentationAgent } from './textes'

export function AvatarAgent({ agent, taille }: Readonly<{ agent: AgentBtp; taille?: 'sm' | 'lg' }>) {
  return (
    <span className={classes('agt-av', taille, 'has-img')}>
      {/* eslint-disable-next-line @next/next/no-img-element -- image de 256 px déjà au bon format, dans public/ */}
      <img className="av-img" src={AVATARS_AGENTS_BTP[agent]} alt="" />
    </span>
  )
}

export interface FilProps extends Pick<EntreeEcran, 'artisan' | 'droits' | 'aller' | 'ouvrirChantier'>, Pick<ConversationAgentBtp, 'corriger' | 'confirmer' | 'ignorer'> {
  agent: AgentBtp
  conversation: Conversation
  presentation: PresentationAgent
  ecrans: readonly EcranDuMenu[]
  poser: (question: string) => void
  isPt: boolean
}

/** Ce que montrait le fil au rendu précédent. */
interface Vu { conversation: number; messages: number; enAttente: boolean }

/** Le dernier message vient en vue, dans la zone de la conversation seulement ; ce qui arrive entre en mouvement. */
function useArrivees(zone: RefObject<HTMLDivElement | null>, { id, messages }: Conversation) {
  const vu = useRef<Vu>(undefined)
  const enAttente = messages.some((message) => message.enAttente)
  useLayoutEffect(() => {
    const element = zone.current
    const avant = vu.current
    const actuel: Vu = { conversation: id, messages: messages.length, enAttente }
    vu.current = actuel
    const bulles = Array.from(element?.querySelectorAll<HTMLElement>('.agt-m') ?? [])
    const derniere = bulles[bulles.length - 1]
    if (!element) return
    // Une longue réponse se lit depuis son début ; une courte laisse voir la question au-dessus d'elle.
    if (derniere) element.scrollTop += derniere.getBoundingClientRect().top - element.getBoundingClientRect().top - ESPACE_AU_DESSUS
    if (!avant) return
    if (avant.conversation !== id) entrerAgent(element, 0)
    else if (messages.length > avant.messages) arriverBulles(bulles.slice(avant.messages), 0)
    else if (avant.enAttente && !enAttente && derniere) arriverReponse(derniere)
  }, [zone, id, messages.length, enAttente])
}

/** Le haut de la zone a la même marge. */
const ESPACE_AU_DESSUS = 20

export function Fil({ conversation, presentation, poser, ...reste }: Readonly<FilProps>) {
  const zone = useRef<HTMLDivElement>(null)
  useArrivees(zone, conversation)
  return (
    // Une zone neuve par conversation : un lecteur d'écran n'annonce que ce qui arrive, pas la conversation qu'on rouvre.
    <div className="agt-th" id="agt-th" key={conversation.id} role="log" ref={zone}>
      {conversation.messages.length === 0
        ? <Accueil agent={reste.agent} presentation={presentation} poser={poser} />
        : (
          <>
            <SansTrace ou="conversation" isPt={reste.isPt} />
            {conversation.messages.map((message) => <Message key={message.id} message={message} nom={presentation.nom} {...reste} />)}
          </>
        )}
    </div>
  )
}

function Accueil({ agent, presentation: { accueil, questions }, poser }: Readonly<Pick<FilProps, 'agent' | 'presentation' | 'poser'>>) {
  return (
    <div className="agt-ola">
      <AvatarAgent agent={agent} taille="lg" />
      <p>{accueil}</p>
      <div className="agt-sug agt-g">
        {questions.map(({ question, icone, teinte }) => (
          <button key={question} type="button" className={`agt-q tom tom-${teinte}`} onClick={() => poser(question)}>
            <Tuile icone={icone} teinte={teinte} />{question}
          </button>
        ))}
      </div>
    </div>
  )
}

type MessageProps = Omit<FilProps, 'conversation' | 'presentation' | 'poser'> & { message: MessageAgent; nom: string }

function Message(props: Readonly<MessageProps>) {
  const { message: { de, texte }, agent } = props
  if (de === 'moi') return <div className="agt-m eu"><div className="agt-b" style={couperUnMotLong(texte)}>{texte}</div></div>
  return (
    <div className="agt-m ia">
      <AvatarAgent agent={agent} taille="sm" />
      <div className="agt-b" style={couperUnMotLong(texte)}><ContenuDeLAgent {...props} /></div>
    </div>
  )
}

function ContenuDeLAgent({ message: { id, texte, enAttente, panne, carte }, nom, agent, ecrans, corriger, confirmer, ignorer, ...entree }: Readonly<MessageProps>) {
  const { aller, isPt } = entree
  if (enAttente) return <><span className="agt-dots" aria-hidden="true"><i /><i /><i /></span><span className="ax-sr">{isPt ? `${nom} está a escrever…` : `${nom} écrit…`}</span></>
  if (panne) return <p className="agt-al">{PANNES[panne][isPt ? 'pt' : 'fr']}</p>
  return (
    <Reponse agent={agent} texte={texte} ecrans={ecrans} aller={aller} isPt={isPt}>
      {carte && (
        <CarteFixy
          {...entree} carte={carte} ignorer={() => ignorer(id)}
          corriger={(champ, valeur) => corriger(id, champ, valeur)} confirmer={(illisibles) => { void confirmer(id, illisibles) }}
        />
      )}
    </Reponse>
  )
}
