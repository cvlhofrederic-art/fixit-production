'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Camera, MessagesSquare, Mic, RefreshCw, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { Booking, ChatMessage } from '@/lib/types'
import { INSECABLE, jourMoisAnnee, POINT } from '../commun/formats'
import { Fenetre } from '../commun/Fenetre'
import { PhotoEnGrand } from '../commun/PhotoEnGrand'
import { useBrouillons } from './useBrouillons'
import { MESSAGES_D_UN_RENDEZ_VOUS } from './limites'
import { useEnvoisDeLaPage } from './useEnvoisDeLaPage'
import { BulleRendezVous, type AutourDuRendezVous } from './BulleRendezVous'
import { useMessagesDuRendezVous, type IssueRendezVous, type LectureRendezVous, type Piece } from './useMessagesDuRendezVous'
import { useMicro, type EchecDuMicro } from './useMicro'

/** Limite de la route : au-delà, la fin du message serait coupée sans rien dire. */
const LETTRES_AU_PLUS = 2000

interface MessagesRendezVousProps {
  rendezVous: Booking
  compte: string
  bloquerAgenda: (message: ChatMessage) => void
  enBlocage: string | null
  fermer: () => void
}

/** Messages échangés avec le client sur un rendez-vous : la fenêtre s'ouvre depuis l'Agenda et depuis Messages. */
export default function MessagesRendezVous({ rendezVous, compte, bloquerAgenda, enBlocage, fermer }: Readonly<MessagesRendezVousProps>) {
  const isPt = useLocale() === 'pt'
  const { messages, coupes, lecture, relire, envoyerTexte, envoyerPiece } = useMessagesDuRendezVous(rendezVous.id)
  const brouillons = useBrouillons(compte)
  const cle = `rdv ${rendezVous.id}`
  const texte = brouillons.lire(cle)
  const [photo, setPhoto] = useState<{ url: string; titre: string }>()
  const [erreur, setErreur] = useState('')
  /** Envoyer sans avoir rien écrit : dit au clic, puis levé dès que l'on écrit. */
  const [manque, setManque] = useState(false)
  const [aRenvoyer, setARenvoyer] = useState<Piece>()
  const { enCours, unSeul } = useEnvoisDeLaPage()
  const envoiEnCours = enCours.has(cle)
  const ouverte = useRef(true)
  useEffect(() => {
    ouverte.current = true
    return () => { ouverte.current = false }
  }, [])
  // L'envoi peut venir de cette fenêtre, ouverte une première fois puis refermée : ses messages se relisent quand il finit.
  const partait = useRef(envoiEnCours)
  useEffect(() => {
    if (partait.current && !envoiEnCours) void relire()
    partait.current = envoiEnCours
  }, [envoiEnCours, relire])

  const envoyer = async () => {
    setErreur('')
    setManque(texte.trim() === '')
    if (texte.trim() === '') return
    const issue = await envoyerTexte(texte)
    if (issue === 'envoyé') brouillons.effacerLeParti(cle, texte)
    else setErreur(texteNonParti(issue, isPt))
  }

  const joindre = async (piece: Piece) => {
    setErreur('')
    setManque(false)
    setARenvoyer(undefined)
    const envoi = await unSeul(cle, () => envoyerPiece(piece))
    if (!envoi) return
    const partie = envoi.issue === 'envoyé'
    if (!ouverte.current) {
      if (partie) toast.success(piecePartie(piece.type, isPt))
      else toast.error(pieceNonPartie(piece.type, envoi.issue, isPt))
    } else if (!partie) {
      setErreur(pieceNonPartie(piece.type, envoi.issue, isPt))
      setARenvoyer(envoi.piece)
    }
  }

  const micro = useMicro(
    (fichier) => void joindre({ type: 'voice', fichier }),
    (cause) => setErreur(echecDuMicro(cause, isPt)),
  )
  const ouverts = lecture !== 'interdite'
  const autour: AutourDuRendezVous = { maintenant: new Date(), agrandir: (url, titre) => setPhoto({ url, titre }), bloquerAgenda, enBlocage, isPt }
  // Échap prévient aussi la fenêtre du dessous : une photo en grand se referme seule.
  const refermer = () => (photo ? setPhoto(undefined) : fermer())
  return (
    <>
      <Fenetre
        icone={MessagesSquare} couleur="b" titre={sujet(rendezVous, isPt)} ecran={isPt ? 'Mensagens da marcação' : 'Messages du rendez-vous'}
        action={ouverts ? envoyerEnMots(isPt) : undefined} pret={!envoiEnCours && !micro.enregistre} erreur={manque ? ecrivez(isPt) : erreur} fermer={refermer} valider={envoyer}
      >
        <Fil messages={messages} coupes={coupes} lecture={lecture} relire={() => void relire()} autour={autour} />
        {ouverts && (
          <Saisie
            texte={texte} enErreur={manque} ecrire={(saisi) => { setManque(false); brouillons.ecrire(cle, saisi) }} micro={micro} envoiEnCours={envoiEnCours} isPt={isPt}
            joindrePhoto={(fichier) => void joindre({ type: 'photo', fichier })} renvoyer={aRenvoyer && (() => void joindre(aRenvoyer))}
          />
        )}
      </Fenetre>
      {photo && <PhotoEnGrand {...photo} fermer={() => setPhoto(undefined)} />}
    </>
  )
}

const envoyerEnMots = (isPt: boolean): string => (isPt ? 'Enviar' : 'Envoyer')

/** « Peinture · 12/10/2026, 09:00 ». */
function sujet({ services, booking_date: date, booking_time: heure }: Booking, isPt: boolean): string {
  const jour = date && dateValide(date) ? jourMoisAnnee(dateDeCle(date)) : ''
  return [services?.name || (isPt ? 'Marcação' : 'Rendez-vous'), [jour, heure?.slice(0, 5)].filter(Boolean).join(', ')].filter(Boolean).join(POINT)
}

const ecrivez = (isPt: boolean): string => (isPt ? 'Escreva a sua mensagem.' : 'Écrivez votre message.')
const relisez = (isPt: boolean): string => (isPt ? 'Envio não confirmado: releia as mensagens antes de reenviar.' : 'Envoi non confirmé : relisez les messages avant de renvoyer.')

function texteNonParti(issue: IssueRendezVous, isPt: boolean): string {
  if (issue === 'incertain') return relisez(isPt)
  return isPt ? 'A mensagem não foi enviada. O seu texto ficou guardado.' : "Le message n'est pas parti. Votre texte est gardé."
}

function piecePartie(type: Piece['type'], isPt: boolean): string {
  if (type === 'photo') return isPt ? 'Fotografia enviada.' : 'Photo envoyée.'
  return isPt ? 'Mensagem de voz enviada.' : 'Message vocal envoyé.'
}

function pieceNonPartie(type: Piece['type'], issue: IssueRendezVous, isPt: boolean): string {
  if (issue === 'incertain') return relisez(isPt)
  if (type === 'photo') return isPt ? 'A fotografia não foi enviada.' : "La photo n'est pas partie."
  return isPt ? 'A mensagem de voz não foi enviada.' : "Le message vocal n'est pas parti."
}

function echecDuMicro(cause: EchecDuMicro, isPt: boolean): string {
  if (cause === 'trop court') return isPt ? 'Gravação demasiado curta: nada foi enviado.' : "Enregistrement trop court : rien n'a été envoyé."
  return isPt ? 'O microfone não está acessível. Verifique a autorização do navegador.' : "Le micro n'est pas accessible. Vérifiez l'autorisation du navigateur."
}

/** Au clavier, les messages défilent une fois le focus dedans ; un lecteur d'écran annonce ceux qui arrivent. */
const AU_CLAVIER = { role: 'log', tabIndex: 0 }
/** Le champ reste visible sous les messages : ce que prennent l'en-tête, le champ et les boutons est déduit. */
const HAUTEUR = { minHeight: 160, maxHeight: 'min(520px, calc(100dvh - 390px))' } as const

function Fil({ messages, coupes, lecture, relire, autour }: Readonly<{ messages: readonly ChatMessage[]; coupes: boolean; lecture: LectureRendezVous; relire: () => void; autour: AutourDuRendezVous }>) {
  const { isPt } = autour
  const zone = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (zone.current) zone.current.scrollTop = zone.current.scrollHeight }, [messages])
  return (
    <div className="msgs" aria-label={isPt ? 'Mensagens' : 'Messages'} ref={zone} style={HAUTEUR} {...AU_CLAVIER}>
      {messages.map((message) => <BulleRendezVous key={message.id} message={message} {...autour} />)}
      {coupes && (
        <p className="cap">{isPt
          ? `Só aparecem as primeiras ${MESSAGES_D_UN_RENDEZ_VOUS} mensagens: as mais recentes podem faltar.`
          : `Seuls les ${MESSAGES_D_UN_RENDEZ_VOUS} premiers messages sont affichés${INSECABLE}: les plus récents peuvent manquer.`}</p>
      )}
      {messages.length === 0 && <SansMessage lecture={lecture} relire={relire} isPt={isPt} />}
    </div>
  )
}

function SansMessage({ lecture, relire, isPt }: Readonly<{ lecture: LectureRendezVous; relire: () => void; isPt: boolean }>) {
  if (lecture === 'en cours') return <p className="cap" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (lecture === 'faite') return <p className="cap">{isPt ? 'Ainda sem mensagens. Escreva ao cliente.' : 'Pas encore de messages. Écrivez au client.'}</p>
  if (lecture === 'interdite') {
    return <p className="cap" role="status">{isPt ? 'Só a conta do gerente da empresa abre estas mensagens.' : 'Seul le compte du gérant de la société ouvre ces messages.'}</p>
  }
  return (
    <p className="cap" role="status">
      {isPt ? 'Mensagens não carregadas.' : 'Messages non chargés.'}{' '}
      <button type="button" className="btn btn-sm" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
    </p>
  )
}

interface SaisieProps {
  texte: string
  enErreur: boolean
  ecrire: (texte: string) => void
  micro: ReturnType<typeof useMicro>
  envoiEnCours: boolean
  joindrePhoto: (fichier: File) => void
  /** Une photo ou un message vocal attend un nouvel essai. */
  renvoyer?: () => void
  isPt: boolean
}

function Saisie({ texte, enErreur, ecrire, micro, envoiEnCours, joindrePhoto, renvoyer, isPt }: Readonly<SaisieProps>) {
  const champPhoto = useRef<HTMLInputElement>(null)
  if (micro.enregistre) return <EnregistrementEnCours arreter={micro.arreter} isPt={isPt} />
  const nomPhoto = isPt ? 'Enviar uma fotografia' : 'Envoyer une photo'
  const nomVocal = isPt ? 'Gravar uma mensagem de voz' : 'Enregistrer un message vocal'
  return (
    <>
      <div className="chat-in">
        <input
          type="text" autoComplete="off" maxLength={LETTRES_AU_PLUS} aria-label={isPt ? 'Mensagem' : 'Message'} placeholder={isPt ? 'Escreva uma mensagem' : 'Écrivez un message'}
          value={texte} onChange={(e) => ecrire(e.target.value)} aria-invalid={enErreur || undefined} className={enErreur ? 'err' : undefined}
        />
        <button type="button" className="icon-btn" aria-label={nomPhoto} title={nomPhoto} aria-disabled={envoiEnCours || undefined} onClick={() => { if (!envoiEnCours) champPhoto.current?.click() }}><Camera className="i" aria-hidden="true" /></button>
        <button type="button" className="icon-btn" aria-label={nomVocal} title={nomVocal} aria-disabled={envoiEnCours || undefined} onClick={() => { if (!envoiEnCours) void micro.commencer() }}><Mic className="i" aria-hidden="true" /></button>
        <input
          type="file" accept="image/*" hidden aria-label={nomPhoto} ref={champPhoto}
          onChange={(e) => {
            const fichier = e.target.files?.[0]
            // La même photo choisie deux fois de suite est encore un choix.
            e.target.value = ''
            if (fichier) joindrePhoto(fichier)
          }}
        />
      </div>
      {envoiEnCours && <p className="cap" role="status">{isPt ? 'A enviar…' : 'Envoi en cours…'}</p>}
      {renvoyer && <button type="button" className="btn btn-sm" onClick={renvoyer}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Reenviar' : 'Renvoyer'}</button>}
    </>
  )
}

function EnregistrementEnCours({ arreter, isPt }: Readonly<{ arreter: (fin: 'envoyer' | 'jeter') => void; isPt: boolean }>) {
  const annuler = isPt ? 'Cancelar' : 'Annuler'
  return (
    <div className="chat-in" style={AU_BESOIN_A_LA_LIGNE}>
      <p className="cap" role="status" style={RESTE_DE_LA_LIGNE}>{isPt ? 'A gravar…' : 'Enregistrement…'}</p>
      <button type="button" className="btn" aria-label={annuler} onClick={() => arreter('jeter')}><X className="i" aria-hidden="true" /><span className="hide-s">{annuler}</span></button>
      <button type="button" className="btn btn-y" onClick={() => arreter('envoyer')}><Send className="i" aria-hidden="true" />{isPt ? 'Parar e enviar' : 'Arrêter et envoyer'}</button>
    </div>
  )
}
const RESTE_DE_LA_LIGNE = { flex: 1, alignSelf: 'center' } as const
/** Au téléphone, « Arrêter et envoyer » ne tient pas à côté du reste. */
const AU_BESOIN_A_LA_LIGNE = { flexWrap: 'wrap' } as const
