'use client'

import { UserRound } from 'lucide-react'
import type { ResumeContas } from '@/lib/btp/contas'
import { moisDeLAnnee } from '@/lib/btp/recettes'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { CarteBarres } from '../commun/CarteBarres'
import { classes } from '../commun/classes'
import { Colonnes, detailDuMois, TableauDesMois, type DetailDeColonne } from '../commun/Colonnes'
import { euros, moisSousColonne, POINT } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { COULEURS } from '../commun/traces'
import { depensesEnMots, nomDeLaCategorie, TUILES } from './textes'

interface DepensesParMoisProps {
  annee: number
  /** Rang du mois affiché. */
  mois: number
  /** Dernier mois qui s'ouvre : celui d'aujourd'hui, ou décembre d'une année passée. */
  dernier: number
  totaux: readonly number[] | null
  nonLue: boolean
  relire: () => void
  ouvrirMois: (rang: number) => void
}

/** Au plus petit téléphone, la largeur des noms de mois pousserait décembre hors de la carte. */
const DOUZE_PAREILLES = { minWidth: 0 }

/** Ce que l'équipe a dépensé chaque mois de l'année ; un mois passé s'ouvre par son nom. */
export function DepensesParMois({ annee, mois, dernier, totaux, nonLue, relire, ouvrirMois }: Readonly<DepensesParMoisProps>) {
  const isPt = useLocale() === 'pt'
  const titre = `${isPt ? 'Despesas por mês' : 'Dépenses par mois'} · ${annee}`
  if (!totaux || nonLue) {
    return (
      <Carte titre={titre} fort className="cb-chart mt">
        {nonLue ? <AnneeNonLue relire={relire} isPt={isPt} /> : <p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>}
      </Carte>
    )
  }
  const jours = moisDeLAnnee(annee)
  const serie = { mois: jours, valeurs: totaux, libelle: isPt ? 'Gasto' : 'Dépensé' }
  const maximum = Math.max(1, ...totaux)
  const total = totaux.reduce((somme, duMois) => somme + duMois, 0)
  const sOuvre = (rang: number) => rang <= dernier && rang !== mois
  const detail = (rang: number): DetailDeColonne => {
    const { bilan, ...duMois } = detailDuMois({ ...serie, couleur: COULEURS.y }, rang, isPt)
    // Dépenser plus que le mois d'avant n'est ni bien ni mal ; un mois à venir n'a rien à comparer.
    return { ...duMois, bilan: rang <= dernier && bilan ? { ...bilan, bon: undefined } : null }
  }
  return (
    <Carte titre={titre} fort className="cb-chart mt" droite={<span className="cap">Total {euros(total)}</span>}>
      <Colonnes
        libelle={titre} nombre={jours.length} enCours={mois} detail={detail} className="cb-hist"
        onOuvrir={(rang) => { if (sOuvre(rang)) ouvrirMois(rang) }}
      >
        {(classeDe) => totaux.map((valeur, i) => (
          <div key={jours[i].getTime()} className={classes('rn-col', i === mois && 'on', classeDe(i))} style={DOUZE_PAREILLES}>
            <span className="ax-band" />
            <div className="rn-bars"><i className="a" style={{ height: `${(Math.max(0, valeur) / maximum) * 100}%` }} /></div>
            <small className={sOuvre(i) ? 'ax-abre' : undefined}>{moisSousColonne(jours[i], isPt)}</small>
          </div>
        ))}
      </Colonnes>
      <TableauDesMois titre={titre} {...serie} />
    </Carte>
  )
}

/** Le mois affiché, lui, est peut-être lu : seule cette carte le dit. */
function AnneeNonLue({ relire, isPt }: Readonly<{ relire: () => void; isPt: boolean }>) {
  return (
    <>
      <p className="vazio" role="alert">{phraseDuManque('non lue', isPt)}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={relire}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </>
  )
}

/** Où part l'argent du mois : par catégorie, et par personne pour qui tient les comptes. */
export function RepartitionDuMois({ resume, gestion }: Readonly<{ resume: ResumeContas; gestion: boolean }>) {
  const isPt = useLocale() === 'pt'
  const parCategorie = (
    <CarteBarres
      titre={isPt ? 'Por categoria' : 'Par catégorie'}
      barres={resume.parCategorie.map(({ categorie, total, nombre }) => ({
        cle: categorie, ...TUILES[categorie], libelle: nomDeLaCategorie(categorie, isPt), precision: depensesEnMots(nombre, isPt), texte: euros(total), valeur: total,
      }))}
    />
  )
  if (!gestion) return <section className="mt">{parCategorie}</section>
  return (
    <section className="es-r2 mt">
      {parCategorie}
      <CarteBarres
        titre={isPt ? 'Por colaborador' : 'Par employé'}
        barres={resume.parEmploye.map(({ cle, nom, total, aRembourser, nombre }) => ({
          cle, icone: UserRound, teinte: 'v', libelle: nom, precision: [depensesEnMots(nombre, isPt), aRembourser > 0 && resteDu(aRembourser, isPt)].filter(Boolean).join(POINT),
          texte: euros(total), valeur: total,
        }))}
      />
    </section>
  )
}

const resteDu = (montant: number, isPt: boolean): string => (isPt ? `dos quais ${euros(montant)} a reembolsar` : `dont ${euros(montant)} à rembourser`)
