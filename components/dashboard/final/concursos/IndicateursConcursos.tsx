'use client'

import { BadgeCheck, CalendarClock, Euro, FileSpreadsheet } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import type { BilanConcursos, ConcursoLu } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'
import { dixJours } from '../commun/dixJours'
import { ABSENT, accorder, compteInsecable, euros, INSECABLE, jourMois, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { dansNJours } from './remise'
import { STATUTS, statutDe } from './statuts'

interface Contexte {
  bilan: BilanConcursos
  concursos: readonly ConcursoLu[]
  isPt: boolean
}

interface IndicateursConcursosProps {
  bilan: BilanConcursos | Manque
  concursos: readonly ConcursoLu[]
}

/** Ce qui reste à préparer, l'argent en jeu, les réussites et la prochaine remise. */
export function IndicateursConcursos({ bilan, concursos }: Readonly<IndicateursConcursosProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (contexte: Contexte) => Chiffres): Chiffres =>
    (estManque(bilan) ? indicateurAbsent(bilan, isPt) : calculer({ bilan, concursos, isPt }))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={FileSpreadsheet} libelle={isPt ? 'A preparar' : 'À préparer'} {...chiffres(aPreparer)} />
      <Indicateur icone={Euro} ton="info" libelle={isPt ? 'Montante em jogo' : 'Montant en jeu'} {...chiffres(enJeu)} />
      <Indicateur icone={BadgeCheck} ton="ok" libelle={isPt ? 'Taxa de sucesso' : 'Taux de réussite'} {...chiffres(reussite)} />
      <Indicateur icone={CalendarClock} ton="warn" libelle={isPt ? 'Próxima entrega' : 'Prochaine remise'} {...chiffres(prochaineRemise)} />
    </RangeeIndicateurs>
  )
}

const nomDe = ({ titre }: ConcursoLu): string => titre || ABSENT
const bulle = (concurso: ConcursoLu, valeur: string) => <><b>{nomDe(concurso)}</b>{POINT}<span>{valeur}</span></>

function aPreparer({ bilan: { enCours, soumis, gagnes, perdus }, concursos, isPt }: Contexte): Chiffres {
  return {
    valeur: enCours.length, complement: <small className="kpi-de">{`/${concursos.length}`}</small>,
    legende: compteInsecable(soumis.length, isPt ? 'proposta entregue' : 'offre remise', isPt ? 'propostas entregues' : 'offres remises', isPt),
    graphique: {
      type: 'pastilles',
      elements: [...enCours, ...soumis, ...gagnes, ...perdus].map((concurso) => ({
        couleur: STATUTS[concurso.statut].couleur, bulle: bulle(concurso, statutDe(concurso, isPt).nom),
      })),
    },
  }
}

function enJeu({ bilan: { enJeu: concursos, montantEnJeu }, isPt }: Contexte): Chiffres {
  return {
    valeur: euros(montantEnJeu), legende: isPt ? 'a preparar e entregues' : 'à préparer et remis',
    graphique: { type: 'barres', valeurs: concursos.map(({ montantEstime }) => montantEstime), bulle: (i) => bulle(concursos[i], euros(concursos[i].montantEstime)) },
  }
}

function reussite({ bilan: { tauxDeReussite, gagnes, perdus }, isPt }: Contexte): Chiffres {
  if (tauxDeReussite === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'nada decidido' : 'rien de jugé' }
  const juges = gagnes.length + perdus.length
  const enMots = isPt
    ? `${gagnes.length} ${accorder(gagnes.length, 'ganho', 'ganhos', isPt)} em ${juges} ${accorder(juges, 'decidido', 'decididos', isPt)}`
    : `${gagnes.length} ${accorder(gagnes.length, 'gagné', 'gagnés', isPt)} sur ${juges} ${accorder(juges, 'jugé', 'jugés', isPt)}`
  return {
    valeur: `${nombre(tauxDeReussite)}${INSECABLE}%`, legende: enMots,
    graphique: { type: 'graduations', pourcentage: tauxDeReussite, couleur: 'g', bulle: gagnes[0] ? bulle(gagnes[0], euros(gagnes[0].montantEstime)) : enMots },
  }
}

function prochaineRemise({ bilan: { prochaine, enCours }, isPt }: Contexte): Chiffres {
  const graphique = dixJours(enCours.map((concurso) => ({ jour: concurso.dateRemise, nom: nomDe(concurso) })), isPt)
  if (!prochaine) return { valeur: ABSENT, absent: true, graphique }
  return { valeur: jourMois(dateDeCle(prochaine.dateRemise)), legende: dansNJours(prochaine.jours ?? 0, isPt), graphique }
}
