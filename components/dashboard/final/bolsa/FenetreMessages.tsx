'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Megaphone } from 'lucide-react'
import { useMessagesMarche } from '@/hooks/dashboard/useMessagesMarche'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import type { FicheBourse, MessageMarche } from '@/lib/marches/types'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, euros } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { annonceurDe, momentDuMessage, nomDeLEcran } from './textes'
import { useUnSeulEnvoi } from './useUnSeulEnvoi'

/** Limite de la route. */
const LETTRES_AU_PLUS = 5000

interface FenetreMessagesProps {
  candidature: CandidatureLue
  fiche: FicheBourse
  lectureSeule: boolean
  /** Message commencé puis laissé en fermant la fenêtre. */
  commence?: string
  garder: (texte: string) => void
  fermer: () => void
}

/** Conversation avec l'annonceur ; elle reste ouverte après un envoi. */
export function FenetreMessages({ candidature, fiche, lectureSeule, commence, garder, fermer }: Readonly<FenetreMessagesProps>) {
  const isPt = useLocale() === 'pt'
  const { id, marcheId, titre, prix } = candidature
  const { messages, msgInput, setMsgInput, lecture, loadMessages, sendMessage } = useMessagesMarche({ fiche, isSociete: true, isPt, muet: true, depart: commence })
  const [refuse, setRefuse] = useState(false)
  const uneFois = useUnSeulEnvoi()
  const champ = useRef<HTMLInputElement>(null)
  const idChamp = useId()
  useEffect(() => { void loadMessages(marcheId, id) }, [loadMessages, marcheId, id])

  const envoyer = async () => {
    if (!msgInput.trim()) return
    const pris = await sendMessage(marcheId, id)
    setRefuse(!pris)
    if (pris) garder('')
    champ.current?.focus()
  }
  const { icone, teinte } = metierDe(titre)
  const envoi = isPt ? 'Enviar' : 'Envoyer'
  const offre = prix !== null && `${isPt ? 'proposta de' : 'offre de'} ${euros(prix)}`
  const nonEnvoye = isPt ? 'A mensagem não foi enviada. O texto mantém-se.' : "Le message n'est pas parti. Votre texte est gardé."
  return (
    <Fenetre
      large ecran={nomDeLEcran(isPt)} titre={`${isPt ? 'Mensagens' : 'Messages'} · ${annonceurDe(candidature, isPt)}`} icone={Megaphone} couleur="b"
      action={lectureSeule ? undefined : envoi} erreur={refuse ? nonEnvoye : undefined} fermer={fermer} valider={() => uneFois(envoyer)}
    >
      <div className="jn-cx">
        <Tuile icone={icone} teinte={teinte} grande />
        <span className="c2"><b style={couperUnMotLong(titre)}>{titre || ABSENT}</b></span>
        {offre && <span className="jn-v">{offre}</span>}
      </div>
      <Conversation messages={messages} etat={lecture} relire={() => void loadMessages(marcheId, id)} isPt={isPt} />
      {!lectureSeule && (
        <div className="bo-in">
          <label className="sr" htmlFor={idChamp}>{isPt ? 'Mensagem' : 'Message'}</label>
          <input
            id={idChamp} type="text" autoComplete="off" maxLength={LETTRES_AU_PLUS} placeholder={isPt ? 'Escrever ao anunciante…' : "Écrire à l'annonceur…"}
            ref={champ} value={msgInput} onChange={(e) => { setMsgInput(e.target.value); garder(e.target.value); setRefuse(false) }}
          />
        </div>
      )}
    </Fenetre>
  )
}

interface ConversationProps {
  messages: readonly MessageMarche[]
  etat: ReturnType<typeof useMessagesMarche>['lecture']
  relire: () => void
  isPt: boolean
}

/** Au clavier, la conversation défile une fois le focus dedans. */
const AU_CLAVIER = { role: 'log', tabIndex: 0 }

function Conversation({ messages, etat, relire, isPt }: Readonly<ConversationProps>) {
  const zone = useRef<HTMLDivElement>(null)
  // Le dernier message se voit sans défiler.
  useLayoutEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight
  }, [messages])
  return (
    <div className="bo-chat" aria-label={isPt ? 'Conversa' : 'Conversation'} ref={zone} {...AU_CLAVIER}>
      {messages.map((message, i) => (
        <div key={message.id ?? i} className={message.sender_type === 'artisan' ? 'msg eu' : 'msg'} style={COUPER}>
          {message.content}<small>{momentDuMessage(message.created_at, isPt)}</small>
        </div>
      ))}
      <EtatDeLaConversation vide={messages.length === 0} etat={etat} relire={relire} isPt={isPt} />
    </div>
  )
}

function EtatDeLaConversation({ vide, etat, relire, isPt }: Readonly<Omit<ConversationProps, 'messages'> & { vide: boolean }>) {
  if (etat === 'en-cours') return <p className="cap">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (etat !== 'ok') {
    return (
      <p className="cap">
        {isPt ? 'Conversa não carregada.' : 'Conversation non chargée.'}{' '}
        <button type="button" className="btn btn-sm" onClick={relire}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </p>
    )
  }
  return vide && <p className="cap">{isPt ? 'Ainda sem mensagens. Escreva ao anunciante.' : "Pas encore de messages. Écrivez à l'annonceur."}</p>
}
