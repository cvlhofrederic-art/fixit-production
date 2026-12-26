'use client'

import { Inbox, Link, Send, TrendingDown, Truck } from 'lucide-react'
import { cleDate } from '@/lib/agenda/dates'
import { parDelai, type DemandeLue, type OffreLue } from '@/lib/btp/bilan-demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { dixJours } from '../commun/dixJours'
import { ABSENT, compteInsecable, euros, jourMois, joursEntre } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { bulle } from './IndicateursRfq'
import { enJours } from './textes'

/** Une demande : qui l'a reçue, qui a répondu, le meilleur prix, puis la fin du lien ou la livraison la plus rapide. */
export function IndicateursDuDetail({ demande }: Readonly<{ demande: DemandeLue }>) {
  const isPt = useLocale() === 'pt'
  const { etat, finDuLien } = demande
  const nonEnvoyee: Chiffres | false = etat === 'non envoyée' && { valeur: ABSENT, absent: true, legende: isPt ? 'pedido não enviado' : 'demande non envoyée' }
  // Le lien n'intéresse plus personne une fois la demande close, ou quand on peut comparer des délais.
  const montrerLeLien = etat !== 'closed' && parDelai(demande).length === 0
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Send} libelle={isPt ? 'Fornecedores contactados' : 'Fournisseurs consultés'} {...consultes(demande, isPt)} />
      <Indicateur icone={Inbox} ton="info" libelle={isPt ? 'Respostas' : 'Réponses'} {...(nonEnvoyee || reponses(demande, isPt))} />
      <Indicateur icone={TrendingDown} ton="ok" libelle={isPt ? 'Melhor preço' : 'Meilleur prix'} {...(nonEnvoyee || meilleurPrix(demande, isPt))} />
      {montrerLeLien
        ? <Indicateur icone={Link} ton="warn" libelle={isPt ? 'Link válido até' : "Lien valable jusqu'au"} {...(nonEnvoyee || leLien(finDuLien, isPt))} />
        : <Indicateur icone={Truck} ton="warn" libelle={isPt ? 'Prazo mais curto' : 'Livraison la plus rapide'} {...livraison(demande, isPt)} />}
    </RangeeIndicateurs>
  )
}

const sansReponse = (isPt: boolean) => (isPt ? 'sem resposta' : 'sans réponse')

function consultes({ offres, produits }: DemandeLue, isPt: boolean): Chiffres {
  return {
    valeur: offres.length,
    legende: isPt ? compteInsecable(produits.length, 'artigo pedido', 'artigos pedidos', isPt) : compteInsecable(produits.length, 'article demandé', 'articles demandés', isPt),
    graphique: {
      type: 'pastilles',
      elements: offres.map(({ fournisseur, prix }) => ({ couleur: prix === null ? 'a' : 'g', bulle: bulle(fournisseur, prix === null ? sansReponse(isPt) : euros(prix)) })),
    },
  }
}

function reponses({ offres, recues }: DemandeLue, isPt: boolean): Chiffres {
  const muets = offres.length - recues.length
  const tous = isPt ? 'todos responderam' : 'tous ont répondu'
  return {
    valeur: recues.length, complement: <small className="kpi-de">/{offres.length}</small>, legende: muets === 0 ? tous : `${muets} ${sansReponse(isPt)}`,
    graphique: {
      type: 'graduations', couleur: 'b', pourcentage: (recues.length / (offres.length || 1)) * 100,
      bulle: <><b>{recues.length}</b> {isPt ? 'de' : 'sur'} <b>{offres.length}</b></>,
    },
  }
}

const nomEnLegende = ({ fournisseur }: OffreLue) => <span style={couperUnMotLong(fournisseur)}>{fournisseur || ABSENT}</span>

const NOMBRE_DE_CASES = 6

function meilleurPrix({ recues }: DemandeLue, isPt: boolean): Chiffres {
  const aucune = isPt ? 'sem proposta' : 'aucune offre'
  const vides: Chiffres['graphique'] = { type: 'cases', elements: Array.from({ length: NOMBRE_DE_CASES }, () => ({ texte: '', bulle: aucune })) }
  if (recues.length === 0) return { ton: 'n', valeur: ABSENT, legende: isPt ? 'à espera das propostas' : 'en attente des offres', graphique: vides }
  return {
    valeur: euros(recues[0].prix), legende: nomEnLegende(recues[0]),
    graphique: recues.length > 1 ? { type: 'barres', enCours: 0, valeurs: recues.map(({ prix }) => prix), bulle: (i) => bulle(recues[i].fournisseur, euros(recues[i].prix)) } : vides,
  }
}

function leLien(finDuLien: Date | null, isPt: boolean): Chiffres {
  if (!finDuLien) return { valeur: ABSENT, absent: true }
  if (finDuLien <= new Date()) return { ton: 'n', valeur: jourMois(finDuLien), legende: isPt ? 'expirado' : 'expiré', graphique: dixJours([], isPt) }
  return {
    valeur: jourMois(finDuLien), legende: resteDuLien(joursEntre(new Date(), finDuLien), isPt),
    graphique: dixJours([{ jour: cleDate(finDuLien), nom: isPt ? 'fim do link' : 'fin du lien' }], isPt),
  }
}

function resteDuLien(jours: number, isPt: boolean): string {
  if (jours === 0) return isPt ? 'termina hoje' : "se termine aujourd'hui"
  return `${isPt ? 'mais' : 'encore'} ${enJours(jours, isPt)}`
}

function livraison(demande: DemandeLue, isPt: boolean): Chiffres {
  const rapides = parDelai(demande)
  if (rapides.length === 0) return { valeur: ABSENT, absent: true }
  return {
    valeur: enJours(rapides[0].delai, isPt), legende: nomEnLegende(rapides[0]),
    graphique: { type: 'barres', valeurs: rapides.map(({ delai }) => delai), bulle: (i) => bulle(rapides[i].fournisseur, enJours(rapides[i].delai, isPt)) },
  }
}
