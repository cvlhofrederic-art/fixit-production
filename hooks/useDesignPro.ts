'use client'

import { useSyncExternalStore } from 'react'
import {
  abonnerDesignPro,
  DESIGN_PRO_PAR_DEFAUT,
  enregistrerDesignPro,
  lireDesignPro,
  type DesignPro,
} from '@/lib/design-pro/preference'

const designDuServeur = (): DesignPro => DESIGN_PRO_PAR_DEFAUT

/**
 * Design du tableau de bord pro choisi par le compte (« nouveau », « retro » ou « final ») et la fonction qui le change. Le rendu serveur et
 * l'hydratation prennent le design par défaut ; le choix enregistré s'applique juste après, pendant l'écran de
 * chargement du tableau de bord (rien de la coquille n'est encore affiché).
 */
export function useDesignPro(): [DesignPro, (design: DesignPro) => boolean] {
  const design = useSyncExternalStore(abonnerDesignPro, lireDesignPro, designDuServeur)
  return [design, enregistrerDesignPro]
}
