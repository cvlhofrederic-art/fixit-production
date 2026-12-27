import { Calculator, Download, ExternalLink, Landmark, Percent, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { TEXTES_DECLARATION } from '@/components/dashboard/comptabilite-textes-fiscaux'
import { baremeDeLImpot, fichierDeLaTva, telechargerCsv } from '@/hooks/dashboard/useComptabilite'
import { compte as compteDansLesTotaux, deLaPeriode, repartir, totalDesVentes, tvaDeductible, tvaParTaux, type DepenseComptable, type Vente } from '@/lib/btp/contabilidade'
import { useLocale } from '@/lib/i18n/context'
import { auCentime } from '@/lib/money'
import { ABSENT, compte, INSECABLE, joursEntre, moisSousColonne, nombre } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, phraseDuManque, type Manque } from '../commun/manque'
import { categorieEnMots } from './categories'
import { prochainesEcheances } from './echeances'
import { bulleDe, bulleDuRepere, JoursRestants, sansTvaConnue } from './morceaux'
import { dire, montant, taux, tvaInconnue, type Mots } from './mots'
import { periodeCompta, periodeEnMots, trimestreDe, type PeriodeChoisie } from './periode'
import { resultatAnnuel, type Contabilidade, type ResultatAnnuel } from './useContabilidade'

interface DeclarationProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
}

/** Nom de l'impôt sur les sociétés, selon le pays de la fiche. */
export const nomDeLImpot = (pays: Contabilidade['pays']): string => (pays === 'PT' ? 'IRC' : 'IS')

/** Onglet « Déclaration » : la TVA de la période, le calendrier fiscal et l'impôt estimé de l'année. */
export function Declaration({ donnees, periode }: Readonly<DeclarationProps>) {
  const isPt = useLocale() === 'pt'
  const { ventes, depensesDe, pays } = donnees
  const depenses = depensesDe(periodeCompta(periode))
  const comptees = estManque(ventes) ? ventes : deLaPeriode(ventes.filter(compteDansLesTotaux), periodeCompta(periode))

  const telecharger = () => {
    if (estManque(comptees) || estManque(depenses)) {
      toast.error(isPt ? 'Faltam faturas ou despesas: o ficheiro ficaria errado.' : 'Des factures ou des dépenses manquent : le fichier serait faux.')
      return
    }
    const { ttc, ht, tva, sansTva } = totalDesVentes(comptees)
    if (tva === null) {
      toast.error(`${tvaInconnue(sansTva, isPt)}. ${isPt ? 'O ficheiro ficaria errado.' : 'Le fichier serait faux.'}`)
      return
    }
    const contenu = fichierDeLaTva({ ttc, ht, collectee: tva, deductible: tvaDeductible(depenses) }, periodeEnMots(periode, isPt), isPt)
    telechargerCsv(`${isPt ? 'iva' : 'tva'}-${periodeDuFichier(periode)}.csv`, contenu)
  }
  return (
    <>
      <Indicateurs ventes={comptees} depenses={depenses} pays={pays} periode={periode} isPt={isPt} />
      <div className="cb-act">
        <a className="btn btn-y" href={TEXTES_DECLARATION[pays][isPt ? 'pt' : 'fr'].portail} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="i" aria-hidden="true" />{isPt ? 'Submeter declaração' : 'Soumettre la déclaration'}
        </a>
        <button type="button" className="btn" onClick={telecharger}><Download className="i" aria-hidden="true" />{isPt ? 'Descarregar CSV' : 'Télécharger CSV'}</button>
      </div>
      <div className="cb-top">
        <Calendrier donnees={donnees} isPt={isPt} />
        <Impot donnees={donnees} annee={periode.annee} isPt={isPt} />
      </div>
    </>
  )
}

/** « 2030-T4 », « 2030-12 », « 2030 ». */
function periodeDuFichier({ genre, annee, mois }: PeriodeChoisie): string {
  if (genre === 'mois') return `${annee}-${String(mois + 1).padStart(2, '0')}`
  return genre === 'trimestre' ? `${annee}-T${trimestreDe(mois) + 1}` : String(annee)
}

// ── TVA de la période ────────────────────────────────────────────────────────

interface IndicateursProps {
  ventes: readonly Vente[] | Manque
  depenses: readonly DepenseComptable[] | Manque
  pays: Contabilidade['pays']
  periode: PeriodeChoisie
  isPt: boolean
}

function Indicateurs({ ventes, depenses, pays, periode, isPt }: Readonly<IndicateursProps>) {
  return (
    <RangeeIndicateurs classe="cb-k3" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Landmark} libelle={isPt ? 'IVA cobrado' : 'TVA collectée'} {...collectee(ventes, periode, isPt)} />
      <Indicateur icone={Landmark} libelle={isPt ? 'IVA dedutível' : 'TVA déductible'} {...deductible(depenses, pays, isPt)} />
      <Solde ventes={ventes} depenses={depenses} isPt={isPt} />
    </RangeeIndicateurs>
  )
}

function collectee(ventes: IndicateursProps['ventes'], periode: PeriodeChoisie, isPt: boolean): Chiffres {
  if (estManque(ventes)) return indicateurAbsent(ventes, isPt)
  const { tva, sansTva } = totalDesVentes(ventes)
  if (tva === null) return sansTvaConnue(sansTva, isPt)
  return {
    valeur: montant(tva), legende: periodeEnMots(periode, isPt),
    graphique: {
      type: 'parts',
      elements: tvaParTaux(ventes).map(({ taux: un, montant: valeur }) => ({ valeur, bulle: bulleDuRepere(`${isPt ? 'Taxa' : 'Taux'}${INSECABLE}${taux(un)}${INSECABLE}%`, valeur) })),
    },
  }
}

function deductible(depenses: IndicateursProps['depenses'], pays: Contabilidade['pays'], isPt: boolean): Chiffres {
  if (estManque(depenses)) return indicateurAbsent(depenses, isPt)
  const parCategorie = repartir(depenses, ({ categorie }) => categorieEnMots(categorie, pays, isPt), ({ tva }) => tva ?? 0)
  // Une dépense de chantier n'apporte pas de TVA : la compter ici ferait croire l'inverse.
  const avecTva = depenses.filter(({ tva }) => tva !== null).length
  return {
    valeur: montant(tvaDeductible(depenses)), legende: compte(avecTva, isPt ? 'despesa' : 'dépense', isPt ? 'despesas' : 'dépenses', isPt),
    graphique: { type: 'parts', ton: 'd', elements: parCategorie.map(({ nom, montant: valeur }) => ({ valeur, bulle: bulleDe(nom, valeur) })) },
  }
}

/** La TVA d'une dépense de chantier n'est pas enregistrée : le solde est donc un peu trop haut, et l'écran le dit. */
function SensDuSolde({ sens, sansCelleDesChantiers, isPt }: Readonly<{ sens: string; sansCelleDesChantiers: boolean; isPt: boolean }>) {
  if (!sansCelleDesChantiers) return <span>{sens}</span>
  return (
    <span title={isPt ? 'O IVA das despesas de obra não está registado.' : "La TVA des dépenses de chantier n'est pas enregistrée."}>
      {`${sens} · ${isPt ? 'sem IVA das obras' : 'hors TVA des chantiers'}`}
    </span>
  )
}

/** Ce que la société doit à l'État, ou ce qu'il lui doit. */
function Solde({ ventes, depenses, isPt }: Readonly<Pick<IndicateursProps, 'ventes' | 'depenses' | 'isPt'>>) {
  const aPayer = isPt ? 'IVA a pagar' : 'TVA à payer'
  if (estManque(ventes)) return <Indicateur icone={Landmark} libelle={aPayer} {...indicateurAbsent(ventes, isPt)} />
  if (estManque(depenses)) return <Indicateur icone={Landmark} libelle={aPayer} {...indicateurAbsent(depenses, isPt)} />
  const { tva, sansTva } = totalDesVentes(ventes)
  if (tva === null) return <Indicateur icone={Landmark} libelle={aPayer} {...sansTvaConnue(sansTva, isPt)} />
  const deduite = tvaDeductible(depenses)
  const solde = auCentime(tva - deduite)
  const legende = (sens: string) => <SensDuSolde sens={sens} sansCelleDesChantiers={depenses.some(({ chantier }) => chantier !== undefined)} isPt={isPt} />
  if (solde < 0) {
    return (
      <Indicateur
        icone={Landmark} ton="ok" libelle={isPt ? 'Crédito de IVA' : 'Crédit de TVA'} valeur={montant(-solde)}
        legende={legende(isPt ? 'a reportar para o período seguinte' : 'à reporter sur la période suivante')}
      />
    )
  }
  return (
    <Indicateur
      icone={Landmark} ton={solde > 0 ? 'warn' : 'ok'} libelle={aPayer} valeur={montant(solde)}
      legende={legende(isPt ? 'a entregar ao Estado' : "à reverser à l'État")}
      graphique={{ type: 'parts', elements: [
        { couleur: 'd', valeur: deduite, bulle: bulleDe(isPt ? 'Dedutível' : 'Déductible', deduite) },
        { couleur: 'a', valeur: solde, bulle: bulleDe(isPt ? 'A pagar' : 'À payer', solde) },
      ] }}
    />
  )
}

// ── Calendrier fiscal ────────────────────────────────────────────────────────

/** Où vérifier les dates, que le logiciel ne reçoit d'aucune administration. */
const A_VERIFIER: Readonly<Record<Contabilidade['pays'], Mots>> = {
  PT: { pt: 'Datas indicativas: confirme no Portal das Finanças.', fr: `Dates indicatives${INSECABLE}: vérifiez sur le Portal das Finanças.` },
  FR: { pt: 'Datas indicativas: confirme em impots.gouv.fr.', fr: `Dates indicatives${INSECABLE}: vérifiez sur impots.gouv.fr.` },
}

function Calendrier({ donnees: { pays, aujourdhui }, isPt }: Readonly<{ donnees: Contabilidade; isPt: boolean }>) {
  return (
    <article className="card cb-cal">
      <h2 className="oc-h">{isPt ? 'Calendário fiscal' : 'Calendrier fiscal'}</h2>
      {prochainesEcheances(pays, aujourdhui).map(({ date, titre }) => (
        <div className="cb-ev" key={`${date.getTime()}-${titre.fr}`}>
          <span className="cb-d"><b>{String(date.getDate()).padStart(2, '0')}</b><small>{moisSousColonne(date, isPt)} {date.getFullYear()}</small></span>
          <span className="cb-evt"><b>{dire(titre, isPt)}</b></span>
          <JoursRestants jours={joursEntre(aujourdhui, date)} />
        </div>
      ))}
      <p className="cap">{dire(A_VERIFIER[pays], isPt)}</p>
    </article>
  )
}

// ── Impôt de l'année ─────────────────────────────────────────────────────────

/** Part de l'impôt estimé à mettre de côté, comme la maquette. */
const PROVISION = 0.25

function detailDuResultat({ recettes, depenses }: ResultatAnnuel, isPt: boolean): string {
  const [entrees, sorties] = [montant(recettes), montant(depenses)]
  return isPt ? `receitas ${entrees} − despesas ${sorties}, antes dos salários` : `recettes ${entrees} − dépenses ${sorties}, avant salaires`
}

function Impot({ donnees, annee, isPt }: Readonly<{ donnees: Contabilidade; annee: number; isPt: boolean }>) {
  const { pays } = donnees
  const nom = nomDeLImpot(pays)
  const resultat = resultatAnnuel(donnees, annee)
  const { reduit, general, plafond } = baremeDeLImpot(annee, pays)
  const [bas, haut] = [`${Math.round(reduit * 100)}${INSECABLE}%`, `${Math.round(general * 100)}${INSECABLE}%`]
  const limite = `${nombre(plafond)}${INSECABLE}€`
  // Une liste non lue : aucun chiffre, et la phrase qui dit ce qui manque.
  const chiffres = estManque(resultat) ? {
    icone: 'ok', resultat: ABSENT, detail: phraseDuManque(resultat, isPt), impot: ABSENT, provision: phraseDuManque(resultat, isPt),
  } : {
    icone: resultat.resultat < 0 ? 'bad' : 'ok', resultat: montant(resultat.resultat), detail: detailDuResultat(resultat, isPt), impot: montant(resultat.impot),
    provision: <>{isPt ? `Provisão aconselhada (25${INSECABLE}% do ${nom}):` : `Provision conseillée (25${INSECABLE}% de l'${nom})${INSECABLE}:`} <b>{montant(auCentime(resultat.impot * PROVISION))}</b></>,
  }
  return (
    <div className="cb-cards">
      <article className="card cb-k">
        <span className={`kpi-ic k-${chiffres.icone}`}><TrendingUp className="i" aria-hidden="true" /></span>
        <small>{isPt ? 'Resultado fiscal' : 'Résultat fiscal'} · {annee}</small>
        <b>{chiffres.resultat}</b>
        <span className="cap">{chiffres.detail}</span>
      </article>
      <article className="card cb-k">
        <span className="kpi-ic k-y"><Percent className="i" aria-hidden="true" /></span>
        <small>{isPt ? `Taxas de ${nom} (PME)` : `Taux d'${nom} (PME)`}</small>
        <b>{isPt ? `${bas} até ${limite} · ${haut} acima` : `${bas} jusqu'à ${limite} · ${haut} au-delà`}</b>
        <span className="cap">{isPt ? 'a confirmar com o contabilista' : 'à confirmer avec le comptable'}</span>
      </article>
      <article className="card cb-k">
        <span className="kpi-ic k-y"><Calculator className="i" aria-hidden="true" /></span>
        <small>{isPt ? `${nom} estimado` : `${nom} estimé`}</small>
        <b>{chiffres.impot}</b>
        <span className="cap">{chiffres.provision}</span>
      </article>
    </div>
  )
}
