'use client'

import { useId } from 'react'
import { CalendarClock, CalendarDays, Timer } from 'lucide-react'
import type { RentabiliteDesObras } from '@/hooks/dashboard/useRentabiliteObras'
import { dateDeCle } from '@/lib/agenda/dates'
import { joursOuvresEntre, JOURS_SEMAINE, libelleJoursTravail, lireJoursTravail, NOMS_JOURS, NOMS_JOURS_COURTS, semaineParDefaut } from '@/lib/btp/calendrier-obra'
import { jourValide } from '@/lib/btp/equipe-par-jour'
import type { SaisieChantier } from '@/lib/btp/saisie-chantier'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { INSECABLE, jourCourt, jourMoisAnnee } from '../commun/formats'
import type { FenetreProps } from './FenetresDesChantiers'
import { semaineEnMots } from './lignes'

interface PeriodeProps extends Pick<FenetreProps, 'fiche'> { ouvreDe: RentabiliteDesObras['ouvreDeLaFiche'] }

/** Quand le chantier travaille : ses jours de la semaine, son début, sa fin et sa durée. */
export function PeriodeDuChantier({ fiche, ouvreDe }: Readonly<PeriodeProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const id = useId()
  const { saisie } = fiche
  const { semaine } = lireJoursTravail(saisie.joursTravail)
  const ouvres = semaineParDefaut(saisie.joursTravail)
  const duree = joursOuvresEntre(saisie.dateDebut, saisie.dateFin, ouvreDe(saisie))
  const [dureePt, dureeFr] = ouvres ? ['Duração (dias úteis)', 'Durée (jours ouvrés)'] : ['Duração (dias de trabalho)', 'Durée (jours de travail)']
  return (
    <>
      <div className="fld">
        <span className="lbl jn-h" id={id}><Tuile icone={CalendarDays} teinte="b" />{isPt ? 'Dias de trabalho da obra' : 'Jours de travail du chantier'}</span>
        <div className="ob-dias" role="group" aria-labelledby={id}>
          {JOURS_SEMAINE.map((jour) => {
            const coche = semaine.includes(jour)
            return (
              <label key={jour} className="ob-dck" title={NOMS_JOURS[langue][jour]}>
                {/* Le dernier jour coché reste : un chantier travaille au moins un jour par semaine. */}
                <input type="checkbox" aria-label={NOMS_JOURS[langue][jour]} checked={coche} disabled={coche && semaine.length === 1} onChange={() => fiche.basculerJour(jour)} />
                <span>{NOMS_JOURS_COURTS[langue][jour]}</span>
              </label>
            )
          })}
        </div>
        <small className="cap">{isPt ? 'Sábado e domingo podem ser acrescentados agora ou mais tarde.' : 'Le samedi et le dimanche peuvent être ajoutés maintenant ou plus tard.'}</small>
      </div>
      <div className="oc-g3">
        <Champ libelle={isPt ? 'Data de início' : 'Date de début'} icone={CalendarDays} couleur="b" type="date" value={saisie.dateDebut} onChange={(e) => fiche.changerDebut(e.target.value)} />
        <Champ
          libelle={isPt ? dureePt : dureeFr} icone={Timer} couleur="b" type="number" min="1" step="1" inputMode="numeric" disabled={!jourValide(saisie.dateDebut)}
          value={fiche.dureeSaisie ?? (duree > 0 ? String(duree) : '')} onChange={(e) => fiche.changerDuree(e.target.value)} onBlur={fiche.finirDuree}
        />
        <Champ libelle={isPt ? 'Data de fim' : 'Date de fin'} icone={CalendarClock} couleur="a" type="date" value={saisie.dateFin} onChange={(e) => fiche.changerFin(e.target.value)} />
      </div>
      <p className="cap ob-durt" role="status">
        {isPt ? 'Duração: ' : `Durée${INSECABLE}: `}{dureeEnMots(saisie, `${libelleJoursTravail(duree, ouvres, isPt)} · ${semaineEnMots(semaine, isPt)}`, isPt)}
      </p>
    </>
  )
}

/** « 40 jours ouvrés · Lun à ven · fin le Ven 15/01/2027 », ou la date à corriger. */
function dureeEnMots({ dateDebut, dateFin }: SaisieChantier, jours: string, isPt: boolean): string {
  if (!jourValide(dateDebut)) return isPt ? 'indique primeiro a data de início' : "indiquez d'abord la date de début"
  if (!jourValide(dateFin)) return isPt ? 'indique os dias ou a data de fim' : 'indiquez les jours ou la date de fin'
  if (dateFin < dateDebut) return isPt ? 'a data de fim é anterior à data de início' : 'la date de fin est avant la date de début'
  const fin = dateDeCle(dateFin)
  return `${jours} · ${isPt ? 'fim a' : 'fin le'} ${jourCourt(fin, isPt)} ${jourMoisAnnee(fin)}`
}
