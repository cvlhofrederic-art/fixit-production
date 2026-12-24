'use client'

import type { ComponentProps } from 'react'
import { Calculator, HardHat, Percent, Receipt, ShoppingCart, Wallet, type LucideIcon } from 'lucide-react'
import { cleDate } from '@/lib/agenda/dates'
import { douzeDerniersMois, seriesDesFactures, somme, type Facturation } from '@/lib/btp/painel'
import { chiffresDesDevis, obrasActivesParMois, type ChiffresDesDevis } from '@/lib/btp/statistiques'
import { useLocale } from '@/lib/i18n/context'
import { BONNE_MARGE } from '../commun/BandeDuMois'
import { BulleDeFinDeMois, BulleDuMois } from '../commun/BullesDesMois'
import { Carte } from '../commun/Carte'
import { EcranDesFinances, type EntreeEcranDesFinances } from '../commun/EcranDesFinances'
import { ABSENT, compte, euros, evolution, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type TonIndicateur } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, phraseDuManque, type Manque } from '../commun/manque'
import type { Finances } from '../commun/useFinances'
import { Variation } from '../commun/Variation'
import FacturationMensuelle from './FacturationMensuelle'
import RepartitionParChantier from './RepartitionParChantier'

/** Écran Statistiques du design final : facturation, chantiers actifs et devis signés, mois par mois. */
export default function StatistiquesFinal(entree: Readonly<EntreeEcranDesFinances>) {
  const isPt = useLocale() === 'pt'
  return (
    <EcranDesFinances
      {...entree} module="stats" titre={isPt ? 'Estatísticas' : 'Statistiques'}
      sousTitre={isPt ? 'Análise da atividade de construção' : "Analyse de l'activité de construction"}
    >
      {(finances) => (
        <>
          <Indicateurs finances={finances} isPt={isPt} />
          <section className="r11 mt">
            <FacturationMensuelle {...finances} />
            <RepartitionParChantier {...finances} />
          </section>
          <Synthese {...finances} isPt={isPt} />
        </>
      )}
    </EcranDesFinances>
  )
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

/** Ce que montre un indicateur, sans son nom ni son icône. */
type Chiffres = Pick<ComponentProps<typeof Indicateur>, 'valeur' | 'absent' | 'complement' | 'legende' | 'graphique'>

function Indicateurs({ finances, isPt }: Readonly<{ finances: Finances; isPt: boolean }>) {
  const { aujourdhui, documents, facturation, devis, obras, toutesLesObras } = finances
  const mois = estManque(facturation) ? douzeDerniersMois(aujourdhui).slice(-6) : seriesDesFactures(facturation, aujourdhui).mois
  const chiffres = estManque(devis) ? devis : chiffresDesDevis(devis, mois)
  const actifs = estManque(toutesLesObras) ? toutesLesObras : obrasActivesParMois(obras, documents, mois)
  const sesDevis = estManque(chiffres) ? undefined : compte(chiffres.nombre, isPt ? 'orçamento no total' : 'devis au total', isPt ? 'orçamentos no total' : 'devis au total', isPt)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Receipt} libelle={isPt ? 'Faturado' : 'Facturé'} {...(estManque(facturation) ? indicateurAbsent(facturation, isPt) : facture(facturation, aujourdhui, isPt))} />
      <Indicateur icone={HardHat} libelle={isPt ? 'Obras ativas' : 'Chantiers actifs'} {...(estManque(actifs) ? indicateurAbsent(actifs, isPt) : { ...chantiersActifs(actifs, mois), legende: sesDevis })} />
      <Indicateur icone={Percent} libelle={isPt ? 'Taxa de conversão' : 'Taux de conversion'} {...(estManque(chiffres) ? indicateurAbsent(chiffres, isPt) : conversion(chiffres, mois))} />
      <Indicateur icone={Calculator} libelle={isPt ? 'Valor médio' : 'Valeur moyenne'} {...(estManque(chiffres) ? indicateurAbsent(chiffres, isPt) : valeurMoyenne(chiffres, mois, isPt))} />
    </RangeeIndicateurs>
  )
}

/** Dernière valeur d'une série, celle du mois en cours, et celle d'avant. */
const finDe = <T,>(serie: readonly T[]): readonly [actuelle: T, avant: T] => [serie[serie.length - 1], serie[serie.length - 2]]

function facture(facturation: Facturation, aujourdhui: Date, isPt: boolean): Chiffres {
  const { mois, facture: montants } = seriesDesFactures(facturation, aujourdhui)
  const emisesEn = (m: Date) => facturation.factures.filter(({ jour, montantHT }) => montantHT > 0 && jour?.startsWith(cleDate(m).slice(0, 7))).length
  return {
    valeur: euros(facturation.facture), complement: <Variation ecart={evolution(...finDe(montants))} mois={aujourdhui} />,
    legende: isPt ? `Recebido ${euros(facturation.encaisse)} · por receber ${euros(facturation.reste)}`
      : `Reçu ${euros(facturation.encaisse)} · reste à recevoir ${euros(facturation.reste)}`,
    graphique: {
      type: 'barres', valeurs: montants, enCours: mois.length - 1,
      bulle: (i) => <BulleDuMois mois={mois[i]} valeur={euros(montants[i])}>{POINT}{compte(emisesEn(mois[i]), isPt ? 'fatura' : 'facture', isPt ? 'faturas' : 'factures', isPt)}</BulleDuMois>,
    },
  }
}

function chantiersActifs(actifs: readonly number[], mois: readonly Date[]): Chiffres {
  const [actuels] = finDe(actifs)
  return {
    valeur: nombre(actuels), complement: <Variation ecart={evolution(...finDe(actifs))} mois={finDe(mois)[0]} />,
    graphique: { type: 'barres', valeurs: actifs, enCours: mois.length - 1, bulle: (i) => <BulleDeFinDeMois mois={mois[i]} valeur={nombre(actifs[i])} /> },
  }
}

function conversion({ parMois }: ChiffresDesDevis, mois: readonly Date[]): Chiffres {
  const [{ conversion: taux }, { conversion: avant }] = finDe(parMois)
  if (taux === null) return { valeur: ABSENT, absent: true }
  return {
    valeur: pourcent(taux), complement: <Variation ecart={avant === null ? null : taux - avant} enPoints mois={finDe(mois)[0]} />,
    graphique: {
      type: 'courbe', valeurs: parMois.map((m) => m.conversion ?? 0),
      bulle: (i) => {
        const { conversion: duMois, signes, emis } = parMois[i]
        return <BulleDeFinDeMois mois={mois[i]} valeur={duMois === null ? ABSENT : pourcent(duMois)}> ({signes}/{emis})</BulleDeFinDeMois>
      },
    },
  }
}

function valeurMoyenne({ parMois }: ChiffresDesDevis, mois: readonly Date[], isPt: boolean): Chiffres {
  const legende = isPt ? 'por obra assinada' : 'par chantier signé'
  const [{ valeurMoyenne: moyenne }, { valeurMoyenne: avant }] = finDe(parMois)
  if (moyenne === null) return { valeur: ABSENT, absent: true, legende }
  return {
    valeur: euros(Math.round(moyenne)), legende, complement: <Variation ecart={evolution(moyenne, avant ?? 0)} mois={finDe(mois)[0]} />,
    graphique: {
      type: 'courbe', valeurs: parMois.map((m) => m.valeurMoyenne ?? 0),
      bulle: (i) => {
        const duMois = parMois[i].valeurMoyenne
        return <BulleDeFinDeMois mois={mois[i]} valeur={duMois === null ? ABSENT : euros(Math.round(duMois))} />
      },
    },
  }
}

// ── Synthèse financière ──────────────────────────────────────────────────────

/** Facturé, encaissé, dépensé et marge depuis le début ; rien tant qu'aucune dépense n'est saisie. */
function Synthese({ facturation, depenses, isPt }: Readonly<Pick<Finances, 'facturation' | 'depenses'> & { isPt: boolean }>) {
  if (!estManque(depenses) && depenses.length === 0) return null
  const depense = estManque(depenses) ? depenses : somme(depenses.map(({ montantHT }) => montantHT))
  const marge = estManque(facturation) || estManque(depense) ? [facturation, depense].find(estManque) ?? 0 : somme([facturation.facture, -depense])
  const part = !estManque(facturation) && facturation.facture > 0 && !estManque(marge) ? (marge / facturation.facture) * 100 : null
  const de = (lire: (f: Facturation) => number) => (estManque(facturation) ? facturation : lire(facturation))
  const reste = estManque(facturation) ? '' : euros(facturation.reste)
  const tonDeLaMarge: TonIndicateur = part !== null && part >= BONNE_MARGE ? 'ok' : 'warn'

  const blocs: readonly { icone: LucideIcon; ton: TonIndicateur; libelle: string; montant: number | Manque; detail?: string }[] = [
    { icone: Receipt, ton: 'y', libelle: isPt ? 'Faturado' : 'Facturé', montant: de((f) => f.facture) },
    { icone: Wallet, ton: 'ok', libelle: isPt ? 'Recebido' : 'Encaissé', montant: de((f) => f.encaisse), detail: isPt ? `por receber ${reste}` : `reste ${reste} à encaisser` },
    { icone: ShoppingCart, ton: 'y', libelle: isPt ? 'Despesas' : 'Dépenses', montant: depense },
    { icone: Percent, ton: part === null ? 'n' : tonDeLaMarge, libelle: isPt ? 'Margem bruta' : 'Marge brute', montant: marge, detail: part === null ? ABSENT : pourcent(part) },
  ]
  return (
    <Carte titre={isPt ? 'Síntese financeira' : 'Synthèse financière'} className="mt">
      <div className="sint">
        {blocs.map(({ icone: Icone, ton, libelle, montant, detail }) => {
          const absent = estManque(montant)
          const dessous = absent ? phraseDuManque(montant, isPt) : detail
          return (
            <div key={libelle}>
              <span className={`kpi-ic k-${absent ? 'n' : ton}`}><Icone className="i" aria-hidden="true" /></span>
              <span className="l">{libelle}</span>
              <b className={!absent && montant < 0 ? 'neg' : undefined}>{absent ? ABSENT : euros(montant)}</b>
              {dessous && <span className="pc">{dessous}</span>}
            </div>
          )
        })}
      </div>
    </Carte>
  )
}
