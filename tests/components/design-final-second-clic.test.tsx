/**
 * Double clic sur une ligne du design final : le premier clic ouvre une vue au même endroit, le second ne doit pas y
 * accepter une offre ni changer un statut (components/dashboard/final/commun/secondClic.ts).
 */
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr' }))

import { EcranFinal } from '@/components/dashboard/final/commun/EcranFinal'

/** Une liste, puis la fiche qui prend sa place : deux cadres, comme dans les demandes de prix et les appels d'offres. */
function Ecran({ accepter = vi.fn() }: Readonly<{ accepter?: () => void }>) {
  const [ouverte, setOuverte] = useState(false)
  if (ouverte) {
    return (
      <EcranFinal key="fiche">
        <button type="button" onClick={accepter}>Accepter</button>
        <label><input type="checkbox" />Relu</label>
      </EcranFinal>
    )
  }
  return <EcranFinal key="liste"><button type="button" onClick={() => setOuverte(true)}>Ouvrir la demande</button></EcranFinal>
}

const bouton = (name: string) => screen.getByRole('button', { name })

describe('double clic qui ouvre une vue', () => {
  it('le second clic n’agit pas sur la vue qui vient d’arriver ; un clic voulu, si', () => {
    const accepter = vi.fn()
    render(<Ecran accepter={accepter} />)
    fireEvent.click(bouton('Ouvrir la demande'), { detail: 1 })
    fireEvent.click(bouton('Accepter'), { detail: 2 })
    fireEvent.click(bouton('Accepter'), { detail: 3 })
    expect(accepter).not.toHaveBeenCalled()
    fireEvent.click(bouton('Accepter'), { detail: 1 })
    expect(accepter).toHaveBeenCalledOnce()
  })

  it('il ne coche rien non plus', () => {
    render(<Ecran />)
    fireEvent.click(bouton('Ouvrir la demande'), { detail: 1 })
    const case_ = screen.getByRole('checkbox', { name: 'Relu' })
    fireEvent.click(case_, { detail: 2 })
    expect(case_).not.toBeChecked()
    fireEvent.click(case_, { detail: 1 })
    expect(case_).toBeChecked()
  })

  it('au clavier, la vue répond tout de suite', () => {
    const accepter = vi.fn()
    render(<Ecran accepter={accepter} />)
    fireEvent.click(bouton('Ouvrir la demande'), { detail: 0 })
    fireEvent.click(bouton('Accepter'), { detail: 0 })
    expect(accepter).toHaveBeenCalledOnce()
  })

  it('premier clic donné ailleurs (menu du téléphone) : le second n’agit pas sur l’écran qui s’ouvre dessous', () => {
    const accepter = vi.fn()
    render(<EcranFinal><button type="button" onClick={accepter}>Accepter</button></EcranFinal>)
    fireEvent.click(bouton('Accepter'), { detail: 2 })
    expect(accepter).not.toHaveBeenCalled()
  })

  it('dans une vue déjà là, deux clics rapides comptent pour deux', () => {
    const suivant = vi.fn()
    render(<EcranFinal><button type="button" onClick={suivant}>Mois suivant</button></EcranFinal>)
    fireEvent.click(bouton('Mois suivant'), { detail: 1 })
    fireEvent.click(bouton('Mois suivant'), { detail: 2 })
    expect(suivant).toHaveBeenCalledTimes(2)
  })
})
