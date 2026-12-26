'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useActionsOutillage, type EnvoyerOutillage } from '@/hooks/dashboard/useOutillage'
import { useParId } from '@/hooks/dashboard/useInventaireOutillage'
import type { ContexteOutillage, OutilEcran } from '@/lib/btp/outillage-regles'
import { DEPOT, emplacementDuChoix, valeurChoix } from '@/lib/btp/outillage-emplacements'
import {
  groupesDEmplacements, lieuDe, nomDepot, nomEmplacement, nombreDeplaces, type ElementsParId, type OptionsEmplacement,
} from '@/lib/btp/outillage-ecran'
import { messageErreurOutillage } from '@/lib/btp/outillage-textes'

// Emplacements à l'écran (28/11/2026) : où est un élément, liste de choix (armazém, obras, pontos de obra, viaturas) et
// barre « Deslocar para… » d'une sélection.

const ICONES_LIEU: Readonly<Record<string, string>> = { viatura: '🚐 ', point: '📍 ' }

/** Où est un élément, en clair : pour un outil rangé dans une viatura, « 🚐 Carrinha · Moradia Gaia ». */
export function ouEst(o: OutilEcran, contexte: ContexteOutillage, isPt: boolean, parId: ElementsParId): string {
  const { type, texte } = lieuDe(o, contexte, isPt, parId)
  return `${ICONES_LIEU[type] ?? ''}${texte}`
}

interface PropsChoix extends OptionsEmplacement {
  contexte: ContexteOutillage
  isPt: boolean
  onChange: (valeur: string) => void
  ariaLabel?: string
  className?: string
}

/** Liste de choix d'un emplacement ; en filtre, une première option « Todas as localizações » (valeur vide). */
export function ChoixEmplacement({ contexte, isPt, valeur, onChange, sansViaturas, exclure, filtre, ariaLabel, className }: Readonly<PropsChoix>) {
  return (
    <select className={className ?? 'v5-fi'} value={valeur} onChange={e => onChange(e.target.value)} aria-label={ariaLabel}>
      {filtre && <option value="">{isPt ? 'Todas as localizações' : 'Tous les emplacements'}</option>}
      <option value={valeurChoix(DEPOT)}>{nomDepot(isPt)}</option>
      {groupesDEmplacements(contexte, isPt, { valeur, sansViaturas, exclure, filtre }).map(g => (
        <optgroup key={g.type} label={g.libelle}>
          {g.choix.length === 0 && <option value="" disabled>{g.vide}</option>}
          {g.choix.map(c => <option key={c.valeur} value={c.valeur}>{`${g.type === 'viatura' ? '🚐 ' : ''}${c.nom}${c.reference ? ` (${c.reference})` : ''}`}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

interface PropsBarre {
  ids: readonly string[]
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
  /** Après un déplacement réussi (vider la sélection). */
  onFait: () => void
  onAnnuler: () => void
  sansViaturas?: boolean
  exclure?: string
}

/** « 3 selecionadas · Deslocar para [Armazém] [Deslocar] » : déplace d'un coup les éléments choisis. */
export function BarreDeplacement({ ids, contexte, isPt, envoyer, recharger, onFait, onAnnuler, sansViaturas, exclure }: Readonly<PropsBarre>) {
  const [valeur, setValeur] = useState(valeurChoix(DEPOT))
  const { envoi, deplacer: envoyerAilleurs } = useActionsOutillage({ envoyer, recharger })
  const parId = useParId(contexte.outils)
  if (ids.length === 0) return null
  const n = ids.length

  async function deplacer() {
    const destination = emplacementDuChoix(valeur)
    const resultat = destination && await envoyerAilleurs(ids, destination)
    if (!resultat) return
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    const nom = nomEmplacement(destination, contexte, isPt, parId)
    const faits = nombreDeplaces(resultat.reponse, n)
    if (faits === 0) toast.success(isPt ? `Já estava tudo em « ${nom} ».` : `Tout était déjà à « ${nom} ».`)
    else if (faits === 1) toast.success(isPt ? `1 elemento deslocado para « ${nom} ».` : `1 élément déplacé vers « ${nom} ».`)
    else toast.success(isPt ? `${faits} elementos deslocados para « ${nom} ».` : `${faits} éléments déplacés vers « ${nom} ».`)
    onFait()
  }

  return (
    <div className="v5-al info" role="region" aria-label={isPt ? 'Deslocar a seleção' : 'Déplacer la sélection'} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <strong>{isPt ? `${n} selecionado${n > 1 ? 's' : ''}` : `${n} sélectionné${n > 1 ? 's' : ''}`}</strong>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
        {isPt ? 'Deslocar para' : 'Déplacer vers'}
        <ChoixEmplacement contexte={contexte} isPt={isPt} valeur={valeur} onChange={setValeur} sansViaturas={sansViaturas} exclure={exclure} className="v5-filter-sel" />
      </label>
      <button type="button" className="v5-btn v5-btn-sm v5-btn-p" disabled={envoi} onClick={() => { void deplacer() }}>{isPt ? 'Deslocar' : 'Déplacer'}</button>
      <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={onAnnuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>
    </div>
  )
}
