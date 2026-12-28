'use client'

import { Bell, Euro, Send, Timer } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { estNouvelle, estUrgente, type AnnonceLue, type BilanBourse } from '@/lib/marches/annonces'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, euros, jourMois, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { aujourdHui, dire, enJours, STATUTS } from './textes'

interface IndicateursBolsaProps {
  bilan: BilanBourse | Manque
  candidatures: readonly CandidatureLue[] | Manque
  candidatees: ReadonlySet<string>
}

const bulle = (titre: string, valeur: string) => <><b>{titre || ABSENT}</b>{POINT}<span>{valeur}</span></>
const publieeLe = ({ publiee }: AnnonceLue): string => (publiee ? jourMois(dateDeCle(publiee)) : ABSENT)

/** Ce qui est neuf, ce qui est en cours, le plus gros budget et ce qui se termine. Les filtres de la liste n'y changent rien. */
export function IndicateursBolsa({ bilan, candidatures, candidatees }: Readonly<IndicateursBolsaProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (lu: BilanBourse, isPt: boolean) => Chiffres): Chiffres => (estManque(bilan) ? indicateurAbsent(bilan, isPt) : calculer(bilan, isPt))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Bell} libelle={isPt ? 'Novas' : 'Nouvelles'} {...chiffres((lu) => nouvelles(lu, candidatees, isPt))} />
      <Indicateur
        icone={Send} libelle={isPt ? 'Candidaturas' : 'Candidatures'}
        {...(estManque(candidatures) ? indicateurAbsent(candidatures, isPt) : enCours(candidatures, isPt))}
      />
      <Indicateur icone={Euro} libelle={isPt ? 'Orçamento máx.' : 'Budget max.'} {...chiffres(budgetMaximal)} />
      <Indicateur icone={Timer} ton="warn" libelle={isPt ? 'Prazo urgente' : 'Délai urgent'} {...chiffres(delaiUrgent)} />
    </RangeeIndicateurs>
  )
}

function nouvelles({ disponibles, nouvelles: neuves }: BilanBourse, candidatees: ReadonlySet<string>, isPt: boolean): Chiffres {
  return {
    valeur: neuves.length, legende: isPt ? 'publicadas há 2 dias ou menos' : 'publiées il y a 2 jours ou moins',
    graphique: {
      type: 'pastilles',
      elements: disponibles.map((annonce) => ({ couleur: estNouvelle(annonce, candidatees) ? 'y' : 'n', bulle: bulle(annonce.titre, publieeLe(annonce)) })),
    },
  }
}

function enCours(candidatures: readonly CandidatureLue[], isPt: boolean): Chiffres {
  const attendues = candidatures.filter(({ statut }) => statut === 'envoyee').length
  return {
    valeur: candidatures.length, legende: `${attendues} ${isPt ? 'em aberto' : 'en cours'}`,
    graphique: {
      type: 'pastilles',
      elements: candidatures.map(({ titre, statut }) => ({
        couleur: statut ? STATUTS[statut].couleur : 'n', bulle: bulle(titre, statut ? dire(STATUTS[statut].nom, isPt) : ABSENT),
      })),
    },
  }
}

function budgetMaximal({ avecBudget }: BilanBourse, isPt: boolean): Chiffres {
  if (avecBudget.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhum orçamento indicado' : 'aucun budget indiqué' }
  const dernier = avecBudget.length - 1
  return {
    valeur: euros(avecBudget[dernier].budget), legende: isPt ? 'entre as oportunidades disponíveis' : 'parmi les opportunités disponibles',
    graphique: { type: 'barres', valeurs: avecBudget.map(({ budget }) => budget), enCours: dernier, bulle: (i) => bulle(avecBudget[i].annonce.titre, euros(avecBudget[i].budget)) },
  }
}

function delaiUrgent({ disponibles, urgentes }: BilanBourse, isPt: boolean): Chiffres {
  const enMots = ({ jours }: AnnonceLue): string => {
    if (jours === null) return ABSENT
    return jours === 0 ? aujourdHui(isPt) : enJours(jours, isPt)
  }
  return {
    valeur: urgentes.length, legende: isPt ? 'terminam em 3 dias ou menos' : 'se terminent dans 3 jours ou moins',
    graphique: { type: 'pastilles', elements: disponibles.map((annonce) => ({ couleur: estUrgente(annonce) ? 'a' : 'n', bulle: bulle(annonce.titre, enMots(annonce)) })) },
  }
}
