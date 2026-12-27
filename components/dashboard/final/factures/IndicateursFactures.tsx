'use client'

import type { ReactNode } from 'react'
import { BadgeCheck, ClockAlert, Hourglass, Receipt, Wallet } from 'lucide-react'
import { montantEnRetard, type FactureSuivie } from '@/lib/btp/factures'
import { seriesDesFactures, type Facturation } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { BulleDuMois } from '../commun/BullesDesMois'
import { ABSENT, compteInsecable, euros, joursEntre, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'

/** Une échéance est proche pendant ses sept derniers jours. */
const JOURS_AVANT_L_ECHEANCE = 7

export interface ChiffresDesFactures {
  /** Celle du tableau de bord et de Recettes : toutes les factures, quels que soient la recherche et les filtres. */
  facturation: Facturation
  factures: readonly FactureSuivie[]
  aujourdhui: Date
}

/** Facturé, encaissé, à encaisser et en retard. */
export function IndicateursFactures({ chiffres }: Readonly<{ chiffres: ChiffresDesFactures | Manque }>) {
  const isPt = useLocale() === 'pt'
  const de = (calculer: (chiffres: ChiffresDesFactures, isPt: boolean) => Chiffres): Chiffres =>
    (estManque(chiffres) ? indicateurAbsent(chiffres, isPt) : calculer(chiffres, isPt))
  const retard = de(enRetard)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'} classe="rg">
      <Indicateur icone={Receipt} libelle={isPt ? 'Faturado' : 'Facturé'} {...de(facture)} />
      <Indicateur icone={Wallet} ton="ok" libelle={isPt ? 'Recebido' : 'Encaissé'} {...de(encaisse)} />
      <Indicateur icone={Hourglass} ton="warn" libelle={isPt ? 'Por receber' : 'À encaisser'} {...de(aEncaisser)} />
      <Indicateur icone={retard.ton === 'ok' ? BadgeCheck : ClockAlert} libelle={isPt ? 'Em atraso' : 'En retard'} {...retard} />
    </RangeeIndicateurs>
  )
}

const bulleDe = (nom: string, valeur: ReactNode) => <><b>{nom || ABSENT}</b>{valeur && <>{POINT}<span>{valeur}</span></>}</>

function facture({ facturation, aujourdhui }: ChiffresDesFactures, isPt: boolean): Chiffres {
  const { mois, facture: valeurs } = seriesDesFactures(facturation, aujourdhui)
  return {
    valeur: euros(facturation.facture), legende: isPt ? 'sem IVA, todas as faturas' : 'HT, toutes les factures',
    graphique: { type: 'barres', valeurs, enCours: valeurs.length - 1, bulle: (i) => <BulleDuMois mois={mois[i]} valeur={euros(valeurs[i])} /> },
  }
}

function encaisse({ facturation: { encaisse: recu, taux } }: ChiffresDesFactures, isPt: boolean): Chiffres {
  if (taux === null) return { valeur: euros(recu), legende: isPt ? 'nada faturado' : 'rien de facturé' }
  return {
    valeur: euros(recu), legende: `${pourcent(taux)} ${isPt ? 'do faturado' : 'du facturé'}`,
    graphique: { type: 'graduations', pourcentage: taux, couleur: 'g', bulle: <><b>{pourcent(taux)}</b> {isPt ? 'recebido' : 'encaissé'}</> },
  }
}

/** Rouge en retard, orange dans les sept jours ; `sinon` : plus tard, ou sans date lisible. */
function couleurDe(suivie: FactureSuivie | undefined, aujourdhui: Date, sinon: 'y' | 'g'): string {
  if (suivie?.etat === 'enRetard') return 'r'
  return suivie?.echeance && joursEntre(aujourdhui, suivie.echeance) <= JOURS_AVANT_L_ECHEANCE ? 'a' : sinon
}

/** La plus ancienne échéance d'abord ; sans date, à la fin. */
const parEcheance = (a: FactureSuivie | undefined, b: FactureSuivie | undefined): number =>
  (a?.echeance?.getTime() ?? Infinity) - (b?.echeance?.getTime() ?? Infinity) || 0

function aEncaisser({ facturation: { ouvertes, reste }, factures, aujourdhui }: ChiffresDesFactures, isPt: boolean): Chiffres {
  const suivies = new Map(factures.map((suivie) => [suivie.doc as object, suivie]))
  const parts = ouvertes.map((ouverte) => ({ ...ouverte, suivie: suivies.get(ouverte.facture) })).sort((a, b) => parEcheance(a.suivie, b.suivie))
  return {
    valeur: euros(reste),
    legende: compteInsecable(ouvertes.length, isPt ? 'fatura em aberto' : 'facture ouverte', isPt ? 'faturas em aberto' : 'factures ouvertes', isPt),
    graphique: {
      type: 'parts',
      elements: parts.map((part) => ({ valeur: part.reste, couleur: couleurDe(part.suivie, aujourdhui, 'y'), bulle: bulleDe(part.suivie?.client ?? '', euros(part.reste)) })),
    },
  }
}

const jours = (n: number, isPt: boolean): string => compteInsecable(n, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)

/** « échue depuis 3 jours », « vence em 1 dia » ; rien sans date. */
function delaiDe({ echeance, etat }: FactureSuivie, aujourdhui: Date, isPt: boolean): string {
  const restants = echeance && joursEntre(aujourdhui, echeance)
  // En retard par son statut seul : la date ne le dit pas.
  if (restants === null || (etat === 'enRetard' && restants >= 0)) return ''
  if (restants < 0) return `${isPt ? 'vencida há' : 'échue depuis'} ${jours(-restants, isPt)}`
  if (restants === 0) return isPt ? 'vence hoje' : "échéance aujourd'hui"
  return `${isPt ? 'vence em' : 'échéance dans'} ${jours(restants, isPt)}`
}

function enRetard({ factures, aujourdhui }: ChiffresDesFactures, isPt: boolean): Chiffres {
  const retards = factures.filter(({ etat }) => etat === 'enRetard')
  const attendues = factures.filter(({ reste }) => reste > 0)
    .sort((a, b) => Number(b.etat === 'enRetard') - Number(a.etat === 'enRetard') || parEcheance(a, b))
  const aucune = isPt ? 'nenhuma fatura vencida' : 'aucune facture échue'
  return {
    ton: retards.length > 0 ? 'bad' : 'ok', valeur: nombre(retards.length), legende: retards.length > 0 ? euros(montantEnRetard(factures)) : aucune,
    graphique: {
      type: 'pastilles',
      elements: attendues.map((suivie) => ({ couleur: couleurDe(suivie, aujourdhui, 'g'), bulle: bulleDe(suivie.doc.docNumber, delaiDe(suivie, aujourdhui, isPt)) })),
    },
  }
}
