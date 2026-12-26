import { BadgeCheck, CalendarDays, Clock, TriangleAlert, Users } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { ajouterJours } from '@/lib/btp/agenda-regles'
import { NOTE_DOUBLON } from '@/lib/btp/pointage-regles'
import {
  aRegulariser, dernierJourPointe, entre, heuresDe, heuresParChantier, heuresParJour, journeesDu, periodeLue, type PointageSuivi,
} from '@/lib/btp/pointages-indicateurs'
import { ABSENT, accorder, compte, jourCourt, jourMois, jourMoisAnnee, POINT, rangDansLaSemaine } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent } from '../commun/manque'
import { heuresEcrites, jourAbrege } from './lignes'
import type { SuiviDesHeures } from './useSuiviDesHeures'

interface IndicateursProps {
  suivi: SuiviDesHeures
  isPt: boolean
}

/** Les quatre chiffres du gérant. Aucun sans pointage ; un tiret quand la liste n'est pas lue, ou pas en entier. */
export default function Indicateurs({ suivi, isPt }: Readonly<IndicateursProps>) {
  if (suivi.lue && suivi.pointages.length === 0) return null
  const ouAbsent = (calcul: (suivi: SuiviDesHeures, isPt: boolean) => Chiffres): Chiffres => (suivi.lue ? calcul(suivi, isPt) : indicateurAbsent('non lue', isPt))
  const regularisations = ouAbsent(aRegler)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Users} ton="ok" libelle={titreDesPresents(suivi, isPt)} {...ouAbsent(presents)} />
      <Indicateur icone={Clock} libelle={isPt ? 'Esta semana' : 'Cette semaine'} {...ouAbsent(semaine)} />
      <Indicateur icone={CalendarDays} ton="info" libelle={isPt ? 'Este mês' : 'Ce mois-ci'} {...ouAbsent(mois)} />
      <Indicateur icone={regularisations.ton === 'warn' ? TriangleAlert : BadgeCheck} libelle={isPt ? 'Por regularizar' : 'À régulariser'} {...regularisations} />
    </RangeeIndicateurs>
  )
}

const sansPointage = (isPt: boolean) => (isPt ? 'sem registo' : 'aucun pointage')
const enChantiers = (n: number, isPt: boolean): string => (isPt ? `em ${compte(n, 'obra', 'obras', true)}` : `sur ${compte(n, 'chantier', 'chantiers', false)}`)

function titreDesPresents({ pointages, aujourdhui }: SuiviDesHeures, isPt: boolean): string {
  const jour = dernierJourPointe(pointages, aujourdhui)
  if (!jour || jour === aujourdhui) return isPt ? 'Presentes hoje' : "Présents aujourd'hui"
  return `${isPt ? 'Presentes a' : 'Présents le'} ${jourMois(dateDeCle(jour))}`
}

/** Personnes pointées le dernier jour, sur les ouvriers et chefs de chantier en activité. Un conducteur qui pointe s'y ajoute. */
export function presents(suivi: SuiviDesHeures, isPt: boolean): Chiffres {
  const { pointages, personnes, aujourdhui, depuis, chantierDe } = suivi
  const jour = dernierJourPointe(pointages, aujourdhui)
  if (!jour) return { valeur: ABSENT, absent: true, legende: sansPointage(isPt) }
  if (!periodeLue(jour, depuis)) return indicateurAbsent('incomplète', isPt)
  const journees = journeesDu(pointages, jour, (pointage) => chantierDe(pointage).libelle)
  const la = new Set(journees.map(({ personne }) => personne))
  const absents = estManque(personnes) ? [] : personnes.filter(({ id, attendue }) => attendue && !la.has(id.toLowerCase()))
  const surPlace = new Set(journees.flatMap((journee) => journee.pointages.map((pointage) => chantierDe(pointage).libelle)))
  return {
    valeur: journees.length,
    complement: !estManque(personnes) && <small className="kpi-de">{`/${journees.length + absents.length}`}</small>,
    legende: enChantiers(surPlace.size, isPt),
    graphique: {
      type: 'pastilles',
      elements: [
        ...journees.map(({ nom, pointages: siens }) => ({
          couleur: 'g', bulle: <><b>{nom || ABSENT}</b>{POINT}{[...new Set(siens.map((pointage) => chantierDe(pointage).libelle))].join(', ')}</>,
        })),
        ...absents.map(({ nom }) => ({ couleur: 'n', bulle: <><b>{nom}</b>{POINT}{isPt ? 'sem registo' : 'non pointé'}</> })),
      ],
    },
  }
}

export function semaine({ pointages, aujourdhui, lundi, dimanche, depuis }: SuiviDesHeures, isPt: boolean): Chiffres {
  if (!periodeLue(lundi, depuis)) return indicateurAbsent('incomplète', isPt)
  const lundiPasse = ajouterJours(lundi, -7)
  const heures = heuresParJour(pointages, lundi)
  const passee = heuresEcrites(heuresDe(entre(pointages, lundiPasse, ajouterJours(lundi, -1))))
  const dernier = dernierJourPointe(pointages, aujourdhui)
  const semainePassee = isPt ? `${passee} na semana passada` : `${passee} la semaine passée`
  const passeeInconnue = isPt ? 'semana passada: lista incompleta' : 'semaine passée : liste incomplète'
  return {
    valeur: heuresEcrites(heuresDe(entre(pointages, lundi, dimanche))),
    legende: periodeLue(lundiPasse, depuis) ? semainePassee : passeeInconnue,
    graphique: {
      type: 'barres', valeurs: heures, enCours: rangDansLaSemaine(dateDeCle(dernier && dernier >= lundi ? dernier : aujourdhui)),
      bulle: (rang) => <>{jourAbrege(ajouterJours(lundi, rang), isPt)}{POINT}<b>{heuresEcrites(heures[rang])}</b></>,
    },
  }
}

/** Pointages du mois en cours ; sa première date dit s'ils sont tous lus. */
export function pointagesDuMois({ pointages, aujourdhui }: Pick<SuiviDesHeures, 'pointages' | 'aujourdhui'>): { debut: string; duMois: PointageSuivi[] } {
  const debut = `${aujourdhui.slice(0, 8)}01`
  return { debut, duMois: entre(pointages, debut, `${aujourdhui.slice(0, 8)}31`) }
}

export function mois(suivi: SuiviDesHeures, isPt: boolean): Chiffres {
  const { debut, duMois } = pointagesDuMois(suivi)
  if (!periodeLue(debut, suivi.depuis)) return indicateurAbsent('incomplète', isPt)
  const parts = heuresParChantier(duMois)
  return {
    valeur: heuresEcrites(heuresDe(duMois)),
    legende: enChantiers(parts.length, isPt),
    graphique: {
      type: 'parts',
      elements: parts.map(({ exemple, heures }) => {
        const { libelle, couleur } = suivi.chantierDe(exemple)
        return { valeur: heures, teinte: couleur, bulle: <><b>{libelle}</b>{POINT}{heuresEcrites(heures)}</> }
      }),
    },
  }
}

/** Sorties oubliées et doublons. D'une liste coupée, seuls les jours lus en entier comptent, et la légende le dit. */
export function aRegler(suivi: SuiviDesHeures, isPt: boolean): Chiffres {
  const { pointages, aujourdhui, depuis } = suivi
  const lus = pointages.filter(({ date }) => periodeLue(date, depuis))
  const reprises = aRegulariser(lus, aujourdhui)
  const combien = reprises.length
  const toutes = isPt ? 'todas as saídas registadas' : 'toutes les sorties sont pointées'
  const lesquelles = combien > 0 ? ceQuiManque(reprises, isPt) : toutes
  return {
    ton: combien > 0 ? 'warn' : 'ok', valeur: combien,
    legende: depuis ? surLaPeriodeLue(combien, ajouterJours(depuis, 1), isPt) : lesquelles,
    graphique: periodeLue(suivi.lundi, depuis) ? { type: 'cases', elements: casesDeLaSemaine(suivi, isPt) } : null,
  }
}

/** Sans date, « 0 » vaudrait pour toute l'histoire de la société. */
function surLaPeriodeLue(combien: number, debut: string, isPt: boolean): string {
  const date = `${isPt ? 'desde' : 'depuis le'} ${jourMoisAnnee(dateDeCle(debut))}`
  const aucune = isPt ? 'nenhum' : 'aucun'
  return combien > 0 ? date : `${aucune} ${date}`
}

function ceQuiManque(reprises: readonly PointageSuivi[], isPt: boolean): string {
  if (reprises.some(({ notes }) => notes.includes(NOTE_DOUBLON))) return isPt ? 'saídas ou duplicados por rever' : 'sorties ou doublons à revoir'
  return isPt ? accorder(reprises.length, 'saída não registada', 'saídas não registadas', true) : accorder(reprises.length, 'sortie non pointée', 'sorties non pointées', false)
}

function casesDeLaSemaine({ pointages, aujourdhui, lundi }: SuiviDesHeures, isPt: boolean) {
  return Array.from({ length: 7 }, (_, rang) => {
    const jour = ajouterJours(lundi, rang)
    const duJour = pointages.filter(({ date }) => date === jour)
    const nom = jourAbrege(jour, isPt)
    const texte = jourCourt(dateDeCle(jour), isPt)[0]
    const combien = aRegulariser(duJour, aujourdhui).length
    if (combien > 0) return { texte, couleur: 'a', bulle: <>{nom}{POINT}<b>{combien}</b> {isPt ? 'por regularizar' : 'à régulariser'}</> }
    if (duJour.length === 0) return { texte, bulle: <>{nom}{POINT}{sansPointage(isPt)}</> }
    const ouverts = duJour.filter(({ depart }) => !depart).length
    const complet = isPt ? 'completo' : 'complet'
    return { texte, couleur: 'g', bulle: <>{nom}{POINT}{ouverts > 0 ? <><b>{ouverts}</b> {isPt ? 'em curso' : 'en cours'}</> : complet}</> }
  })
}
