import type { ReactNode } from 'react'
import { CalendarX2, FileText, Mic } from 'lucide-react'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import type { ChatMessage } from '@/lib/types'
import { classes, COUPER } from '../commun/classes'
import { jourMoisAnnee, POINT } from '../commun/formats'
import { Photo, TexteDuMessage } from './Bulle'
import { lireInstant, quand } from './dates'

export interface AutourDuRendezVous {
  maintenant: Date
  agrandir: (url: string, titre: string) => void
  /** Bloque dans l'agenda les jours du devis signé ; absent si ce compte ne le peut pas. */
  bloquerAgenda?: (message: ChatMessage) => void
  /** Message dont le blocage est en cours. */
  enBlocage: string | null
  isPt: boolean
}

type BulleProps = AutourDuRendezVous & { message: ChatMessage }

const DOCUMENTS = new Set(['photo', 'devis_sent', 'devis_signed'])

/** Un message d'un rendez-vous : texte, réponse automatique, photo, message vocal, devis envoyé ou signé. */
export function BulleRendezVous({ message, ...autour }: Readonly<BulleProps>) {
  const { maintenant, isPt } = autour
  const { type = 'text', sender_role: role, sender_name: nom, created_at: date } = message
  const aMoi = role === 'artisan'
  const instant = lireInstant(date)
  const client = nom || (isPt ? 'Cliente' : 'Client')
  const auteur = type === 'auto_reply' ? automatique(isPt) : client
  return (
    <div className={classes('msg', aMoi && 'eu', DOCUMENTS.has(type) && 'mg-x')} style={COUPER}>
      <Contenu message={message} {...autour} />
      <small>{[(!aMoi || type === 'auto_reply') && auteur, instant && quand(instant, maintenant, isPt)].filter(Boolean).join(POINT)}</small>
    </div>
  )
}

const automatique = (isPt: boolean): string => (isPt ? 'Resposta automática' : 'Réponse automatique')

function Contenu({ message, ...autour }: Readonly<BulleProps>) {
  const { type, attachment_url: adresse, metadata, content } = message
  const { agrandir, isPt } = autour
  if (type === 'photo' && adresse) return <Photo url={adresse} legende={content ?? ''} agrandir={agrandir} isPt={isPt} />
  if (type === 'voice' && adresse) return <Vocal adresse={adresse} isPt={isPt} />
  if (type === 'devis_sent' && metadata) return <Devis metadata={metadata} signe={metadata.signed === true} isPt={isPt} />
  if (type === 'devis_signed' && metadata) return <Devis metadata={metadata} signe isPt={isPt}><Blocage message={message} {...autour} /></Devis>
  return <TexteDuMessage texte={content ?? ''} />
}

/** Le lecteur du navigateur est plus large que la bulle d'un petit téléphone. */
const DANS_LA_BULLE = { display: 'block', maxWidth: '100%', marginTop: 6 } as const
const ICONE_DU_TEXTE = { display: 'inline-block', width: 13, height: 13, verticalAlign: '-2px' } as const

function Vocal({ adresse, isPt }: Readonly<{ adresse: string; isPt: boolean }>) {
  const nom = isPt ? 'Mensagem de voz' : 'Message vocal'
  return (
    <>
      <Mic className="i" aria-hidden="true" style={ICONE_DU_TEXTE} /> {nom}
      {/* Piste vide : un message dicté n'a pas de sous-titres. */}
      <audio controls src={adresse} aria-label={nom} style={DANS_LA_BULLE}><track kind="captions" /></audio>
    </>
  )
}

const texteDe = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '')

function Devis({ metadata, signe, isPt, children }: Readonly<{ metadata: Record<string, unknown>; signe: boolean; isPt: boolean; children?: ReactNode }>) {
  const envoye = isPt ? 'Orçamento enviado' : 'Devis envoyé'
  const accepte = isPt ? 'Orçamento assinado' : 'Devis signé'
  const signature = [
    texteDe(metadata.signer_name) && `${isPt ? 'Assinado por' : 'Signé par'} ${texteDe(metadata.signer_name)}`,
    leJour(metadata.signed_at),
  ].filter(Boolean).join(POINT)
  return (
    <>
      <div className="mg-doc">
        <span className="mg-di"><FileText className="i" aria-hidden="true" /></span>
        <span>
          <small>{signe ? accepte : envoye}</small>
          <b>{texteDe(metadata.docNumber)}</b>
          <em>{texteDe(metadata.totalStr)}</em>
          {metadata.docTitle ? <small>{texteDe(metadata.docTitle)}</small> : null}
          <small>{signe ? signature : attendu(isPt)}</small>
        </span>
      </div>
      {children}
    </>
  )
}

const attendu = (isPt: boolean): string => (isPt ? 'A aguardar a assinatura do cliente' : 'En attente de la signature du client')
const leJour = (valeur: unknown): string => {
  const instant = lireInstant(valeur)
  return instant ? jourMoisAnnee(instant) : ''
}

const SOUS_LA_CARTE = { marginTop: 8 } as const

function Blocage({ message, bloquerAgenda, enBlocage, isPt }: Readonly<BulleProps>) {
  const jour = texteDe(message.metadata?.prestationDate).slice(0, 10)
  if (!dateValide(jour) || !bloquerAgenda) return null
  const bloquer = isPt ? 'Bloquear a agenda' : "Bloquer l'agenda"
  const enCours = isPt ? 'A bloquear…' : 'Blocage…'
  return (
    <button type="button" className="btn btn-sm" style={SOUS_LA_CARTE} disabled={enBlocage !== null} onClick={() => bloquerAgenda(message)}>
      <CalendarX2 className="i" aria-hidden="true" />{enBlocage === message.id ? enCours : `${bloquer}${POINT}${jourMoisAnnee(dateDeCle(jour))}`}
    </button>
  )
}
