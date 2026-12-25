'use client'

import { Hourglass, Percent, Receipt, Wallet } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { somme, totauxParMois, type Facturation, type FactureOuverte } from '@/lib/btp/painel'
import { bilanDeLAnnee, cumul, moisDeLAnnee, paiementsDuMois } from '@/lib/btp/recettes'
import { useLocale } from '@/lib/i18n/context'
import { BulleDeFinDeMois } from '../commun/BullesDesMois'
import { classes } from '../commun/classes'
import { Colonnes, detailDuMois, TableauDesMois, type DetailDeColonne } from '../commun/Colonnes'
import { EcranDesFinances, type EntreeEcranDesFinances } from '../commun/EcranDesFinances'
import { niveauDEncaissement } from '../commun/encaissement'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, compte, euros, evolution, INSECABLE, jourMois, joursEntre, moisDansUnePhrase, moisSousColonne, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, phraseDuManque } from '../commun/manque'
import { COULEURS } from '../commun/traces'
import type { Finances } from '../commun/useFinances'
import { Variation } from '../commun/Variation'
import DerniersPaiements from './DerniersPaiements'

/** Écran Recettes du design final : facturé, encaissé et reste à encaisser, d'après les factures de la société. */
export default function RecettesFinal(entree: Readonly<EntreeEcranDesFinances>) {
  const isPt = useLocale() === 'pt'
  return (
    <EcranDesFinances
      {...entree} module="revenus" titre={isPt ? 'Receitas' : 'Recettes'}
      sousTitre={isPt ? 'Fluxo de tesouraria e recebimentos' : 'Flux de trésorerie et encaissements'}
    >
      {(finances) => (
        <>
          <Indicateurs {...finances} isPt={isPt} />
          <EncaissementsParMois {...finances} isPt={isPt} />
          <DerniersPaiements {...finances} />
        </>
      )}
    </EcranDesFinances>
  )
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

interface BlocProps extends Pick<Finances, 'facturation' | 'aujourdhui'> {
  isPt: boolean
}

function Indicateurs({ facturation, aujourdhui, isPt }: Readonly<BlocProps>) {
  const chiffres = (calculer: (facturation: Facturation, aujourdhui: Date, isPt: boolean) => Chiffres): Chiffres =>
    (estManque(facturation) ? indicateurAbsent(facturation, isPt) : calculer(facturation, aujourdhui, isPt))
  const mois = moisDansUnePhrase(aujourdhui, isPt)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Receipt} libelle={`${isPt ? 'Faturado' : 'Facturé'} ${aujourdhui.getFullYear()}`} {...chiffres(factureDeLAnnee)} />
      <Indicateur icone={Wallet} ton="ok" libelle={`${isPt ? 'Recebimentos' : 'Encaissements'} ${mois}`} {...chiffres(encaisseDuMois)} />
      <Indicateur icone={Hourglass} libelle={isPt ? 'Por receber' : 'À encaisser'} {...chiffres(aEncaisser)} />
      <Indicateur icone={Percent} libelle={isPt ? 'Cobrança' : 'Recouvrement'} {...chiffres(recouvrement)} />
    </RangeeIndicateurs>
  )
}

/** Total facturé à la fin de chaque mois de l'année, jusqu'au mois en cours. */
function factureDeLAnnee(facturation: Facturation, aujourdhui: Date, isPt: boolean): Chiffres {
  const { facture, encaisse } = bilanDeLAnnee(facturation, aujourdhui.getFullYear())
  const mois = moisDeLAnnee(aujourdhui.getFullYear()).slice(0, aujourdhui.getMonth() + 1)
  const totaux = cumul(totauxParMois(facturation.factures, mois))
  return {
    valeur: euros(facture), legende: `${isPt ? 'recebido' : 'encaissé'} ${euros(encaisse)}`,
    graphique: { type: 'courbe', valeurs: totaux, minimum: Math.min(0, ...totaux), bulle: (i) => <BulleDeFinDeMois mois={mois[i]} valeur={euros(totaux[i])} /> },
  }
}

function encaisseDuMois({ paiements }: Facturation, aujourdhui: Date, isPt: boolean): Chiffres {
  const duMois = paiementsDuMois(paiements, aujourdhui)
  const avant = paiementsDuMois(paiements, new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() - 1, 1))
  const [total, totalAvant] = [duMois, avant].map((liste) => somme(liste.map(({ montantHT }) => montantHT)))
  return {
    valeur: euros(total), complement: <Variation ecart={evolution(total, totalAvant)} mois={aujourdhui} />,
    legende: compte(duMois.length, isPt ? 'operação' : 'opération', isPt ? 'operações' : 'opérations', isPt),
    graphique: {
      type: 'parts',
      elements: duMois.map(({ jour, montantHT }) => ({ valeur: montantHT, bulle: <>{jour && jourMois(dateDeCle(jour))}{POINT}<b>{euros(montantHT)}</b></> })),
    },
  }
}

/** Ce qu'il reste à encaisser, selon les jours qui restent jusqu'à l'échéance. */
const DELAIS: readonly { jusque: number; couleur: string; pt: string; fr: string }[] = [
  { jusque: -1, couleur: 'r', pt: 'Vencidas', fr: 'Échues' },
  { jusque: 7, couleur: 'a', pt: 'Até 7 dias', fr: 'Sous 7 jours' },
  { jusque: 21, couleur: 'y', pt: 'Até 21 dias', fr: 'Sous 21 jours' },
  { jusque: Infinity, couleur: 'g', pt: 'Mais tarde', fr: 'Plus tard' },
]
const SANS_ECHEANCE = { couleur: 'n', pt: 'Sem vencimento', fr: 'Sans échéance' }

function aEncaisser({ reste, ouvertes }: Facturation, aujourdhui: Date, isPt: boolean): Chiffres {
  const delaiDe = ({ echeance }: FactureOuverte) => {
    const jours = echeance && joursEntre(aujourdhui, echeance)
    return jours === null ? SANS_ECHEANCE : DELAIS.find(({ jusque }) => jours <= jusque)
  }
  const elements = [...DELAIS, SANS_ECHEANCE].map((delai) => {
    const factures = ouvertes.filter((ouverte) => delaiDe(ouverte) === delai)
    const montant = somme(factures.map((ouverte) => ouverte.reste))
    const nom = (isPt ? delai.pt : delai.fr).replaceAll(' ', INSECABLE)
    return {
      couleur: delai.couleur, valeur: montant,
      bulle: <>{nom}{POINT}<b>{euros(montant)}</b>{POINT}{compte(factures.length, isPt ? 'fatura' : 'facture', isPt ? 'faturas' : 'factures', isPt)}</>,
    }
  })
  return {
    ton: reste > 0 ? 'warn' : 'ok', valeur: euros(reste),
    legende: isPt ? 'faturas e adiantamentos por pagar' : 'factures et acomptes à payer', graphique: { type: 'parts', elements },
  }
}

function recouvrement({ taux }: Facturation, _aujourdhui: Date, isPt: boolean): Chiffres {
  if (taux === null) return { valeur: ABSENT, absent: true }
  const { ton, pt, fr } = niveauDEncaissement(taux)
  return { ton, valeur: pourcent(taux), complement: <Statut ton={ton}>{(isPt ? pt : fr).toLowerCase()}</Statut>, jauge: taux }
}

// ── Encaissements par mois ───────────────────────────────────────────────────

function EncaissementsParMois({ facturation, aujourdhui, isPt }: Readonly<BlocProps>) {
  const annee = aujourdhui.getFullYear()
  const titre = `${isPt ? 'Recebimentos por mês' : 'Encaissements par mois'} · ${annee}`
  const entete = <h2 className="card-t strong">{titre}</h2>
  if (estManque(facturation)) return <article className="card cb-chart rcb mt">{entete}<p className="vazio">{phraseDuManque(facturation, isPt)}</p></article>

  const mois = moisDeLAnnee(annee)
  const serie = { mois, valeurs: totauxParMois(facturation.paiements, mois), libelle: isPt ? 'Recebido' : 'Encaissé' }
  const maximum = Math.max(1, ...serie.valeurs)
  const detail = (i: number): DetailDeColonne => {
    const duMois = detailDuMois({ ...serie, couleur: COULEURS.g }, i, isPt)
    // Un mois à venir n'a encore rien à comparer au précédent.
    return i > aujourdhui.getMonth() ? { ...duMois, bilan: null } : duMois
  }
  return (
    <article className="card cb-chart rcb mt">
      {entete}
      <Colonnes
        nombre={mois.length} detail={detail}
        className="cb-hist" tabIndex={0} role="group" aria-label={titre}
      >
        {(classeDe) => serie.valeurs.map((valeur, i) => (
          <div key={mois[i].getTime()} className={classes('rn-col', i === aujourdhui.getMonth() && 'on', classeDe(i))}>
            <span className="ax-band" />
            <div className="rn-bars"><i className="b" style={{ height: `${(Math.max(0, valeur) / maximum) * 100}%` }} /></div>
            <small>{moisSousColonne(mois[i], isPt)}</small>
          </div>
        ))}
      </Colonnes>
      <TableauDesMois titre={titre} {...serie} />
    </article>
  )
}
