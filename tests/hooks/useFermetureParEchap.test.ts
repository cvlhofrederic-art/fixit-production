// tests/hooks/useFermetureParEchap.test.ts
//
// Fermeture d'une fenêtre modale à la touche Échap (hooks/useFermetureParEchap.ts), ajoutée le 18/12/2026 aux fenêtres
// du tableau de bord pro qui ne se fermaient qu'à la souris (Contrats, demandes de devis pro, Chantiers, Équipes,
// choix de facturation d'un devis, acompte et avoir rapides).
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'

const touche = (key: string, traitee = false) => {
  const evenement = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  if (traitee) evenement.preventDefault()
  document.body.dispatchEvent(evenement)
}

describe('useFermetureParEchap', () => {
  it('fenêtre ouverte : Échap la ferme, les autres touches non', () => {
    const fermer = vi.fn()
    renderHook(() => useFermetureParEchap(true, fermer))
    touche('Enter')
    touche('a')
    expect(fermer).not.toHaveBeenCalled()
    touche('Escape')
    expect(fermer).toHaveBeenCalledTimes(1)
  })

  it('fenêtre fermée : Échap ne fait rien', () => {
    const fermer = vi.fn()
    renderHook(() => useFermetureParEchap(false, fermer))
    touche('Escape')
    expect(fermer).not.toHaveBeenCalled()
  })

  it('Échap déjà traitée par un champ de la fenêtre (liste ouverte, saisie annulée) : la fenêtre reste', () => {
    const fermer = vi.fn()
    renderHook(() => useFermetureParEchap(true, fermer))
    touche('Escape', true)
    expect(fermer).not.toHaveBeenCalled()
  })

  it('fenêtre refermée ou écran quitté : plus d’écoute', () => {
    const fermer = vi.fn()
    const { rerender, unmount } = renderHook(({ ouverte }) => useFermetureParEchap(ouverte, fermer), { initialProps: { ouverte: true } })
    rerender({ ouverte: false })
    touche('Escape')
    rerender({ ouverte: true })
    unmount()
    touche('Escape')
    expect(fermer).not.toHaveBeenCalled()
  })
})
