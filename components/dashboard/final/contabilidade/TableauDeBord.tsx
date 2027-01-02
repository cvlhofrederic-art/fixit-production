import { Calculator, CalendarClock, CircleCheck, Landmark, Receipt, ShoppingCart, TrendingUp } from 'lucide-react'
import { textesSociete } from '@/components/dashboard/comptabilite-textes-fiscaux'
import {
  compte as compteDansLesTotaux, deLaPeriode, depensesHT, parMois, repartir, totalDesVentes, tvaDeductible, type DepenseComptable, type Vente,
} from '@/lib/btp/contabilidade'
import { moisDeLAnnee } from '@/lib/btp/recettes'
import { useLocale } from '@/lib/i18n/context'
import { auCentime } from '@/lib/money'
import type { Artisan } from '@/lib/types'
import { classes, COUPER } from '../commun/classes'
import { Colonnes, TableauDesMois, type DetailDeColonne } from '../commun/Colonnes'
import { ABSENT, compte, joursEntre, jourMoisAnnee, moisEtAnnee, moisSousColonne } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, phraseDuManque, type Manque } from '../commun/manque'
import { COULEURS } from '../commun/traces'
import { categorieEnMots } from './categories'
import { prochainesEcheances } from './echeances'
import { barresDeLAnnee, bulleDe, JoursRestants, sansTvaConnue } from './morceaux'
import { JournalDesVentes, type JournalProps } from './JournalDesVentes'
import { montant, tvaInconnue } from './mots'
import { moisDeLaPeriode, periodeCompta, type PeriodeChoisie } from './periode'
import { resultatAnnuel, type Contabilidade } from './useContabilidade'

/** Barre des dépenses, à côté du jaune des ventes. */
const GRIS = '#BDBDB5'

interface TableauDeBordProps extends Pick<JournalProps, 'ouvrirFacture'> {
  donnees: Contabilidade
  periode: PeriodeChoisie
  artisan: Artisan
  /** Choisit le mois d'une colonne du graphique. */
  choisirMois: (mois: number) => void
  ouvrirDeclaration: () => void
}

/** Onglet « Tableau de bord » : les chiffres de la période, l'année mois par mois, l'impôt estimé et le journal des ventes. */
export function TableauDeBord({ donnees, periode, artisan, choisirMois, ouvrirDeclaration, ouvrirFacture }: Readonly<TableauDeBordProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <>
      <Indicateurs donnees={donnees} periode={periode} isPt={isPt} />
      <p className="cb-band">
        <CircleCheck className="i" aria-hidden="true" />
        <button type="button" onClick={ouvrirDeclaration} title={isPt ? 'Abrir a declaração' : 'Ouvrir la déclaration'}>
          {isPt ? 'Sujeito a IVA (regime normal)' : 'Assujetti à la TVA (régime normal)'}
        </button>
      </p>
      <div className="cb-top">
        <RecettesEtDepensesParMois donnees={donnees} periode={periode} isPt={isPt} choisir={choisirMois} />
        <Situation donnees={donnees} annee={periode.annee} artisan={artisan} isPt={isPt} />
      </div>
      <JournalDesVentes donnees={donnees} periode={periode} ouvrirFacture={ouvrirFacture} />
    </>
  )
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

interface BlocProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
  isPt: boolean
}

function Indicateurs({ donnees, periode, isPt }: Readonly<BlocProps>) {
  const { ventes, depensesDe, pays } = donnees
  const { annee } = periode
  const depenses = depensesDe(periodeCompta(periode))
  const parLesVentes = (calculer: (comptees: readonly Vente[]) => Chiffres): Chiffres =>
    (estManque(ventes) ? indicateurAbsent(ventes, isPt) : calculer(ventes.filter(compteDansLesTotaux)))

  const chiffreTtc = parLesVentes((comptees) => {
    const duMoment = deLaPeriode(comptees, periodeCompta(periode))
    const { ht, tva, ttc, sansTva } = totalDesVentes(duMoment)
    if (tva === null) return sansTvaConnue(sansTva, isPt)
    return {
      valeur: montant(ttc), legende: compte(duMoment.length, isPt ? 'documento' : 'document', isPt ? 'documentos' : 'documents', isPt),
      graphique: {
        type: 'parts',
        elements: [{ couleur: 'k0', valeur: ht, bulle: bulleDe(isPt ? 'Sem IVA' : 'HT', ht) }, { couleur: 'a', valeur: tva, bulle: bulleDe(isPt ? 'IVA' : 'TVA', tva) }],
      },
    }
  })
  const nomDeLaTva = isPt ? 'IVA:' : 'TVA :'
  const chiffreHt = parLesVentes((comptees) => {
    const { ht, tva, sansTva } = totalDesVentes(deLaPeriode(comptees, periodeCompta(periode)))
    const valeurs = parMois(comptees, annee, (vente) => vente.ht)
    return {
      valeur: montant(ht), legende: tva === null ? tvaInconnue(sansTva, isPt) : `${nomDeLaTva} ${montant(tva)}`,
      graphique: barresDeLAnnee(valeurs, periode, isPt),
    }
  })
  const resultatNet = parLesVentes((comptees) => {
    const depensesDeLAnnee = depensesDe({ annee })
    if (estManque(depenses)) return indicateurAbsent(depenses, isPt)
    const resultat = auCentime(totalDesVentes(deLaPeriode(comptees, periodeCompta(periode))).ht - depensesHT(depenses))
    const sorties = estManque(depensesDeLAnnee) ? [] : parMois(depensesDeLAnnee, annee, ({ ht }) => ht)
    const valeurs = parMois(comptees, annee, ({ ht }) => ht).map((ht, rang) => auCentime(ht - (sorties[rang] ?? 0)))
    return {
      ton: resultat < 0 ? 'bad' : 'ok', valeur: montant(resultat),
      legende: isPt ? 'receitas menos despesas, antes dos salários' : 'recettes moins dépenses, avant salaires',
      graphique: estManque(depensesDeLAnnee) ? null : barresDeLAnnee(valeurs, periode, isPt),
    }
  })
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Receipt} libelle={isPt ? 'Faturação c/IVA' : 'CA TTC'} {...chiffreTtc} />
      <Indicateur icone={Receipt} libelle={isPt ? 'Faturação s/IVA' : 'CA HT'} {...chiffreHt} />
      <Indicateur icone={ShoppingCart} libelle={isPt ? 'Despesas dedutíveis' : 'Dépenses déductibles'} {...depensesDeLaPeriode(depenses, pays, isPt)} />
      <Indicateur icone={TrendingUp} ton="ok" libelle={isPt ? 'Resultado líquido' : 'Résultat net'} {...resultatNet} />
    </RangeeIndicateurs>
  )
}

function depensesDeLaPeriode(depenses: readonly DepenseComptable[] | Manque, pays: Contabilidade['pays'], isPt: boolean): Chiffres {
  if (estManque(depenses)) return indicateurAbsent(depenses, isPt)
  const parCategorie = repartir(depenses, ({ categorie }) => categorieEnMots(categorie, pays, isPt), ({ ht }) => ht)
  return {
    valeur: montant(depensesHT(depenses)), legende: `${isPt ? 'IVA dedutível:' : 'TVA déductible :'} ${montant(tvaDeductible(depenses))}`,
    graphique: { type: 'parts', ton: 'd', elements: parCategorie.map(({ nom, montant: valeur }) => ({ valeur, bulle: bulleDe(nom, valeur) })) },
  }
}

// ── Recettes et dépenses par mois ────────────────────────────────────────────

interface Serie {
  cle: 'a' | 'b'
  valeurs: readonly number[]
  couleur: string
  legende: string
  libelle: string
}

/** Les deux séries lues en entier ; celle qui manque ne se dessine pas, plutôt que douze faux zéros. */
function seriesDeLAnnee({ ventes, depensesDe }: Contabilidade, annee: number, isPt: boolean): Serie[] {
  const depenses = depensesDe({ annee })
  const series: Serie[] = []
  if (!estManque(ventes)) {
    series.push({
      cle: 'a', valeurs: parMois(ventes.filter(compteDansLesTotaux), annee, ({ ht }) => ht), couleur: COULEURS.y,
      legende: isPt ? 'Faturação s/IVA' : 'CA HT', libelle: isPt ? 'Faturação s/IVA' : 'Facturé HT',
    })
  }
  if (!estManque(depenses)) {
    series.push({ cle: 'b', valeurs: parMois(depenses, annee, ({ ht }) => ht), couleur: GRIS, legende: isPt ? 'Despesas' : 'Dépenses', libelle: isPt ? 'Despesas' : 'Dépenses' })
  }
  return series
}

function RecettesEtDepensesParMois({ donnees, periode, isPt, choisir }: Readonly<BlocProps & { choisir: (mois: number) => void }>) {
  const { annee } = periode
  const series = seriesDeLAnnee(donnees, annee, isPt)
  const titre = `${isPt ? 'Receitas e despesas por mês' : 'Recettes et dépenses par mois'} · ${annee}`
  const mois = moisDeLAnnee(annee)
  const enAvant = moisDeLaPeriode(periode)
  const maximum = Math.max(1, ...series.flatMap(({ valeurs }) => valeurs))
  const detail = (rang: number): DetailDeColonne => {
    const [ventes, depenses] = series
    const ecart = depenses && auCentime(ventes.valeurs[rang] - depenses.valeurs[rang])
    return {
      titre: moisEtAnnee(mois[rang], isPt),
      lignes: series.map(({ couleur, libelle, valeurs }) => ({ couleur, libelle, valeur: montant(valeurs[rang]) })),
      bilan: ecart === undefined ? null : { libelle: isPt ? 'Resultado' : 'Résultat', valeur: montant(ecart), bon: ecart >= 0 },
    }
  }
  return (
    <article className="card cb-chart">
      <h2 className="card-t strong">{titre}</h2>
      <div className="rn-leg">{series.map(({ cle, legende }) => <span key={cle}><i className={cle} />{legende}</span>)}</div>
      {series.length === 0 ? <p className="vazio">{phraseDuManque(donnees.ventes as Manque, isPt)}</p> : (
        <Colonnes libelle={titre} nombre={mois.length} enCours={enAvant[enAvant.length - 1]} detail={detail} onChoisir={choisir} className={series.length > 1 ? 'cb-hist duo' : 'cb-hist'}>
          {(classeDe) => mois.map((un, rang) => (
            <div key={un.getTime()} className={classes('rn-col', enAvant.includes(rang) && 'on', classeDe(rang))}>
              <span className="ax-band" />
              <div className="rn-bars">{series.map(({ cle, valeurs }) => <i key={cle} className={cle} style={{ height: `${(Math.max(0, valeurs[rang]) / maximum) * 100}%` }} />)}</div>
              <small>{moisSousColonne(un, isPt)}</small>
            </div>
          ))}
        </Colonnes>
      )}
      {series.map(({ cle, valeurs, libelle }) => <TableauDesMois key={cle} titre={titre} mois={mois} valeurs={valeurs} libelle={libelle} />)}
    </article>
  )
}

// ── Situation fiscale ────────────────────────────────────────────────────────

/** Statut de la société, impôt estimé de l'année et prochaine déclaration de TVA. */
function Situation({ donnees, annee, artisan, isPt }: Readonly<{ donnees: Contabilidade; annee: number; artisan: Artisan; isPt: boolean }>) {
  const { pays, aujourdhui } = donnees
  const { statut, estime } = textesSociete(pays, isPt, annee, aujourdhui)
  const resultat = resultatAnnuel(donnees, annee)
  const declaration = prochainesEcheances(pays, aujourdhui).find(({ tva }) => tva)
  const identifiant = artisan.siret && `${pays === 'PT' ? 'NIPC' : 'SIRET'} ${artisan.siret}`
  return (
    <div className="cb-cards">
      <article className="card cb-k">
        <span className="kpi-ic k-y"><Landmark className="i" aria-hidden="true" /></span>
        <small>{isPt ? 'Estatuto fiscal' : 'Statut fiscal'}</small>
        <b>{pays === 'PT' && !isPt ? 'Entreprise de construction (comptabilité organisée)' : statut}</b>
        <span className="cap" style={COUPER}>{[artisan.company_name, identifiant].filter(Boolean).join(' · ')}</span>
      </article>
      <article className="card cb-k">
        <span className="kpi-ic k-y"><Calculator className="i" aria-hidden="true" /></span>
        <small>{estime} · {annee}</small>
        <b>{estManque(resultat) ? ABSENT : montant(resultat.impot)}</b>
        <span className="cap">{estManque(resultat) ? phraseDuManque(resultat, isPt) : <>{isPt ? 'sobre um resultado de' : 'sur un résultat de'} {montant(resultat.resultat)}{isPt ? ', antes dos salários' : ', avant salaires'}</>}</span>
      </article>
      {declaration && (
        <article className="card cb-k">
          <span className="kpi-ic k-y"><CalendarClock className="i" aria-hidden="true" /></span>
          <small>{isPt ? 'Próxima declaração' : 'Prochaine déclaration'}</small>
          <b>{isPt ? declaration.titre.pt : declaration.titre.fr}</b>
          <span className="cap cb-pd">
            <span>{isPt ? 'até' : "jusqu'au"} {jourMoisAnnee(declaration.date)}</span>
            <JoursRestants jours={joursEntre(aujourdhui, declaration.date)} />
          </span>
        </article>
      )}
    </div>
  )
}
