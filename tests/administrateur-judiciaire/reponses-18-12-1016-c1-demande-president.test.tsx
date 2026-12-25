import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { HonorairesTaxationModule } from '@/components/administrateur-judiciaire/modules/mandat/HonorairesTaxation'
import { ToastContext, ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Réponse du référent métier du 18/12/2026 (#1016 · c1 A, qui répond aussi à #1016 · c0) : le document ouvert par
 * « Déposer la demande au président » s'appelle « Demande de fixation des honoraires » (fenêtre) et « Demande au
 * président » (titre du document) ; le message du recouvrement dit « Sur le fondement de l'ordonnance du président ».
 * Rien d'autre ne change.
 */

const texteDe = (element: Element | null): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function rendreHonoraires(enveloppe: (enfant: ReactNode) => ReactNode): Promise<void> {
  useSelectionDossier.setState({ code: 'LM', coproprietaireId: null })
  await act(async () => {
    render(enveloppe(<HonorairesTaxationModule />))
  })
}

async function rendreAvecPush() {
  const push = vi.fn()
  await rendreHonoraires((enfant) => (
    <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>{enfant}</ToastContext.Provider>
  ))
  return push
}

const cliquer = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))

describe('Document du dépôt et message du recouvrement (#1016 · c1 A)', () => {
  it('« Déposer la demande au président » : fenêtre « Demande de fixation des honoraires », document « Demande au président », le reste inchangé', async () => {
    const push = await rendreAvecPush()
    cliquer('Déposer la demande au président')
    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0][0]).toEqual({
      kind: 'doc',
      icon: 'coin',
      title: 'Demande de fixation des honoraires',
      eyebrow: 'Syndic judiciaire · Cabinet Delaunay',
      docTitle: 'Demande au président',
      meta: 'Président du tribunal judiciaire',
      lines: [
        { h: 'Décompte' },
        { k: 'Heures', v: '42 h' },
        { k: 'Taux horaire', v: '180\u00A0€ HT' },
        { k: 'Honoraires', v: '7\u00A0560\u00A0€ HT' },
      ],
    })
  })

  it("« Recouvrer après l'ordonnance » : « Recouvrement engagé », sur le fondement de l'ordonnance du président", async () => {
    const push = await rendreAvecPush()
    cliquer("Recouvrer après l'ordonnance")
    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0][0]).toEqual({
      kind: 'info',
      title: 'Recouvrement engagé',
      desc: "Sur le fondement de l'ordonnance du président",
    })
  })

  it('aucun des deux appels ne contient « taxation »', async () => {
    const push = await rendreAvecPush()
    cliquer('Déposer la demande au président')
    cliquer("Recouvrer après l'ordonnance")
    expect(push).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(push.mock.calls)).not.toContain('taxation')
  })

  it('rendu réel : nom de la fenêtre, titre du document, puis message ; plus de « taxation » à l’écran', async () => {
    await rendreHonoraires((enfant) => <ToastProvider>{enfant}</ToastProvider>)
    cliquer('Déposer la demande au président')
    expect(screen.getByRole('dialog', { name: 'Demande de fixation des honoraires' })).toBeTruthy()
    expect(texteDe(document.querySelector('.gendoc-h1'))).toBe('Demande au président')
    cliquer("Recouvrer après l'ordonnance")
    expect(texteDe(document.querySelector('.vfx-toast__title'))).toBe('Recouvrement engagé')
    expect(texteDe(document.querySelector('.vfx-toast__desc'))).toBe("Sur le fondement de l'ordonnance du président")
    expect(document.body.textContent).not.toContain('taxation')
  })
})
