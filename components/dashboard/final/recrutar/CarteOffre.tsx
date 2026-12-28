'use client'

import { Clock, Eye, Flame, MapPin, ShieldCheck, Users } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { estVisible, type OffreLue } from '@/lib/marches/offres-publiees'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, jourMoisAnnee } from '../commun/formats'
import { budgetEnMots, CERTIFICATIONS, dire, nomDeLUrgence, nomDuMetier, nomDuType, reperesDuMetier, STATUTS } from './textes'

/** Une annonce de la société. */
export function CarteOffre({ offre, voir }: Readonly<{ offre: OffreLue; voir: () => void }>) {
  const isPt = useLocale() === 'pt'
  const { titre, metier, type, ville, codePostal, urgence, exigences, statut, recues } = offre
  const lieu = [ville || ABSENT, codePostal].filter(Boolean).join(' · ')
  const presse = nomDeLUrgence(urgence, isPt)
  return (
    <article className="card rc-c">
      <div className="rc-h">
        <Tuile {...reperesDuMetier(metier)} />
        <span className="rc-ht"><b>{nomDuMetier(metier, isPt)}</b><small>{nomDuType(type, isPt)}</small></span>
        {statut && <Statut ton={STATUTS[statut].ton}>{dire(STATUTS[statut].nom, isPt)}</Statut>}
      </div>
      <h3 style={couperUnMotLong(titre)}>{titre || ABSENT}</h3>
      <p className="bo-m" style={couperUnMotLong(lieu)}>
        <MapPin className="i" aria-hidden="true" />{lieu}
        {presse && <span className="rc-urg"><Flame className="i" aria-hidden="true" />{presse}</span>}
      </p>
      <Reperes offre={offre} isPt={isPt} />
      <div className="rc-cnt">
        <span><Users className="i" aria-hidden="true" />{compte(recues, isPt ? 'candidatura' : 'candidature', isPt ? 'candidaturas' : 'candidatures', isPt)}</span>
        <JoursRestants offre={offre} isPt={isPt} />
      </div>
      {exigences.length > 0 && <p className="rc-req"><ShieldCheck className="i" aria-hidden="true" />{exigences.map((nom) => dire(CERTIFICATIONS[nom].nom, isPt)).join(' · ')}</p>}
      {estVisible(offre) && <p className="cap">{isPt ? 'Visível na Bolsa de oportunidades' : "Visible dans la Bourse d'opportunités"}</p>}
      <div className="bo-a">
        <button type="button" className="btn" onClick={voir}><Eye className="i" aria-hidden="true" />{isPt ? 'Ver candidaturas' : 'Voir les candidatures'} ({recues})</button>
      </div>
    </article>
  )
}

function Reperes({ offre, isPt }: Readonly<{ offre: OffreLue; isPt: boolean }>) {
  const { debut, duree } = offre
  return (
    <div className="bo-f">
      <span><small>{isPt ? 'Início' : 'Début'}</small><b>{debut ? jourMoisAnnee(dateDeCle(debut)) : ABSENT}</b></span>
      <span><small>{isPt ? 'Duração' : 'Durée'}</small><b style={couperUnMotLong(duree)}>{duree || ABSENT}</b></span>
      <span><small>{isPt ? 'Orçamento' : 'Budget'}</small><b>{budgetEnMots(offre, isPt)}</b></span>
    </div>
  )
}

/** Rouge à deux jours ou moins, orange à cinq. */
function couleurDuDelai(jours: number): string | undefined {
  if (jours < 0) return 'mute'
  if (jours <= 2) return 'bad'
  return jours <= 5 ? 'warn' : undefined
}

function JoursRestants({ offre: { jours }, isPt }: Readonly<{ offre: OffreLue; isPt: boolean }>) {
  if (jours === null) return null
  const depasse = isPt ? 'Prazo terminado' : 'Délai dépassé'
  const reste = compte(jours, isPt ? 'dia restante' : 'jour restant', isPt ? 'dias restantes' : 'jours restants', isPt)
  return <span className={couleurDuDelai(jours)}><Clock className="i" aria-hidden="true" />{jours < 0 ? depasse : reste}</span>
}
