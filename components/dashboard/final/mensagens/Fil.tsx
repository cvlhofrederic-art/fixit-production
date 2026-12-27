import { useId, useLayoutEffect, useRef, type FormEvent } from 'react'
import { ArrowLeft, Paperclip, RefreshCw, Send } from 'lucide-react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import type { Message } from '@/hooks/dashboard/useMessagerie'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { Avatar } from '../commun/Avatar'
import { couperUnMotLong } from '../commun/classes'
import { POINT } from '../commun/formats'
import { Bulle, type AutourDuFil } from './Bulle'
import { MESSAGES_AU_PLUS } from './limites'
import { lireOrdre, type Ordre } from './ordre'
import { avecLaReponse, reponsesRapides } from './textes'
import { auTelephone } from './useDefilement'
import { cleDuContact, type Contact } from './useEcritures'

/** Limite de la route. */
const LETTRES_AU_PLUS = 5000
/** Les messages sont en bas, à quelques lignes près : un nouveau message les suit. */
const PRES_DU_BAS = 80

interface FilProps extends Omit<AutourDuFil, 'contact'> {
  contact: Contact
  /** Ville d'un client à qui l'on n'a pas encore écrit. */
  ville?: string
  messages: readonly Message[]
  lecture: EtatLecture
  relire: () => void
  pays: PaysObra
  brouillon: string
  ecrire: (texte: string) => void
  envoyer: () => void
  /** Un message part vers ce contact. */
  envoiEnCours: boolean
  envoyerDocument?: () => void
  retour: () => void
}

/** Une conversation : ses messages, les réponses rapides et le champ. */
export function Fil(props: Readonly<FilProps>) {
  const { contact, ville, lectureSeule, envoyerDocument, retour, isPt } = props
  const particulier = contact.contact_type === 'particulier'
  const nom = contact.contact_name || 'Contact'
  const genre = particulier && isPt ? 'Particular' : 'Particulier'
  return (
    <>
      <div className="chat-h">
        <button type="button" className="icon-btn mg-bk" aria-label={isPt ? 'Voltar às conversas' : 'Retour aux conversations'} onClick={retour}><ArrowLeft className="i" aria-hidden="true" /></button>
        <Avatar nom={nom} className="mg-av" />
        <span className="c2" style={couperUnMotLong(nom)}><b>{nom}</b><small>{[particulier ? genre : 'Pro', ville].filter(Boolean).join(POINT)}</small></span>
        {!lectureSeule && !particulier && envoyerDocument && (
          <button type="button" className="btn btn-sm mg-docb" onClick={envoyerDocument}><Paperclip className="i" aria-hidden="true" />{isPt ? 'Enviar um documento' : 'Envoyer un document'}</button>
        )}
      </div>
      <Messages {...props} />
      {!lectureSeule && <Ecriture key={cleDuContact(contact)} {...props} />}
    </>
  )
}

/** Ordres de service de la conversation, par message. */
function ordresDuFil(messages: readonly Message[], contact: Contact, pays: PaysObra, isPt: boolean): ReadonlyMap<string, Ordre> {
  const lus = messages.filter(({ type }) => type === 'ordre_mission').map((message) => lireOrdre({ ...message, conversations: contact }, pays, isPt))
  return new Map(lus.flatMap((ordre) => (ordre ? [[ordre.id, ordre] as const] : [])))
}

/** L'ordre que porte un message, ou celui dont parle un message automatique. */
const idDeLOrdre = ({ id, type, metadata }: Message): string => (type === 'system' ? String(metadata?.ordre_message_id) : id)

/** Au clavier, les messages défilent une fois le focus dedans ; un lecteur d'écran annonce ceux qui arrivent. */
const AU_CLAVIER = { role: 'log', tabIndex: 0 }

function Messages({ contact, messages, lecture, relire, pays, compte, gestes, lectureSeule, maintenant, agrandir, voirRendezVous, isPt }: Readonly<FilProps>) {
  const zone = useRef<HTMLDivElement>(null)
  const enBas = useRef(true)
  const { contact_name: nom } = contact
  const cle = cleDuContact(contact)
  const autour: AutourDuFil = { compte, contact: nom, gestes, lectureSeule, maintenant, agrandir, voirRendezVous, isPt }
  const ordres = ordresDuFil(messages, contact, pays, isPt)
  // L'ouverture montre le dernier message ; ensuite, un message n'interrompt pas quelqu'un qui relit plus haut.
  useLayoutEffect(() => { enBas.current = true }, [cle])
  useLayoutEffect(() => {
    if (zone.current && enBas.current) zone.current.scrollTop = zone.current.scrollHeight
  }, [messages, cle])
  const surDefilement = () => {
    const { scrollTop = 0, clientHeight = 0, scrollHeight = 0 } = zone.current ?? {}
    enBas.current = scrollHeight - scrollTop - clientHeight < PRES_DU_BAS
  }
  return (
    <div className="msgs" id="msgs" aria-label={`${isPt ? 'Conversa' : 'Conversation'}${POINT}${nom}`} ref={zone} onScroll={surDefilement} {...AU_CLAVIER}>
      {messages.length >= MESSAGES_AU_PLUS && (
        <p className="cap">{isPt ? `Só aparecem as ${MESSAGES_AU_PLUS} mensagens mais recentes.` : `Seuls les ${MESSAGES_AU_PLUS} derniers messages sont affichés.`}</p>
      )}
      {messages.map((message) => <Bulle key={message.id} message={message} ordre={ordres.get(idDeLOrdre(message))} {...autour} />)}
      <EtatDuFil vide={messages.length === 0} lecture={lecture} relire={relire} lectureSeule={lectureSeule} isPt={isPt} />
    </div>
  )
}

function EtatDuFil({ vide, lecture, relire, lectureSeule, isPt }: Readonly<{ vide: boolean; lecture: EtatLecture; relire: () => void; lectureSeule: boolean; isPt: boolean }>) {
  if (lecture === 'en échec') {
    return (
      <p className="cap" role="status">
        {isPt ? 'Mensagens não carregadas.' : 'Messages non chargés.'}{' '}
        <button type="button" className="btn btn-sm" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </p>
    )
  }
  if (!vide) return null
  if (lecture === 'en cours') return <p className="cap" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  const invitation = isPt ? ' Escreva a primeira.' : ' Écrivez le premier.'
  return <p className="cap">{isPt ? 'Ainda sem mensagens.' : 'Pas encore de messages.'}{!lectureSeule && invitation}</p>
}

function Ecriture({ contact, brouillon, ecrire, envoyer, envoiEnCours, isPt }: Readonly<FilProps>) {
  const id = useId()
  const champ = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    // Au téléphone, le clavier cacherait la conversation qu'on vient d'ouvrir.
    if (!auTelephone()) champ.current?.focus({ preventScroll: true })
  }, [])
  const poser = (texte: string) => {
    ecrire(avecLaReponse(brouillon, texte).slice(0, LETTRES_AU_PLUS))
    champ.current?.focus({ preventScroll: true })
  }
  const partir = (e: FormEvent) => {
    e.preventDefault()
    if (!brouillon.trim()) champ.current?.focus()
    else if (!envoiEnCours) envoyer()
  }
  return (
    <>
      <div className="mg-mod">
        {reponsesRapides(contact.contact_type === 'particulier', isPt).map(({ nom, texte }) => <button key={nom} type="button" className="chip" title={texte} onClick={() => poser(texte)}>{nom}</button>)}
      </div>
      <form className="chat-in" onSubmit={partir}>
        <label className="sr" htmlFor={id}>{isPt ? 'Mensagem' : 'Message'}</label>
        <input
          id={id} ref={champ} type="text" autoComplete="off" maxLength={LETTRES_AU_PLUS} placeholder={isPt ? 'Escreva uma mensagem' : 'Écrivez un message'}
          value={brouillon} onChange={(e) => ecrire(e.target.value)}
          // Entrée restée enfoncée renverrait le message après chaque refus.
          onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() }}
        />
        <button type="submit" className="btn btn-y" aria-label={isPt ? 'Enviar' : 'Envoyer'} aria-disabled={envoiEnCours || undefined}><Send className="i" aria-hidden="true" /><span className="hide-s">{isPt ? 'Enviar' : 'Envoyer'}</span></button>
      </form>
    </>
  )
}
