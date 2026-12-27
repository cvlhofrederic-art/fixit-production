'use client'

import { Inbox, Send, TrendingDown, Truck } from 'lucide-react'
import type { BilanDesDemandes, EtatDemande } from '@/lib/btp/bilan-demandes-de-prix'
import { somme } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, accorder, compteInsecable, euros, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { dire, enJours, ETATS } from './textes'

const PASTILLES: Readonly<Record<EtatDemande, string>> = { pending: 'a', answered: 'g', closed: 'n', 'non envoyée': 'n' }

export const bulle = (nom: string, valeur: string) => <><b>{nom || ABSENT}</b>{POINT}<span>{valeur}</span></>

/** Ce que disent toutes les demandes : parties, répondues, comparées, livrées. */
export function IndicateursRfq({ bilan }: Readonly<{ bilan: BilanDesDemandes | Manque }>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (lu: BilanDesDemandes, isPt: boolean) => Chiffres): Chiffres => (estManque(bilan) ? indicateurAbsent(bilan, isPt) : calculer(bilan, isPt))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Send} libelle={isPt ? 'Pedidos enviados' : 'Demandes envoyées'} {...chiffres(envoyees)} />
      <Indicateur icone={Inbox} ton="info" libelle={isPt ? 'Propostas recebidas' : 'Offres reçues'} {...chiffres(recues)} />
      <Indicateur icone={TrendingDown} ton="ok" libelle={isPt ? 'Poupança por comparar' : 'Économie en comparant'} {...chiffres(economie)} />
      <Indicateur icone={Truck} ton="warn" libelle={isPt ? 'Prazo de entrega' : 'Délai de livraison'} {...chiffres(livraison)} />
    </RangeeIndicateurs>
  )
}

function envoyees({ envoyees: demandes, sansReponse, nonEnvoyees }: BilanDesDemandes, isPt: boolean): Chiffres {
  const attendues = `${sansReponse} ${isPt ? 'sem resposta' : 'sans réponse'}`
  const gardees = `${nonEnvoyees} ${isPt ? accorder(nonEnvoyees, 'não enviado', 'não enviados', isPt) : accorder(nonEnvoyees, 'non envoyée', 'non envoyées', isPt)}`
  return {
    valeur: demandes.length, legende: [(sansReponse > 0 || nonEnvoyees === 0) && attendues, nonEnvoyees > 0 && gardees].filter(Boolean).join(' · '),
    graphique: { type: 'pastilles', elements: demandes.map(({ titre, etat }) => ({ couleur: PASTILLES[etat], bulle: bulle(titre, dire(ETATS[etat], isPt)) })) },
  }
}

function recues({ offresRecues, offresAttendues, fournisseurs }: BilanDesDemandes, isPt: boolean): Chiffres {
  return {
    valeur: offresRecues,
    legende: isPt
      ? compteInsecable(fournisseurs, 'fornecedor respondeu', 'fornecedores responderam', isPt)
      : compteInsecable(fournisseurs, 'fournisseur a répondu', 'fournisseurs ont répondu', isPt),
    graphique: {
      type: 'graduations', couleur: 'b', pourcentage: (offresRecues / (offresAttendues || 1)) * 100,
      bulle: <><b>{offresRecues}</b> {isPt ? 'respostas em' : 'réponses sur'} <b>{offresAttendues}</b></>,
    },
  }
}

function economie({ comparees }: BilanDesDemandes, isPt: boolean): Chiffres {
  if (comparees.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'sem propostas para comparar' : 'aucune offre à comparer' }
  const montants = comparees.map((comparee) => comparee.economie)
  return {
    valeur: euros(somme(montants)), legende: isPt ? 'entre a melhor e a pior oferta' : 'entre la meilleure et la moins bonne offre',
    graphique: { type: 'barres', valeurs: montants, bulle: (i) => bulle(comparees[i].demande.titre, euros(montants[i])) },
  }
}

function livraison({ delais, delaiMoyen }: BilanDesDemandes, isPt: boolean): Chiffres {
  if (delaiMoyen === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'sem prazo indicado' : 'aucun délai reçu' }
  return {
    valeur: enJours(Math.round(delaiMoyen), isPt), legende: isPt ? 'em média' : 'en moyenne',
    graphique: { type: 'barres', valeurs: delais.map(({ jours }) => jours), bulle: (i) => bulle(delais[i].fournisseur, enJours(Math.round(delais[i].jours), isPt)) },
  }
}
