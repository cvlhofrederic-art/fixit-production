import type { ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { Echeance } from '../commun/Etiquettes'
import { ABSENT, nomDuMois, POINT } from '../commun/formats'
import type { Chiffres } from '../commun/Indicateurs'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { montant, tvaInconnue } from './mots'
import { moisDeLaPeriode, type PeriodeChoisie } from './periode'

/** Infobulle « **HT** · 1 000 € » d'une part ou d'une barre : le nom ressort. */
export const bulleDe = (nom: string, valeur: number): ReactNode => <><b>{nom}</b>{POINT}<span>{montant(valeur)}</span></>
/** Infobulle d'un repère connu, un mois ou un taux : c'est le montant qui ressort. */
export const bulleDuRepere = (repere: string, valeur: number): ReactNode => <>{repere}{POINT}<b>{montant(valeur)}</b></>

/** Douze barres, celles de la période en avant. */
export const barresDeLAnnee = (valeurs: readonly number[], periode: PeriodeChoisie, isPt: boolean): DonneesMiniGraphique => ({
  type: 'barres', valeurs, enCours: moisDeLaPeriode(periode),
  bulle: (rang) => bulleDuRepere(nomDuMois(new Date(periode.annee, rang, 1), isPt), valeurs[rang]),
})

/** Un indicateur qui a besoin de la TVA de toutes les factures, quand celle de quelques-unes est inconnue. */
export const sansTvaConnue = (factures: number, isPt: boolean): Chiffres => ({ valeur: ABSENT, absent: true, legende: tvaInconnue(factures, isPt) })

/** « Encore 3 jours », sur la couleur de son urgence. */
export function JoursRestants({ jours }: Readonly<{ jours: number }>) {
  const isPt = useLocale() === 'pt'
  const enMots = () => {
    if (jours === 0) return isPt ? 'Hoje' : "Aujourd'hui"
    if (isPt) return jours === 1 ? 'Falta 1 dia' : `Faltam ${jours} dias`
    return `Encore ${jours} jour${jours === 1 ? '' : 's'}`
  }
  return <Echeance jours={jours}>{enMots()}</Echeance>
}
