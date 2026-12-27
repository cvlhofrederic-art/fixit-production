import type { ReactNode } from 'react'
import { Camera, Check, CheckCheck, ClipboardList, FileText, ReceiptText, type LucideIcon } from 'lucide-react'
import type { Message } from '@/hooks/dashboard/useMessagerie'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { coteDuMessage, libelleDocumentPro, lireDocumentPro, type DocumentPro, type TypeDocumentPro } from '@/lib/messagerie-pro'
import { classes, COUPER } from '../commun/classes'
import { euros, jourMoisAnnee, POINT } from '../commun/formats'
import { useImageDePhoto } from '../commun/useImageDePhoto'
import { devisSigne, texteAutomatique } from './apercu'
import { CarteOrdre } from './CarteOrdre'
import { lireInstant, quand } from './dates'
import type { GestesDesOrdres } from './morceaux'
import type { Ordre } from './ordre'

export interface AutourDuFil {
  /** Compte de la société : ses messages sont à droite. */
  compte: string
  contact: string
  gestes: GestesDesOrdres
  lectureSeule: boolean
  maintenant: Date
  agrandir: (url: string, titre: string) => void
  /** Ouvre le rendez-vous d'où vient une photo ou un message vocal ; absent si ce compte ne l'ouvre pas. */
  voirRendezVous?: (id: string) => void
  isPt: boolean
}

interface BulleProps extends AutourDuFil {
  message: Message
  /** Ordre de service que porte ce message, ou dont il parle. */
  ordre: Ordre | undefined
}

export function Bulle({ message, ordre, ...autour }: Readonly<BulleProps>) {
  const { compte, contact, maintenant, isPt } = autour
  const { type, created_at: date, metadata, read: lu } = message
  if (type === 'system') return <p className="cap" style={AU_MILIEU}>{texteAutomatique(message, ordre, isPt)}</p>
  const instant = lireInstant(date)
  const moment = instant ? quand(instant, maintenant, isPt) : ''
  if (ordre) return <div className="msg mg-x os-m"><CarteOrdre ordre={ordre} dansLeFil {...autour} /><small>{moment}</small></div>
  const aMoi = coteDuMessage(message, compte) === 'artisan'
  const document = lireDocumentPro(metadata)
  return (
    <div className={classes('msg', aMoi && 'eu', (document !== null || type === 'photo') && 'mg-x')} style={COUPER}>
      <Contenu message={message} document={document} {...autour} />
      <small>{aMoi ? moment : [contact, moment].filter(Boolean).join(POINT)}{aMoi && <Accuse lu={lu} isPt={isPt} />}</small>
    </div>
  )
}

/** Un avis du logiciel n'est d'aucun côté. */
const AU_MILIEU = { textAlign: 'center' } as const

function Accuse({ lu, isPt }: Readonly<{ lu: boolean; isPt: boolean }>) {
  const Icone = lu ? CheckCheck : Check
  const envoye = isPt ? 'Enviada' : 'Envoyé'
  const vu = isPt ? 'Lida' : 'Lu'
  return <>{' '}<Icone className="i" role="img" aria-label={lu ? vu : envoye} style={ACCUSE} /></>
}
const ACCUSE = { display: 'inline-block', width: 13, height: 13, verticalAlign: '-2px' } as const

function Contenu({ message, document, compte, agrandir, voirRendezVous, isPt }: Readonly<AutourDuFil & { message: Message; document: DocumentPro | null }>) {
  const { type, metadata } = message
  const texte = message.content ?? ''
  const rendezVous = typeof metadata?.booking_id === 'string' ? metadata.booking_id : undefined
  const versLeRendezVous = rendezVous && voirRendezVous && (
    <button type="button" className="link" onClick={() => voirRendezVous(rendezVous)}>{isPt ? 'Abrir as mensagens da marcação' : 'Ouvrir les messages du rendez-vous'}</button>
  )
  if (document) return <CarteDocument document={document} isPt={isPt} />
  if (type === 'photo') return <Photo url={typeof metadata?.url === 'string' ? metadata.url : ''} legende={texte} recue={coteDuMessage(message, compte) !== 'artisan'} agrandir={agrandir} isPt={isPt}>{versLeRendezVous}</Photo>
  if (type === 'voice') return <>{isPt ? 'Mensagem de voz, a ouvir nas mensagens da marcação.' : 'Message vocal, à écouter dans les messages du rendez-vous.'} {versLeRendezVous}</>
  const signature = rendezVous ? devisSigne(texte, isPt) : ''
  return signature ? <>{signature}{versLeRendezVous && <><br />{versLeRendezVous}</>}</> : <TexteDuMessage texte={texte} />
}

/** Un message garde ses retours à la ligne. */
export const TexteDuMessage = ({ texte }: Readonly<{ texte: string }>) => (
  <>{texte.split('\n').map((ligne, i) => <span key={`${i}-${ligne}`}>{i > 0 && <br />}{ligne}</span>)}</>
)

/** Légende que le serveur pose sur une photo sans texte. */
const SANS_LEGENDE = new Set(['', 'Photo', 'Foto', 'Fotografia'])

interface PhotoProps {
  url: string
  legende: string
  /** Vient du contact. */
  recue?: boolean
  agrandir: AutourDuFil['agrandir']
  isPt: boolean
  children?: ReactNode
}

export function Photo({ url, legende, recue = false, agrandir, isPt, children }: Readonly<PhotoProps>) {
  const nom = isPt ? 'Fotografia' : 'Photo'
  const propre = legende.replace(/^📷 ?/u, '').trim()
  const titre = SANS_LEGENDE.has(propre) ? nom : propre
  const { cadre, contenu } = useImageDePhoto(url || undefined, titre)
  if (!url) {
    const arrivee = isPt ? ' recebida' : ' reçue'
    return (
      <>
        <Camera className="i" aria-hidden="true" style={ACCUSE} /> {nom}{recue && arrivee}{titre !== nom && `${POINT}${titre}`}{children && <><br />{children}</>}
      </>
    )
  }
  return (
    <>
      <button type="button" className={`mg-foto fo-img ${cadre}`} aria-label={`${isPt ? 'Ampliar' : 'Agrandir'}${POINT}${titre}`} onClick={() => agrandir(url, titre)}>{contenu}</button>
      {titre !== nom && <small className="mg-cap">{titre}</small>}
    </>
  )
}

const ICONES: Readonly<Record<TypeDocumentPro, LucideIcon>> = { facture: ReceiptText, devis: FileText, rapport: ClipboardList }

function CarteDocument({ document: { type, reference, montant_ttc: montant, description, date }, isPt }: Readonly<{ document: DocumentPro; isPt: boolean }>) {
  const Icone = ICONES[type]
  const langue = isPt ? 'pt' : 'fr'
  return (
    <div className="mg-doc">
      <span className="mg-di"><Icone className="i" aria-hidden="true" /></span>
      <span>
        <small>{libelleDocumentPro(type, langue)}</small>
        <b>{reference}</b>
        {montant !== undefined && <em>{euros(montant)} {isPt ? 'c/ IVA' : 'TTC'}</em>}
        <small>{description}</small>
        <small>{dateValide(date) && jourMoisAnnee(dateDeCle(date))}</small>
      </span>
    </div>
  )
}
