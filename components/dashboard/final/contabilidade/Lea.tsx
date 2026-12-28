import { useId, useLayoutEffect, useRef, type FormEvent, type RefObject } from 'react'
import Image from 'next/image'
import { CalendarClock, Landmark, Percent, Receipt, RotateCcw, Send, Wallet, type LucideIcon } from 'lucide-react'
import MarkdownIA from '@/components/common/MarkdownIA'
import { TEXTES_DECLARATION } from '@/components/dashboard/comptabilite-textes-fiscaux'
import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { INSECABLE } from '../commun/formats'
import { nomDeLImpot } from './Declaration'
import { ListeAbsente } from './Manques'
import { tvaInconnue } from './mots'
import { periodeEnMots, type PeriodeChoisie } from './periode'
import type { Contabilidade } from './useContabilidade'
import type { ConversationAvecLea } from './useLea'

interface LeaProps {
  conversation: ConversationAvecLea
  donnees: Contabilidade
  periode: PeriodeChoisie
  lectureSeule: boolean
}

interface Question {
  icone: LucideIcon
  teinte: 'y' | 'v' | 'b' | 'g' | 'a'
  texte: string
  /** Ce que Léa reçoit, quand le texte ne se comprend qu'à l'écran. */
  envoi?: string
}

function questionsDe(pays: Contabilidade['pays'], periode: string, isPt: boolean): Question[] {
  const impot = nomDeLImpot(pays)
  if (isPt) {
    return [
      { icone: Percent, teinte: 'y', texte: 'Quanto IVA tenho a pagar neste período?', envoi: `Quanto IVA tenho a pagar neste período (${periode})?` },
      { icone: Landmark, teinte: 'v', texte: `Qual é o ${impot} estimado este ano?` },
      { icone: CalendarClock, teinte: 'b', texte: 'Quais são as próximas obrigações fiscais?' },
      { icone: Wallet, teinte: 'g', texte: 'Como está a tesouraria?' },
      { icone: Receipt, teinte: 'a', texte: 'Que despesas posso deduzir?' },
    ]
  }
  return [
    { icone: Percent, teinte: 'y', texte: `Combien de TVA dois-je payer sur cette période${INSECABLE}?`, envoi: `Combien de TVA dois-je payer sur cette période (${periode})${INSECABLE}?` },
    { icone: Landmark, teinte: 'v', texte: `Quel est l'${impot} estimé cette année${INSECABLE}?` },
    { icone: CalendarClock, teinte: 'b', texte: `Quelles sont les prochaines obligations fiscales${INSECABLE}?` },
    { icone: Wallet, teinte: 'g', texte: `Comment va la trésorerie${INSECABLE}?` },
    { icone: Receipt, teinte: 'a', texte: `Quelles dépenses puis-je déduire${INSECABLE}?` },
  ]
}

const accueil = (pays: Contabilidade['pays'], isPt: boolean): string => (isPt
  ? `Olá, sou a Léa, a sua assistente de contabilidade. Pergunte-me sobre o IVA, o ${nomDeLImpot(pays)}, os prazos fiscais ou a tesouraria.`
  : `Bonjour, je suis Léa, votre assistante comptable. Interrogez-moi sur la TVA, l'${nomDeLImpot(pays)}, les échéances fiscales ou la trésorerie.`)

/** Les textes partagés avec l'autre écran commencent par un pictogramme, que ce design n'a pas. */
const sansPictogramme = (texte: string): string => texte.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')

/** Limites de ses réponses. Au Portugal, le texte partagé porte encore l'ancien nom du logiciel et un titre professionnel aboli. */
function avertissementDe(pays: Contabilidade['pays'], isPt: boolean): string {
  if (pays === 'PT' && isPt) return 'A Léa fornece informações indicativas baseadas nos seus dados Vitfix. Para aconselhamento fiscal vinculativo, consulte um contabilista certificado.'
  return sansPictogramme(TEXTES_DECLARATION[pays][isPt ? 'pt' : 'fr'].avertissement)
}

/** La conversation défile : le clavier doit pouvoir s'y poser pour la relire. */
const AU_CLAVIER = { role: 'log', tabIndex: 0 }

/** Onglet « Assistant IA » : les questions fréquentes, puis la conversation. */
export function Lea({ conversation, donnees, periode, lectureSeule }: Readonly<LeaProps>) {
  const isPt = useLocale() === 'pt'
  const { pays, relire } = donnees
  const { messages, isLoading, chatStarted, sendMessage, nouvelleConversation, manque, sansTva } = conversation
  const champ = useRef<HTMLInputElement>(null)
  const fil = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (fil.current) fil.current.scrollTop = fil.current.scrollHeight
  }, [messages, isLoading])

  const demander = (texte: string) => {
    void sendMessage(texte)
    champ.current?.focus()
  }
  const recommencer = () => {
    nouvelleConversation()
    champ.current?.focus()
  }
  const ouverte = !lectureSeule && !manque && sansTva === 0
  return (
    <>
      <article className="card cb-ia">
        <div className="chat-h">
          <span className="av ia cia-av has-img"><Image src={AVATARS_AGENTS_BTP.lea} alt="" className="av-img" width={40} height={40} unoptimized /></span>
          <span>
            <b>Léa</b>
            <small>{isPt ? 'Assistente de contabilidade · respostas calculadas com os dados da conta' : 'Assistante comptable · réponses calculées avec les données du compte'}</small>
          </span>
          {chatStarted && (
            <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={recommencer}><RotateCcw className="i" aria-hidden="true" />{isPt ? 'Nova conversa' : 'Nouvelle conversation'}</button>
          )}
        </div>
        {manque && <ListeAbsente manque={manque} relire={relire} />}
        {!manque && sansTva > 0 && <p className="vazio" role="status">{tvaInconnue(sansTva, isPt)}</p>}
        {ouverte && (
          <div className="cb-qs">
            {questionsDe(pays, periodeEnMots(periode, isPt), isPt).map(({ icone: Icone, teinte, texte, envoi = texte }) => (
              <button key={teinte} type="button" className={`agt-q tom tom-${teinte}`} onClick={() => demander(envoi)}>
                <span className={`svc-ic tom tom-${teinte}`}><Icone className="i" aria-hidden="true" /></span><span>{texte}</span>
              </button>
            ))}
          </div>
        )}
        <div className="msgs cb-msgs" ref={fil} {...AU_CLAVIER} aria-label={isPt ? 'Conversa com a Léa' : 'Conversation avec Léa'}>
          <div className="msg">{accueil(pays, isPt)}</div>
          {messages.map(({ role, content }, rang) => (
            // Une conversation ne fait que s'allonger : le rang d'un message ne change pas.
            <div key={`${role}-${rang}`} className={role === 'user' ? 'msg eu' : 'msg'} style={COUPER}>
              {role === 'user' ? content : <MarkdownIA texte={sansPictogramme(content)} />}
            </div>
          ))}
          {isLoading && <div className="msg" role="status">{isPt ? 'A Léa está a responder…' : 'Léa répond…'}</div>}
        </div>
        {ouverte && <Saisie conversation={conversation} demander={demander} champ={champ} isPt={isPt} />}
        {lectureSeule && <p className="cap">{isPt ? 'Esta conta só consulta: não pode fazer perguntas à Léa.' : 'Ce compte est en lecture seule : il ne pose pas de question à Léa.'}</p>}
      </article>
      <p className="cap mt">{avertissementDe(pays, isPt)}</p>
    </>
  )
}

interface SaisieProps {
  conversation: ConversationAvecLea
  demander: (texte: string) => void
  champ: RefObject<HTMLInputElement | null>
  isPt: boolean
}

function Saisie({ conversation: { inputValue, setInputValue }, demander, champ, isPt }: Readonly<SaisieProps>) {
  const id = useId()
  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    demander(inputValue)
  }
  return (
    <form className="chat-in" onSubmit={envoyer}>
      <label className="sr" htmlFor={id}>{isPt ? 'Mensagem' : 'Message'}</label>
      <input
        id={id} ref={champ} type="text" autoComplete="off" value={inputValue} onChange={(e) => setInputValue(e.target.value)}
        placeholder={isPt ? 'Escreva a sua pergunta à Léa…' : 'Écrivez votre question à Léa…'}
      />
      <button type="submit" className="btn btn-y" aria-label={isPt ? 'Enviar' : 'Envoyer'}><Send className="i" aria-hidden="true" /><span className="hide-s">{isPt ? 'Enviar' : 'Envoyer'}</span></button>
    </form>
  )
}
