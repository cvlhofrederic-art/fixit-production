'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import {
  abonnerDesignPro, designParDefaut, enregistrerDesignPro, lireDesignPro, relacherDesignPro, retenirDesignPro,
  type DesignPro, type EspaceDesign,
} from '@/lib/design-pro/preference'

/**
 * Design du tableau de bord pro dans un espace (société BTP ou artisan) et la fonction qui le change. Le rendu serveur et
 * l'hydratation prennent le design par défaut ; le choix enregistré s'applique juste après, pendant l'écran de
 * chargement du tableau de bord (rien de la coquille n'est encore affiché).
 */
export function useDesignPro(espace: EspaceDesign, ecran?: string): [DesignPro, (design: DesignPro) => boolean] {
  const lire = useCallback(() => lireDesignPro(espace, ecran), [espace, ecran])
  const auServeur = useCallback(() => designParDefaut(espace), [espace])
  const choisir = useCallback((design: DesignPro) => enregistrerDesignPro(design, espace), [espace])
  return [useSyncExternalStore(abonnerDesignPro, lire, auServeur), choisir]
}

/** Gestes qui montrent qu'on se sert de l'écran : appui, touche, saisie, fichier déposé. */
const GESTES = ['pointerdown', 'keydown', 'input', 'drop'] as const

/**
 * Design de l'écran ouvert (`affiche` : la coquille est à l'écran, chargement fini). Les deux designs d'une société n'ont
 * pas les mêmes écrans : en changer efface la saisie en cours. Dès le premier geste sur un écran, un choix fait ailleurs
 * (autre onglet, autre appareil, miroir relu en retard) attend donc l'écran suivant. L'artisan garde les mêmes écrans dans
 * les deux siens : tout choix s'y applique aussitôt.
 */
export function useDesignDeLEcran(espace: EspaceDesign, ecran: string, affiche: boolean): DesignPro {
  const [design] = useDesignPro(espace, ecran)
  useEffect(() => {
    if (espace !== 'societe' || !affiche) return undefined
    const retenir = () => retenirDesignPro(espace, ecran)
    for (const geste of GESTES) document.addEventListener(geste, retenir, { capture: true, passive: true })
    return () => {
      for (const geste of GESTES) document.removeEventListener(geste, retenir, { capture: true })
      relacherDesignPro()
    }
  }, [espace, ecran, affiche])
  return design
}
