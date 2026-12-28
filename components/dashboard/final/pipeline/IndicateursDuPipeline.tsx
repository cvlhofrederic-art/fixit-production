'use client'

import type { ReactNode } from 'react'
import { BellRing, BriefcaseBusiness, CircleCheck, Percent } from 'lucide-react'
import type { DevisALaFinDuMois } from '@/lib/btp/statistiques'
import { useLocale } from '@/lib/i18n/context'
import { BulleDeFinDeMois } from '../commun/BullesDesMois'
import { ABSENT, accorder, compte, compteInsecable, euros, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { dansLEtape, DELAI_DE_RELANCE, enNegociation, estARelancer, signeParMois, totalDe, type Affaire } from './lignes'

/** Ce que comptent les indicateurs : des devis seulement. */
export interface DevisDuPipeline {
  affaires: readonly Affaire[]
  /** Devis émis et signés à ce jour, refusés compris : le calcul de Statistiques, et non les seules cartes. */
  bilan: DevisALaFinDuMois
  mois: readonly Date[]
}

/** Affaires en cours, affaires signées, part des devis acceptés, et devis sans réponse. */
export function IndicateursDuPipeline({ devis }: Readonly<{ devis: DevisDuPipeline | Manque }>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (devis: DevisDuPipeline, isPt: boolean) => Chiffres): Chiffres =>
    (estManque(devis) ? indicateurAbsent(devis, isPt) : calculer(devis, isPt))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={BriefcaseBusiness} libelle={isPt ? 'Em negociação' : 'En négociation'} {...chiffres(negociation)} />
      <Indicateur icone={CircleCheck} ton="ok" libelle={isPt ? 'Pedidos assinados' : 'Demandes signées'} {...chiffres(signees)} />
      <Indicateur icone={Percent} libelle={isPt ? 'Taxa de conversão' : 'Taux de conversion'} {...chiffres(conversion)} />
      <Indicateur icone={BellRing} libelle={isPt ? 'A relançar' : 'À relancer'} {...chiffres(relances)} />
    </RangeeIndicateurs>
  )
}

const bulleDe = ({ client }: Affaire, valeur: ReactNode) => <><b>{client}</b>{POINT}<span>{valeur}</span></>

function negociation({ affaires }: DevisDuPipeline, isPt: boolean): Chiffres {
  const enCours = enNegociation(affaires)
  return {
    valeur: euros(totalDe(enCours)), legende: compte(enCours.length, isPt ? 'negócio' : 'affaire', isPt ? 'negócios' : 'affaires', isPt),
    graphique: { type: 'barres', valeurs: enCours.map(({ montant }) => montant), bulle: (i) => bulleDe(enCours[i], euros(enCours[i].montant)) },
  }
}

function signees({ affaires, mois }: DevisDuPipeline, isPt: boolean): Chiffres {
  const signes = dansLEtape(affaires, 'signed')
  const cumul = signeParMois(signes, mois)
  return {
    valeur: euros(totalDe(signes)), legende: compte(signes.length, isPt ? 'pedido' : 'demande', isPt ? 'pedidos' : 'demandes', isPt),
    graphique: {
      type: 'courbe', valeurs: cumul, minimum: 0,
      bulle: (i) => <BulleDeFinDeMois mois={mois[i]} valeur={euros(cumul[i])}>{` ${isPt ? '(à data do orçamento)' : '(à la date du devis)'}`}</BulleDeFinDeMois>,
    },
  }
}

function conversion({ bilan: { emis, signes, conversion: taux } }: DevisDuPipeline, isPt: boolean): Chiffres {
  const legende = isPt ? 'orçamentos aceites' : 'devis acceptés'
  if (taux === null) return { valeur: ABSENT, absent: true, legende }
  const acceptes = accorder(signes, isPt ? 'aceite' : 'accepté', isPt ? 'aceites' : 'acceptés', isPt)
  return {
    valeur: pourcent(taux), legende,
    graphique: { type: 'graduations', pourcentage: taux, couleur: 'y', bulle: <><b>{signes}</b> {acceptes} {isPt ? 'em' : 'sur'} <b>{emis}</b></> },
  }
}

/** « envoyé il y a 3 jours », « enviado há 1 dia ». */
function envoyeIlYA(attente: number | null, isPt: boolean): string {
  if (attente === null) return isPt ? 'sem data de envio' : "sans date d'envoi"
  if (attente <= 0) return isPt ? 'enviado hoje' : "envoyé aujourd'hui"
  return `${isPt ? 'enviado há' : 'envoyé il y a'} ${compteInsecable(attente, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)}`
}

function relances({ affaires }: DevisDuPipeline, isPt: boolean): Chiffres {
  // Le plus ancien d'abord ; sans date, à la fin.
  const envoyes = dansLEtape(affaires, 'sent').sort((a, b) => (b.attente ?? -Infinity) - (a.attente ?? -Infinity) || 0)
  const nombreARelancer = envoyes.filter(estARelancer).length
  return {
    ton: nombreARelancer > 0 ? 'warn' : 'ok', valeur: nombre(nombreARelancer),
    legende: isPt ? `enviados há mais de ${DELAI_DE_RELANCE} dias` : `envoyés il y a plus de ${DELAI_DE_RELANCE} jours`,
    graphique: {
      type: 'pastilles',
      elements: envoyes.map((affaire) => ({ couleur: estARelancer(affaire) ? 'a' : 'n', bulle: bulleDe(affaire, envoyeIlYA(affaire.attente, isPt)) })),
    },
  }
}
