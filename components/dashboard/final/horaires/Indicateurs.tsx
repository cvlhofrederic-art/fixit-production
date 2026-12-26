import { CalendarDays, Clock, ListChecks, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { lotOuvertCeJour, lotsCoches, minutesReservables, type JourDeReservation, type LotsParJour } from '@/lib/agenda/horaires'
import { ABSENT, compteInsecable, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { FAMILLES } from '../prestations/lignes'
import { heuresEcrites, jamaisReglee, jourAbrege, type Lot } from './lignes'

interface IndicateursProps {
  semaine: readonly JourDeReservation[]
  lots: readonly Lot[] | Manque
  parJour: LotsParJour
  /** Rendez-vous créés par Fixy confirmés tout de suite. */
  accepteAuto: boolean
  isPt: boolean
}

export default function Indicateurs({ semaine, lots, parJour, accepteAuto, isPt }: Readonly<IndicateursProps>) {
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={CalendarDays} ton="ok" libelle={isPt ? 'Dias abertos' : 'Jours ouverts'} {...joursOuverts(semaine, accepteAuto, isPt)} />
      <Indicateur icone={Clock} libelle={isPt ? 'Horas por semana' : 'Heures par semaine'} {...heuresParSemaine(semaine, isPt)} />
      <Indicateur icone={Sun} ton="warn" libelle={isPt ? 'Abertura' : 'Ouverture'} {...ouverture(semaine, isPt)} />
      <Indicateur icone={ListChecks} ton="info" libelle={isPt ? 'Lotes abertos' : 'Lots ouverts'} {...lotsOuverts(semaine, lots, parJour, isPt)} />
    </RangeeIndicateurs>
  )
}

const sur = (total: number) => <small className="kpi-de">{`/${total}`}</small>
const sansChiffre = (legende: string): Chiffres => ({ valeur: ABSENT, absent: true, legende })
const pasEncoreReglee = (isPt: boolean) => sansChiffre(isPt ? 'ainda por definir' : 'pas encore réglé')
const ferme = (isPt: boolean) => (isPt ? 'fechado' : 'fermé')
const ouvert = (isPt: boolean) => (isPt ? 'aberto' : 'ouvert')
const aucunJour = (isPt: boolean) => (isPt ? 'nenhum dia aberto' : 'aucun jour ouvert')
const aucuneHeure = (isPt: boolean) => (isPt ? 'nenhuma hora aberta' : 'aucune heure ouverte')
/** Jours où un client trouve un créneau : ouverts, avec une fin après le début. */
const joursReservables = (semaine: readonly JourDeReservation[]) => semaine.filter((jour) => minutesReservables(jour) > 0)

/** Même en automatique, une société valide elle-même les demandes de ses clients : l'indicateur ne dit pas l'inverse. */
function validation(accepteAuto: boolean, isPt: boolean): string {
  if (accepteAuto) return isPt ? 'pedidos sempre por validar' : 'demandes à valider avant intervention'
  return isPt ? 'validação manual' : 'validation manuelle'
}

export function joursOuverts(semaine: readonly JourDeReservation[], accepteAuto: boolean, isPt: boolean): Chiffres {
  if (jamaisReglee(semaine)) return pasEncoreReglee(isPt)
  const ouverts = semaine.filter(({ etat }) => etat === 'ouvert').length
  const bulle = ({ etat, debut, fin }: JourDeReservation): ReactNode => {
    if (etat === 'ouvert') return <b>{`${debut || ABSENT} · ${fin || ABSENT}`}</b>
    if (etat === 'fermé') return ferme(isPt)
    return isPt ? 'por definir' : 'pas encore réglé'
  }
  return {
    ton: ouverts > 0 ? 'ok' : 'warn', valeur: ouverts, complement: sur(7),
    legende: ouverts > 0 ? validation(accepteAuto, isPt) : aucunJour(isPt),
    graphique: {
      type: 'cases',
      elements: semaine.map((jour) => {
        const nom = jourAbrege(jour.jour, isPt)
        return { texte: nom[0], couleur: jour.etat === 'ouvert' ? 'g' : undefined, bulle: <>{nom}{POINT}{bulle(jour)}</> }
      }),
    },
  }
}

export function heuresParSemaine(semaine: readonly JourDeReservation[], isPt: boolean): Chiffres {
  if (jamaisReglee(semaine)) return pasEncoreReglee(isPt)
  const minutes = semaine.map(minutesReservables)
  return {
    valeur: heuresEcrites(minutes.reduce((total, duree) => total + duree, 0)), legende: isPt ? 'reserváveis pelos clientes' : 'réservables par les clients',
    graphique: {
      type: 'barres', valeurs: minutes.map((duree) => duree / 60),
      bulle: (i) => <>{jourAbrege(semaine[i].jour, isPt)}{POINT}<b>{heuresEcrites(minutes[i])}</b></>,
    },
  }
}

const TRANCHES = [8, 10, 12, 14, 16, 18]
const heurePleine = (heure: number): string => `${String(heure).padStart(2, '0')}:00`
const enJours = (combien: number, isPt: boolean): string => compteInsecable(combien, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)
const parOrdre = (a: string, b: string): number => a.localeCompare(b)

/** Première et dernière heure de la semaine. */
export function ouverture(semaine: readonly JourDeReservation[], isPt: boolean): Chiffres {
  if (jamaisReglee(semaine)) return pasEncoreReglee(isPt)
  const jours = joursReservables(semaine)
  if (jours.length === 0) return sansChiffre(aucuneHeure(isPt))
  const [debut] = jours.map((jour) => jour.debut).sort(parOrdre)
  const fin = jours.map((jour) => jour.fin).sort(parOrdre)[jours.length - 1]
  return {
    valeur: debut, legende: isPt ? `até às ${fin}` : `jusqu'à ${fin}`,
    graphique: {
      type: 'cases',
      elements: TRANCHES.map((heure) => {
        const [de, a] = [heurePleine(heure), heurePleine(heure + 2)]
        const ouverts = jours.filter((jour) => jour.debut < a && jour.fin > de).length
        return {
          texte: String(heure), couleur: ouverts ? 'a' : undefined,
          bulle: `${de} ${isPt ? 'às' : 'à'} ${a}${POINT}${ouverts > 0 ? enJours(ouverts, isPt) : ferme(isPt)}`,
        }
      }),
    },
  }
}

/** Au-delà, une part par lot serait trop fine : une part par famille de métier. */
const PARTS_LISIBLES = 16

/** Une part par lot : couleur de son métier s'il se réserve au moins un jour, grise sinon. */
const partParLot = (lots: readonly Lot[], ouverts: ReadonlySet<string>, isPt: boolean) => lots.map(({ id, nom }) => ({
  valeur: 1, couleur: ouverts.has(id) ? `${metierDe(nom).teinte}x` : 'd',
  bulle: <><b>{nom}</b>{POINT}{(ouverts.has(id) ? ouvert : ferme)(isPt)}</>,
}))

function partParFamille(lots: readonly Lot[], ouverts: ReadonlySet<string>, isPt: boolean) {
  const familles = new Map<keyof typeof FAMILLES, { teinte: string; ouverts: number; total: number }>()
  for (const { id, nom } of lots) {
    const { famille, teinte } = metierDe(nom)
    const compte = familles.get(famille) ?? { teinte, ouverts: 0, total: 0 }
    familles.set(famille, { teinte, ouverts: compte.ouverts + (ouverts.has(id) ? 1 : 0), total: compte.total + 1 })
  }
  return [...familles].map(([famille, compte]) => ({
    valeur: compte.total, couleur: compte.ouverts ? `${compte.teinte}x` : 'd',
    bulle: <><b>{FAMILLES[famille][isPt ? 'pt' : 'fr']}</b>{POINT}{`${compte.ouverts}/${compte.total}`}</>,
  }))
}

/** Lots qu'un client peut demander au moins un jour, comptés comme sur la page publique. */
export function lotsOuverts(semaine: readonly JourDeReservation[], lots: readonly Lot[] | Manque, parJour: LotsParJour, isPt: boolean): Chiffres {
  if (estManque(lots)) return indicateurAbsent(lots, isPt)
  if (lots.length === 0) return sansChiffre(isPt ? 'nenhum lote ativo' : 'aucun lot actif')
  if (jamaisReglee(semaine)) return pasEncoreReglee(isPt)
  const jours = joursReservables(semaine)
  const ouverts = new Set(lots.filter(({ id }) => jours.some(({ jour }) => lotOuvertCeJour(id, jour, parJour))).map(({ id }) => id))
  let legende = isPt ? 'todos, todos os dias' : 'tous, chaque jour'
  if (jours.length === 0) legende = aucuneHeure(isPt)
  else if (jours.some(({ jour }) => lotsCoches(parJour, jour).length > 0)) legende = isPt ? 'escolha por dia' : 'choix par jour'
  return {
    valeur: ouverts.size, complement: sur(lots.length), legende,
    graphique: { type: 'parts', elements: (lots.length > PARTS_LISIBLES ? partParFamille : partParLot)(lots, ouverts, isPt) },
  }
}
