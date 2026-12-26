'use client'

import { useBulle } from '../commun/Bulle'
import { CarteBarres, type BarreDeCarte } from '../commun/CarteBarres'
import { classes } from '../commun/classes'
import { Colonnes, type DetailDeColonne } from '../commun/Colonnes'
import { ABSENT, euros, nomCourt, POINT, pourcent } from '../commun/formats'
import { ficheDuChantier } from '../commun/ficheDuChantier'
import { estManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { COULEURS } from '../commun/traces'
import type { LigneRentabilite } from './lignes'
import { ecartDit } from './mots'

const PREVU = '#D3D3CC'
const REALISE = '#FFD200'
const DEPASSE = '#E5484D'

/** Au-delà, les colonnes ne se lisent plus ; les barres non plus. */
const COLONNES = 6
const BARRES = 7
/** Échelle des marges : une barre pleine vaut au moins 40 %. */
const MARGE_PLEINE = 40

interface GraphiquesProps {
  lignes: readonly LigneRentabilite[]
  /** Montre un chantier dans l'écran Chantiers ; absent si ce compte ne l'ouvre pas. */
  voirChantier?: (id: string) => void
  isPt: boolean
}

/** Budget prévu et réalisé des premiers chantiers, puis les marges de ceux qui sont en cours. */
export default function Graphiques({ lignes, voirChantier, isPt }: Readonly<GraphiquesProps>) {
  const barres = margesEnCours(lignes, isPt)
  const previsions = <PrevuEtRealise lignes={lignes.slice(0, COLONNES)} voirChantier={voirChantier} isPt={isPt} />
  if (barres.length === 0) return <div className="rn-top so">{previsions}</div>
  return (
    <section className="es-r2 rn-g2">
      {previsions}
      <CarteBarres
        titre={isPt ? 'Margem das obras em curso' : 'Marge des chantiers en cours'}
        sousTitre={isPt ? 'Margem real, custos e encargos incluídos' : 'Marge réelle, coûts et charges compris'}
        barres={barres} maximum={Math.max(MARGE_PLEINE, ...barres.map(({ valeur }) => valeur))}
      />
    </section>
  )
}

const depasse = ({ ecart }: LigneRentabilite): boolean => ecart !== null && ecart > 0
const montantConnu = (montant: LigneRentabilite['realise'] | null): number => (montant === null || estManque(montant) ? 0 : montant)

function PrevuEtRealise({ lignes, voirChantier, isPt }: Readonly<GraphiquesProps>) {
  const { ouvrir, bulle } = useBulle((id: string) => {
    const ligne = lignes.find(({ chantier }) => chantier.id === id)
    return ligne && { fiches: [ficheDuChantier(ligne.chantier, { isPt, voir: voirChantier })] }
  })
  const titre = isPt ? 'Orçamento previsto vs realizado' : 'Budget prévu vs réalisé'
  const maximum = Math.max(1, ...lignes.flatMap(({ budget, realise }) => [montantConnu(budget), montantConnu(realise)]))
  const hauteur = (montant: number) => ({ height: `${((montant / maximum) * 100).toFixed(1)}%` })
  return (
    <article className="card rn-ch">
      <h2 className="card-t strong">{titre}</h2>
      <div className="rn-leg">
        <span><i className="p" />{isPt ? 'Previsto' : 'Prévu'}</span>
        <span><i className="a" />{isPt ? 'Realizado' : 'Réalisé'}</span>
        {lignes.some(depasse) && <span><i className="over" />{isPt ? 'Acima do previsto' : 'Au-dessus du prévu'}</span>}
      </div>
      <Colonnes
        libelle={titre} nombre={lignes.length} enCours={0} className="rn-hist duo"
        detail={(rang) => detailDe(lignes[rang], isPt)} onOuvrir={(rang, ancre) => ouvrir(lignes[rang].chantier.id, ancre)}
      >
        {(classeDe) => lignes.map((ligne, rang) => (
          <div key={ligne.chantier.id} className={classes('rn-col', classeDe(rang))}>
            <span className="ax-band" />
            <div className="rn-bars">
              {/* Sans montant connu, pas de barre : la feuille en dessinerait une à zéro. */}
              {ligne.budget !== null && <i className="p" style={hauteur(ligne.budget)} />}
              {!estManque(ligne.realise) && <i className={classes('a', depasse(ligne) && 'over')} style={hauteur(ligne.realise)} />}
            </div>
            <small className="ax-abre">{ligne.chantier.numero ?? nomCourt(ligne.chantier.titre)}</small>
          </div>
        ))}
      </Colonnes>
      {bulle}
    </article>
  )
}

function detailDe(ligne: LigneRentabilite, isPt: boolean): DetailDeColonne {
  const { chantier: { numero, titre }, budget, realise, ecart } = ligne
  return {
    titre: numero ?? nomCourt(titre),
    lignes: [
      { couleur: PREVU, libelle: isPt ? 'Previsto' : 'Prévu', valeur: budget === null ? ABSENT : euros(budget) },
      { couleur: depasse(ligne) ? DEPASSE : REALISE, libelle: isPt ? 'Realizado' : 'Réalisé', valeur: estManque(realise) ? ABSENT : euros(realise) },
    ],
    bilan: ecart === null ? null : { libelle: isPt ? 'Desvio' : 'Écart', valeur: ecartDit(ecart), bon: ecart <= 0 },
  }
}

function couleurDeLaMarge(marge: number, prevue: number | null): string {
  if (marge < 0) return COULEURS.r
  return prevue === null || marge >= prevue ? COULEURS.g : COULEURS.a
}

/** Marges des chantiers en cours, de la meilleure à la moins bonne. */
function margesEnCours(lignes: readonly LigneRentabilite[], isPt: boolean): BarreDeCarte[] {
  const connues = lignes.flatMap(({ chantier, margePrevue, resultat }) => {
    const marge = estManque(resultat) ? null : resultat.marge
    return chantier.statut === 'En cours' && marge !== null ? [{ chantier, margePrevue, marge }] : []
  })
  return connues.sort((a, b) => b.marge - a.marge).slice(0, BARRES).map(({ chantier: { id, numero, titre }, margePrevue, marge }) => {
    const { icone, teinte } = metierDe(titre)
    return {
      cle: id, icone, teinte, couleur: couleurDeLaMarge(marge, margePrevue), libelle: nomCourt(titre),
      precision: [numero, margePrevue !== null && `${isPt ? 'previsto' : 'prévu'} ${pourcent(margePrevue)}`].filter(Boolean).join(POINT),
      texte: <span className={marge < 0 ? 'neg' : undefined}>{pourcent(marge)}</span>, valeur: Math.max(0, marge),
    }
  })
}
