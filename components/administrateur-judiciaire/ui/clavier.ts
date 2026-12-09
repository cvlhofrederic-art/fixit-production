import type { KeyboardEvent } from 'react'

/** Éléments qui reçoivent le focus au clavier (fenêtres de dialogue, menu latéral). */
export const SELECTEUR_FOCUSABLES =
  'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Classe de la zone des messages (toasts) du module, rendue par ToastProvider (toast.tsx) au-dessus des fenêtres. Le piège
 * du focus d'une fenêtre ouverte (Modal.tsx) laisse Tab et Maj+Tab passer par cette zone, jusqu'au × de chaque message,
 * puis revenir dans la fenêtre (décision du 03/12/2026, point #934 · c4 (5)).
 */
export const CLASSE_ZONE_MESSAGES = 'vfx-toast-viewport'

/** Gestionnaire clavier : Entrée ou Espace déclenchent l'action (éléments cliquables non-boutons). */
export const surActivationClavier =
  (action: () => void) =>
  (evenement: KeyboardEvent): void => {
    if (evenement.key === 'Enter' || evenement.key === ' ') {
      evenement.preventDefault()
      action()
    }
  }
