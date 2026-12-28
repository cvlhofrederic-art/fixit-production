'use client'

import { useCallback, useEffect, useState } from 'react'
import { cleDesDepenses, type Expense } from '@/hooks/dashboard/useComptabilite'
import type { DepenseEnregistree } from '@/lib/btp/contabilidade'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { ecrireOuRien } from '../commun/stockage'

/** Copie remise par le miroir du serveur, ou dépense écrite par un autre onglet. */
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, 'storage']

/** Les dépenses gardées par ce navigateur, telles qu'elles y sont ; null si la copie ne se lit pas. */
function lire(cle: string): unknown[] | null {
  try {
    const lues: unknown = JSON.parse(localStorage.getItem(cle) ?? '[]')
    return Array.isArray(lues) ? lues : null
  } catch (erreur) {
    console.error('[contabilidade] dépenses illisibles dans ce navigateur :', erreur)
    return null
  }
}

/** Rang de cette dépense. D'anciennes n'ont pas d'identifiant : la ligne même d'abord, puis celle qu'un autre onglet a changée. */
function rangDe(relues: readonly unknown[], depense: DepenseEnregistree): number {
  const texte = JSON.stringify(depense)
  const rang = relues.findIndex((ligne) => JSON.stringify(ligne) === texte)
  return rang === -1 && depense.id ? relues.findIndex((ligne) => (ligne as DepenseEnregistree | null)?.id === depense.id) : rang
}

export interface DepensesDuNavigateur {
  /** null : la copie de ce navigateur ne se lit pas. Elle reste telle quelle, rien ne s'écrit par-dessus. */
  lignes: readonly unknown[] | null
  /** Faux si le navigateur n'a pas pu enregistrer : rien n'a changé. */
  ajouter: (depense: Required<Expense>) => boolean
  supprimer: (depense: DepenseEnregistree) => boolean
}

/**
 * Dépenses saisies dans la Comptabilité (`fixit_expenses_<fiche>`), à la forme de toujours. La liste est relue juste avant
 * chaque écriture : une dépense ajoutée entre-temps, par un autre onglet ou par le miroir du serveur, n'est pas effacée.
 */
export function useDepensesDuNavigateur(idFiche: string): DepensesDuNavigateur {
  const cle = cleDesDepenses(idFiche)
  const [lues, setLues] = useState(() => ({ cle, lignes: lire(cle) }))
  // Une autre fiche : sa propre copie, dès le premier rendu.
  if (lues.cle !== cle) setLues({ cle, lignes: lire(cle) })
  const relire = useCallback(() => setLues({ cle, lignes: lire(cle) }), [cle])
  useEffect(() => {
    ARRIVEES.forEach((arrivee) => globalThis.addEventListener(arrivee, relire))
    return () => ARRIVEES.forEach((arrivee) => globalThis.removeEventListener(arrivee, relire))
  }, [relire])

  const ecrire = (changer: (relues: readonly unknown[]) => unknown[]): boolean => {
    const relues = lire(cle)
    if (relues === null) return false
    const nouvelles = changer(relues)
    const ecrites = ecrireOuRien([cle], () => localStorage.setItem(cle, JSON.stringify(nouvelles)))
    if (ecrites) setLues({ cle, lignes: nouvelles })
    return ecrites
  }
  return {
    lignes: lues.lignes,
    ajouter: (depense) => ecrire((relues) => [...relues, depense]),
    supprimer: (depense) => ecrire((relues) => {
      const rang = rangDe(relues, depense)
      return relues.filter((_, i) => i !== rang)
    }),
  }
}
