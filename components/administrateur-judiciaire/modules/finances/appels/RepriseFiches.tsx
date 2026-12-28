'use client'

import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { libelleFicheEcartee, motifLisible, type FicheEcarteeDetaillee } from '@/lib/administrateur-judiciaire/domain/migration-d2'

/**
 * Bandeau « Reprendre les fiches » des écrans « Appels de fonds » et « Lots & copropriétaires » en données réelles :
 * sorti tel quel du panneau des avis (AvisAppelPanel) le 18/12/2026 pour servir aux deux écrans, sans changement de texte
 * ni de style. L'action du bouton : reprise-fiches.ts.
 */

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Une ligne par fiche écartée : « Lot <n°>, <nom> — <motif> ». */
function LignesEcartees({ ecartees, codeCopro }: Readonly<{ ecartees: readonly FicheEcarteeDetaillee[]; codeCopro: string }>) {
  return ecartees.map((e) => (
    <span key={e.coproprietaireId} style={{ display: 'block' }}>
      {libelleFicheEcartee({ ...e, motif: motifLisible(e.motif, codeCopro) })}
    </span>
  ))
}

/**
 * Bandeau de la reprise D2 (décision du 22/11/2026, point 10) : compte les seules fiches que la reprise créerait, nomme
 * celles qu'elle écarte avec leur motif (même Alert, une ligne par fiche) ; le bouton dit qu'il agit sur toutes les
 * copropriétés. Plus rien à reprendre : le bandeau « non reprise » et son bouton disparaissent ; les fiches écartées
 * restent nommées avec leur motif dans le même encadré, sans bouton (point 1 de la page de validation de la PR) ; aucune
 * fiche écartée : rien.
 */
export function RepriseFiches({
  nombre,
  ecartees,
  codeCopro,
  onReprendre,
}: Readonly<{ nombre: number; ecartees: readonly FicheEcarteeDetaillee[]; codeCopro: string; onReprendre: () => void }>) {
  const se = ecartees.length > 1 ? 's' : ''
  if (nombre === 0) {
    if (ecartees.length === 0) return null
    return (
      <Alert kind="" icon="info" title={`${pluriel(ecartees.length, 'fiche')} écartée${se} par la reprise`}>
        <LignesEcartees ecartees={ecartees} codeCopro={codeCopro} />
      </Alert>
    )
  }
  const s = nombre > 1 ? 's' : ''
  return (
    <Alert kind="" icon="info" title={`${nombre} fiche${s} copropriétaire non reprise${s} en identités, comptes et positions (D2)`}>
      <span style={{ display: 'block' }}>
        La reprise crée une identité, un compte et une position par ancienne fiche, pour toutes les copropriétés ; une
        indivision ou une vente reste à régulariser.
      </span>
      {ecartees.length > 0 && (
        <>
          <span style={{ display: 'block' }}>{`${pluriel(ecartees.length, 'fiche')} écartée${se} par la reprise :`}</span>
          <LignesEcartees ecartees={ecartees} codeCopro={codeCopro} />
        </>
      )}
      <button type="button" className="btn ghost sm" style={{ marginTop: 6 }} onClick={onReprendre}>
        <Icon name="refresh" />
        Reprendre les fiches de toutes les copropriétés
      </button>
    </Alert>
  )
}
