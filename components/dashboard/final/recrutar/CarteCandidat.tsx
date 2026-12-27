'use client'

import type { ReactNode } from 'react'
import { Check, Euro, Phone, ShieldCheck, Star, Timer, X, type LucideIcon } from 'lucide-react'
import type { CandidatLu } from '@/lib/marches/offres-publiees'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Statut, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, nombre } from '../commun/formats'
import { CERTIFICATIONS, dire, nomDuCandidat, REPONSES } from './textes'

export interface CarteCandidatProps {
  candidat: CandidatLu
  /** Celui de sa fiche publique. */
  telephone?: string
  /** Absents : ce compte ne répond pas, ou l'annonce ne s'attribue plus. */
  accepter?: () => void
  refuser?: (bouton: HTMLButtonElement) => void
  /** Une réponse à ce candidat est en route. */
  enCours: boolean
}

/** Une entreprise qui répond à l'annonce : ce qu'elle propose, et la réponse à lui faire. */
export function CarteCandidat({ candidat, telephone, accepter, refuser, enCours }: Readonly<CarteCandidatProps>) {
  const isPt = useLocale() === 'pt'
  const { ville, note, prix, materiaux, delai, description, statut } = candidat
  const nom = nomDuCandidat(candidat, isPt)
  const enAttente = statut === 'attente'
  const inclus = isPt ? 'materiais incluídos' : 'matériaux inclus'
  const nonInclus = isPt ? 'materiais não incluídos' : 'matériaux non inclus'
  return (
    <article className="card rc-cand">
      <div className="rc-ch">
        <Portrait nom={nom} photo={candidat.photo} />
        <span><b style={couperUnMotLong(nom)}>{nom}</b>{ville && <small style={couperUnMotLong(ville)}>{ville}</small>}</span>
        {note !== null && <span className="rc-nota"><Star className="i" aria-hidden="true" />{nombre(note, 1)}</span>}
      </div>
      <Etiquettes candidat={candidat} isPt={isPt} />
      <dl className="rc-dl rc-3 jn-dl">
        <Reponse icone={Euro} teinte="g" nom={isPt ? 'Preço' : 'Prix'}><b>{prix === null ? ABSENT : euros(prix)}</b> · {materiaux ? inclus : nonInclus}</Reponse>
        <Reponse icone={Timer} teinte="b" nom={isPt ? 'Prazo' : 'Délai'}><span style={couperUnMotLong(delai)}>{delai || ABSENT}</span></Reponse>
      </dl>
      {/* Les retours à la ligne du candidat sont gardés. */}
      {description && <p className="bo-d" style={{ ...COUPER, whiteSpace: 'pre-line' }}>{description}</p>}
      {((enAttente && refuser) || telephone) && (
        <div className="bo-a">
          {enAttente && accepter && <button type="button" className="btn btn-y" disabled={enCours} onClick={accepter}><Check className="i" aria-hidden="true" />{isPt ? 'Aceitar' : 'Accepter'}</button>}
          {enAttente && refuser && <button type="button" className="btn" disabled={enCours} onClick={(e) => refuser(e.currentTarget)}><X className="i" aria-hidden="true" />{isPt ? 'Recusar' : 'Refuser'}</button>}
          {telephone && <a className="btn" href={`tel:${telephone.replaceAll(/\s/g, '')}`}><Phone className="i" aria-hidden="true" />{isPt ? 'Contactar' : 'Contacter'}</a>}
        </div>
      )}
    </article>
  )
}

/** Photo de la fiche publique, sinon les initiales. */
function Portrait({ nom, photo }: Readonly<{ nom: string; photo: string }>) {
  if (!photo) return <Avatar nom={nom} className="rc-av" />
  const adresse = photo.replaceAll('"', '%22').replaceAll('\\', '%5C')
  return <span className="av rc-av" style={{ backgroundImage: `url("${adresse}")`, backgroundPosition: 'center', backgroundSize: 'cover' }} aria-hidden="true" />
}

function Etiquettes({ candidat: { certifications, statut }, isPt }: Readonly<{ candidat: CandidatLu; isPt: boolean }>) {
  const reponse = statut && statut !== 'attente' ? REPONSES[statut] : undefined
  if (certifications.length === 0 && !reponse) return null
  return (
    <div className="bo-pills">
      {certifications.map((nom) => <span key={nom} className={`bo-p tom tom-${CERTIFICATIONS[nom].teinte}`}><ShieldCheck className="i" aria-hidden="true" />{dire(CERTIFICATIONS[nom].nom, isPt)}</span>)}
      {reponse && <Statut ton={reponse.ton}>{dire(reponse.nom, isPt)}</Statut>}
    </div>
  )
}

function Reponse({ icone, teinte, nom, children }: Readonly<{ icone: LucideIcon; teinte: TeinteTuile; nom: string; children: ReactNode }>) {
  return <div><Tuile icone={icone} teinte={teinte} grande /><dt>{nom}</dt><dd>{children}</dd></div>
}
