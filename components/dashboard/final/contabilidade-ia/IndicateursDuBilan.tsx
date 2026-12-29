'use client'

import { Handshake, Percent, Receipt, Wallet } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, euros, INSECABLE, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import type { Bilan } from './bilan'
import type { Impot } from './fiscalite'
import { chantierNomme, type Totaux } from './lignes'
import { bulle, pourcentEnMots, tauxEcrit } from './mots'

/** Facturation, coûts, marge et ce qui reste après impôts. */
export default function IndicateursDuBilan({ donnees: { totaux, resultat, objectif, mois, impot } }: Readonly<{ donnees: Bilan }>) {
  const isPt = useLocale() === 'pt'
  const chiffres = <T,>(donnee: T | Manque, calculer: (lue: T) => Chiffres): Chiffres => (estManque(donnee) ? indicateurAbsent(donnee, isPt) : calculer(donnee))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Receipt} libelle={isPt ? 'Faturação s/ IVA acumulada' : 'CA HT cumulé'} {...chiffres(totaux, (lus) => facturation(lus, estManque(mois) ? 1 : mois, isPt))} />
      <Indicateur icone={Handshake} libelle={isPt ? 'Encargos subempreitada' : 'Charges de sous-traitance'} {...chiffres(resultat, (lus) => couts(lus, isPt))} />
      <Indicateur icone={Percent} libelle={isPt ? 'Margem bruta' : 'Marge brute'} {...chiffres(resultat, (lus) => margeBrute(lus, objectif, isPt))} />
      <Indicateur icone={Wallet} ton="ok" libelle={isPt ? 'Tesouraria' : 'Trésorerie'} {...chiffres(impot, (lu) => tresorerie(lu, isPt))} />
    </RangeeIndicateurs>
  )
}

function facturation({ lignes, facture }: Totaux, mois: number, isPt: boolean): Chiffres {
  // Sans chantier, aucune durée à dire : le mois compté n'est que le plancher du calcul des charges.
  const duree = isPt ? 'meses de atividade' : "mois d'activité"
  return {
    valeur: euros(facture), legende: [compte(lignes.length, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt), lignes.length > 0 && `${nombre(mois, 1)} ${duree}`].filter(Boolean).join(' · '),
    graphique: {
      type: 'barres', valeurs: lignes.map((ligne) => ligne.facture ?? 0),
      bulle: (i) => bulle(lignes[i].numero ?? chantierNomme(lignes[i]), euros(lignes[i].facture ?? 0)),
    },
  }
}

function couts({ cout, equipe, materiaux, trajets, autres }: Totaux, isPt: boolean): Chiffres {
  const postes = [
    { nom: isPt ? 'Mão de obra e encargos' : "Main-d'œuvre et charges", montant: equipe },
    { nom: isPt ? 'Materiais' : 'Matériaux', montant: materiaux },
    { nom: isPt ? 'Gasolina e portagens' : 'Essence et péages', montant: trajets },
    { nom: isPt ? 'Outras despesas' : 'Autres dépenses', montant: autres },
  ].filter(({ montant }) => montant > 0).sort((a, b) => b.montant - a.montant)
  return {
    valeur: euros(cout), legende: isPt ? 'custo total das obras' : 'coût total des chantiers',
    // Des dépenses se montrent en gris, comme dans les autres graphiques.
    graphique: { type: 'parts', ton: 'd', elements: postes.map(({ nom, montant }) => ({ valeur: montant, bulle: bulle(nom, euros(montant)) })) },
  }
}

function margeBrute({ taux, marge }: Totaux, objectif: Bilan['objectif'], isPt: boolean): Chiffres {
  if (taux === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'nada faturado' : 'rien de facturé' }
  const voulue = typeof objectif === 'number' ? objectif : undefined
  const atteint = voulue === undefined || taux >= voulue
  const objetivo = isPt ? 'objetivo' : 'objectif'
  const but = voulue === undefined ? '' : ` · ${objetivo} ${pourcentEnMots(voulue, isPt)}`
  return {
    ton: atteint && taux >= 0 ? 'ok' : 'warn', valeur: pourcent(taux), legende: `${euros(marge)}${but}`,
    graphique: {
      type: 'graduations', pourcentage: Math.max(0, taux), maximum: Math.max(40, voulue ?? 0), objectif: voulue, couleur: atteint && taux >= 0 ? 'g' : 'a',
      bulle: voulue === undefined ? bulle(pourcent(taux), euros(marge)) : ecartALObjectif(taux, voulue, isPt),
    },
  }
}

const ecartALObjectif = (taux: number, voulue: number, isPt: boolean) => (
  <>
    {isPt ? 'Objetivo' : 'Objectif'}{INSECABLE}<b>{tauxEcrit(voulue)}</b>
    {POINT}{isPt ? 'desvio' : 'écart'}{INSECABLE}<b>{taux < voulue ? '' : '+'}{nombre(taux - voulue, 1)}{INSECABLE}{isPt ? 'p.p.' : 'pts'}</b>
  </>
)

function tresorerie({ charges, montant, net }: Impot, isPt: boolean): Chiffres {
  const parts = [
    { nom: isPt ? 'Encargos fixos, gerente e amortizações' : 'Charges fixes, gérant et amortissements', valeur: charges, couleur: 'd' },
    { nom: isPt ? 'Impostos' : 'Impôts', valeur: montant, couleur: 'a' },
    { nom: isPt ? 'Tesouraria' : 'Trésorerie', valeur: net, couleur: 'g' },
  ].filter(({ valeur }) => valeur > 0)
  return {
    ton: net < 0 ? 'bad' : 'ok', valeur: euros(net), legende: isPt ? 'lucro líquido após impostos' : 'bénéfice net après impôts',
    // Une perte ne se répartit pas.
    graphique: net > 0 ? { type: 'parts', elements: parts.map(({ nom, valeur, couleur }) => ({ valeur, couleur, bulle: bulle(nom, euros(valeur)) })) } : null,
  }
}
