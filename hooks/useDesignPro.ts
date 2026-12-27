'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { abonnerDesignPro, designParDefaut, enregistrerDesignPro, lireDesignPro, type DesignPro, type EspaceDesign } from '@/lib/design-pro/preference'

/**
 * Design du tableau de bord pro dans un espace (société BTP ou artisan) et la fonction qui le change. Le rendu serveur et
 * l'hydratation prennent le design par défaut ; le choix enregistré s'applique juste après, pendant l'écran de
 * chargement du tableau de bord (rien de la coquille n'est encore affiché).
 */
export function useDesignPro(espace: EspaceDesign): [DesignPro, (design: DesignPro) => boolean] {
  const lire = useCallback(() => lireDesignPro(espace), [espace])
  const auServeur = useCallback(() => designParDefaut(espace), [espace])
  const choisir = useCallback((design: DesignPro) => enregistrerDesignPro(design, espace), [espace])
  return [useSyncExternalStore(abonnerDesignPro, lire, auServeur), choisir]
}
