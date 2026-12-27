import { Flag, HardHat } from 'lucide-react'
import { nomCourt } from '../commun/formats'
import { titreDeLAbsence } from './bulles'
import type { ElementChantier } from './lignes'
import { BoutonABulle } from './Ouvrable'
import type { DonneesAgenda } from './useDonneesAgenda'

/** Bulle de l'écran, ouverte depuis n'importe quel élément du calendrier. */
export interface BullesDeLEcran {
  ouverte: string | undefined
  ouvrir: (cle: string, ancre: HTMLElement, options?: { depart?: number; pointe?: number }) => void
}

export interface GrilleProps {
  donnees: DonneesAgenda
  bulles: BullesDeLEcran
  /** Crée un rendez-vous ce jour-là, à cette heure ; absent si ce compte ne peut pas. */
  creer?: (jour: string, heure: string | null) => void
  ouvrirLeJour: (jour: string) => void
}

interface JalonDuJourProps {
  element: ElementChantier
  classe: 'ag-ob' | 'agm-o'
  /** Dans une case du mois : son rang parmi ce que montre la bulle du jour. */
  rang?: number
  donnees: DonneesAgenda
  bulles: BullesDeLEcran
}

/** Début ou fin d'un chantier, au-dessus des rendez-vous du jour. */
export function JalonDuJour({ element, classe, rang, donnees, bulles }: Readonly<JalonDuJourProps>) {
  const { isPt, chantierDe } = donnees
  const { cle, genre, jalon } = element
  const debute = genre === 'debut_chantier'
  const Icone = debute ? HardHat : Flag
  const moment = debute ? { pt: 'Início', fr: 'Début' } : { pt: 'Fim', fr: 'Fin' }
  const morceaux = [isPt ? moment.pt : moment.fr, chantierDe(jalon.chantierId)?.numero, jalon.client || nomCourt(jalon.titre)]
  return (
    <BoutonABulle
      balise={classe === 'ag-ob' ? 'small' : 'span'} className={classe} title={jalon.titre} data-rang={rang}
      ouverte={bulles.ouverte === cle} ouvrir={(ancre) => bulles.ouvrir(cle, ancre)}
    >
      <Icone className="i" aria-hidden="true" />{morceaux.filter(Boolean).join(' · ')}
    </BoutonABulle>
  )
}

/** Bandeau d'une journée d'absence ; il s'ouvre sur sa période. */
export function AbsenceDuJour({ jour, donnees, bulles }: Readonly<{ jour: string; donnees: DonneesAgenda; bulles: BullesDeLEcran }>) {
  const absence = donnees.absenceDe(jour)
  if (!absence) return null
  const cle = `absence:${jour}`
  const { motif, description } = absence
  return (
    <BoutonABulle balise="span" className="ag-au" ouverte={bulles.ouverte === cle} ouvrir={(ancre) => bulles.ouvrir(cle, ancre)}>
      {[titreDeLAbsence(absence, donnees.isPt), motif && description].filter(Boolean).join(' · ')}
    </BoutonABulle>
  )
}
