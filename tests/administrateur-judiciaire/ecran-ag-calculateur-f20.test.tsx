import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalculateurMajorite } from '@/components/administrateur-judiciaire/modules/mandat/CalculateurMajorite'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'

/**
 * Décision du 30/11/2026 (questions produit, F20) : le calculateur de majorités de l'écran d'AG n'annonce plus rien de
 * contraire aux art. 25-1 et 26-1 de la loi de 1965 (relus sur Légifrance le 02/12/2026). Il ne connaît ni la nature de
 * la décision ni le nombre de membres présents, représentés ou ayant voté par correspondance : il énonce la condition.
 */

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

afterEach(cleanup)

describe('F20 — calculateur de majorités à l’écran', () => {
  const saisir = (libelle: string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })

  it('art. 25, sous le tiers : la nouvelle assemblée n’est annoncée que pour les travaux du f de l’art. 25', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    saisir('Voix pour', '3000')
    saisir('Voix contre', '6000')
    const resultat = screen.getByText('Art. 25-1').parentElement as HTMLElement
    expect(resultat.textContent).toBe(
      "Art. 25-1 · Moins du tiers des voix : pas de second vote immédiat. Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.",
    )
  })

  it('art. 25, au moins le tiers : second vote immédiat (inchangé)', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    saisir('Voix pour', '4000')
    saisir('Voix contre', '5000')
    expect((screen.getByText('Art. 25-1').parentElement as HTMLElement).textContent).toBe(
      "Art. 25-1 · Au moins le tiers des voix : second vote immédiat à la majorité de l'art. 24.",
    )
  })

  it('art. 26 : l’écran ne connaît que les copropriétaires enregistrés, il énonce la condition au lieu de conclure', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Majorité' }), { target: { value: 'art26' } })
    saisir('Voix pour', '4000')
    saisir('Voix contre', '4000')
    saisir('Copropriétaires pour (nombre)', '20')
    const resultat = () => (screen.getByText('Art. 26-1').parentElement as HTMLElement).textContent
    expect(resultat()).toBe(
      "Art. 26-1 · Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1), si le nombre de copropriétaires pour (20) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (40 au plus) : à vérifier sur la feuille de présence.",
    )
    saisir('Copropriétaires pour (nombre)', '12')
    expect(resultat()).toMatch(/si le nombre de copropriétaires pour \(12\) atteint la moitié des membres présents, représentés ou ayant voté par correspondance \(24 au plus\) : à vérifier sur la feuille de présence\./)
    saisir('Voix pour', '3000')
    expect(resultat()).toBe("Art. 26-1 · Conditions de l'art. 26-1 non réunies.")
  })
})
