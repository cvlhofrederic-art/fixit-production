'use client'

import { CircleCheck, Euro, FileText, Hourglass } from 'lucide-react'
import type { BilanSousTraitance, SousTraitanceLue, StatutSousTraitance } from '@/lib/btp/sous-traitance'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, euros, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { STATUTS } from './statuts'

interface Contexte {
  bilan: BilanSousTraitance
  contrats: readonly SousTraitanceLue[]
  isPt: boolean
}

interface IndicateursSousTraitanceProps {
  bilan: BilanSousTraitance | Manque
  contrats: readonly SousTraitanceLue[]
}

/** Ce qui attend une décision, ce qui est approuvé, les fiches déjà faites et l'argent confié. */
export function IndicateursSousTraitance({ bilan, contrats }: Readonly<IndicateursSousTraitanceProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (contexte: Contexte) => Chiffres): Chiffres =>
    (estManque(bilan) ? indicateurAbsent(bilan, isPt) : calculer({ bilan, contrats: parStatut(contrats), isPt }))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Hourglass} ton="warn" libelle={isPt ? 'Pendentes' : 'En attente'} {...chiffres(enAttente)} />
      <Indicateur icone={CircleCheck} ton="ok" libelle={isPt ? 'Aprovados' : 'Approuvés'} {...chiffres(approuves)} />
      <Indicateur icone={FileText} libelle={isPt ? 'Fichas geradas' : 'Fiches générées'} {...chiffres(fiches)} />
      <Indicateur icone={Euro} libelle={isPt ? 'Montante total' : 'Montant total'} {...chiffres(montant)} />
    </RangeeIndicateurs>
  )
}

const RANGS: Readonly<Record<StatutSousTraitance, number>> = { en_attente: 0, agréé: 1, refusé: 2 }
const rangDe = ({ statut }: SousTraitanceLue): number => (statut ? RANGS[statut] : 3)
/** Une pastille garde la même place dans les trois premiers indicateurs ; dans un statut, la plus ancienne d'abord. */
const parStatut = (contrats: readonly SousTraitanceLue[]): SousTraitanceLue[] => [...contrats].reverse().sort((a, b) => rangDe(a) - rangDe(b))

const bulle = (contrat: SousTraitanceLue, precision: string) => <><b>{contrat.entreprise || ABSENT}</b>{POINT}<span>{precision}</span></>
const nomDuStatut = ({ statut }: SousTraitanceLue, isPt: boolean): string => {
  const nom = statut && STATUTS[statut]
  if (!nom) return ABSENT
  return isPt ? nom.pt : nom.fr
}

const pastilles = (contrats: readonly SousTraitanceLue[], couleur: string, comptee: (contrat: SousTraitanceLue) => boolean, precision: (contrat: SousTraitanceLue) => string): Chiffres['graphique'] => (
  { type: 'pastilles', elements: contrats.map((contrat) => ({ couleur: comptee(contrat) ? couleur : 'n', bulle: bulle(contrat, precision(contrat)) })) })

const enAttente = ({ bilan, contrats, isPt }: Contexte): Chiffres => ({
  valeur: bilan.parStatut.en_attente.length, legende: isPt ? 'a aprovar' : 'à approuver',
  graphique: pastilles(contrats, 'a', ({ statut }) => statut === 'en_attente', (contrat) => nomDuStatut(contrat, isPt)),
})

const approuves = ({ bilan, contrats, isPt }: Contexte): Chiffres => ({
  valeur: bilan.parStatut.agréé.length, legende: isPt ? 'subempreiteiros aprovados' : 'sous-traitants approuvés',
  graphique: pastilles(contrats, 'g', ({ statut }) => statut === 'agréé', (contrat) => nomDuStatut(contrat, isPt)),
})

function fiches({ contrats, isPt }: Contexte): Chiffres {
  const [faite, aFaire] = isPt ? ['ficha gerada', 'sem ficha'] : ['fiche générée', 'sans fiche']
  return {
    valeur: contrats.filter(({ dc4Genere }) => dc4Genere).length, legende: `${isPt ? 'de' : 'sur'} ${contrats.length}`,
    graphique: pastilles(contrats, 'y', ({ dc4Genere }) => dc4Genere, ({ dc4Genere }) => (dc4Genere ? faite : aFaire)),
  }
}

const montant = ({ bilan: { retenus, montantRetenu }, isPt }: Contexte): Chiffres => ({
  valeur: euros(montantRetenu), legende: isPt ? 's/ IVA, sem os recusados' : 'HT, hors refusés',
  graphique: { type: 'barres', valeurs: retenus.map(({ montantMarche }) => montantMarche), bulle: (i) => bulle(retenus[i], euros(retenus[i].montantMarche)) },
})
