'use client'

import { useLocale } from '@/lib/i18n/context'
import type { TeinteTuile } from './Etiquettes'
import { ABSENT, euros, INSECABLE, pourcent } from './formats'
import { estManque, type Manque } from './manque'

/** Ce qu'un chantier a coûté dans une famille : main-d'œuvre, matériaux… Un poste non lu n'est pas un poste à zéro. */
export interface Poste {
  teinte: TeinteTuile
  pt: string
  fr: string
  cout: number | Manque
  /** Une partie du coût manque : « au moins 1 234 € ». */
  partiel?: boolean
  precision?: string
  /** Suite de la précision, trop longue pour la rangée : elle se lit au survol et à la voix. */
  suite?: string
  /** Nom trop long pour la rangée d'un petit téléphone : il passe à la ligne au lieu de pousser le montant hors de la carte. */
  nomLong?: boolean
}

interface BarreProps {
  postes: readonly Poste[]
  /** Ce que rapporte le chantier. */
  reference: number
  benefice: number
}

/** Les coûts l'un après l'autre, puis ce qui reste ; en perte, la barre entière est faite de coûts. */
export function BarreDesPostes({ postes, reference, benefice }: Readonly<BarreProps>) {
  const isPt = useLocale() === 'pt'
  const montants = postes.map(({ cout, ...poste }) => ({ ...poste, cout: estManque(cout) ? 0 : cout }))
  const total = Math.max(reference, montants.reduce((somme, { cout }) => somme + cout, 0))
  const largeur = (montant: number) => ({ width: `${((montant / total) * 100).toFixed(2)}%` })
  const deuxPoints = isPt ? ': ' : `${INSECABLE}: `
  return (
    <div className="fr-b" role="img" aria-label={montants.map(({ pt, fr, cout }) => `${isPt ? pt : fr}${deuxPoints}${euros(cout)}`).join(', ')}>
      {montants.filter(({ cout }) => cout > 0).map(({ teinte, cout }) => <i key={teinte} className={`tom tom-${teinte}`} style={largeur(cout)} />)}
      {benefice > 0 && <i className="lc" style={largeur(benefice)} />}
    </div>
  )
}

/** Un montant, « au moins » si une partie manque, un tiret s'il n'est pas lu. */
export function montantEnMots(montant: number | Manque, partiel: boolean, isPt: boolean): string {
  if (estManque(montant)) return ABSENT
  if (!partiel) return euros(montant)
  return `${isPt ? 'pelo menos' : 'au moins'} ${euros(montant)}`
}

/** Ligne d'une liste `.fr-l` : le poste, son montant et sa part de `reference`. */
export function LigneDePoste({ poste, reference }: Readonly<{ poste: Poste; reference: number | Manque }>) {
  const isPt = useLocale() === 'pt'
  const { teinte, pt, fr, cout, partiel = false, precision, suite, nomLong } = poste
  const part = !estManque(cout) && !estManque(reference) && cout > 0 && reference > 0 && !partiel ? pourcent((cout / reference) * 100) : ABSENT
  return (
    <li className={cout === 0 && !partiel ? 'z' : undefined}>
      <i className={`tom tom-${teinte}`} />
      <span style={nomLong ? { whiteSpace: 'normal' } : undefined}>{isPt ? pt : fr}</span>
      {precision && <small title={suite && `${precision}, ${suite}`}>{precision}{suite && <span className="ax-sr">{`, ${suite}`}</span>}</small>}
      <b>{montantEnMots(cout, partiel, isPt)}</b>
      <em>{part}</em>
    </li>
  )
}
