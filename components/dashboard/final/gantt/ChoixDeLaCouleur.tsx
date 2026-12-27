'use client'

import { useId, type CSSProperties } from 'react'
import { Pipette } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COULEURS_DES_CHANTIERS } from '../commun/couleurs-chantiers'
import { Tuile } from '../commun/Etiquettes'
import { couleur } from '../commun/Frise'

/** Pastille d'une couleur libre, avant qu'on en choisisse une. */
const TOUTES_LES_COULEURS = 'conic-gradient(#ec4647, #f2a600, #00b894, #257de0, #6a4ce2, #ec4647)'
/** Même anneau que celui de la feuille autour d'une pastille cochée : ce champ de couleur n'est pas une case. */
const ANNEAU: CSSProperties = { boxShadow: '0 0 0 2px var(--card), 0 0 0 4px var(--ink)' }

/** Couleur d'une tâche : l'une des dix des chantiers, ou une autre au choix. */
export default function ChoixDeLaCouleur({ valeur, onChoisir }: Readonly<{ valeur: string; onChoisir: (couleur: string) => void }>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const libre = valeur !== '' && !COULEURS_DES_CHANTIERS.some((couleurConnue) => couleurConnue.valeur === valeur)
  const autre = isPt ? 'Outra cor' : 'Autre couleur'
  return (
    <div className="fld">
      <span className="lbl jn-h" id={id}><Tuile icone={Pipette} teinte="p" />{isPt ? 'Cor' : 'Couleur'}</span>
      <div className="tf-cores" role="radiogroup" aria-labelledby={id}>
        {COULEURS_DES_CHANTIERS.map(({ valeur: proposee, pt, fr }) => (
          <label key={proposee} className="tf-sw" style={couleur(proposee)} title={isPt ? pt : fr}>
            <input type="radio" name={id} value={proposee} checked={valeur === proposee} aria-label={isPt ? pt : fr} onChange={() => onChoisir(proposee)} />
            <span />
          </label>
        ))}
        <label className="tf-sw" style={couleur(libre ? valeur : TOUTES_LES_COULEURS)} title={autre}>
          <input type="color" value={valeur || COULEURS_DES_CHANTIERS[0].valeur} aria-label={autre} onChange={(e) => onChoisir(e.target.value)} />
          <span style={libre ? ANNEAU : undefined} />
        </label>
      </div>
    </div>
  )
}
