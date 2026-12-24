/** Changement d'écran du design final (commun/arrivee.ts) : l'écran s'ouvre en haut et prend le focus, comme dans la maquette. */
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useArriveeSurEcran, ZONE_FOCALISABLE } from '@/components/dashboard/final/commun/arrivee'

/** `prend` : ce qui prend lui-même le focus en s'affichant. */
function Page({ ecran, actif = true, prend }: Readonly<{ ecran: string; actif?: boolean; prend?: 'champ' | 'fenetre' | 'alerte' }>) {
  const zone = useRef<HTMLElement>(null)
  const { reouvertures, rouvrir } = useArriveeSurEcran(zone, ecran, actif)
  return (
    <>
      <button type="button">Menu</button>
      <button type="button" onClick={() => { rouvrir('home') }}>Rouvrir l’accueil, {reouvertures}</button>
      <main ref={zone} {...(actif && ZONE_FOCALISABLE)}><input aria-label="Champ" ref={(e) => { if (prend === 'champ') e?.focus() }} /></main>
      <div role="dialog"><button type="button" ref={(e) => { if (prend === 'fenetre') e?.focus() }}>Fermer</button></div>
      <div role="alertdialog"><button type="button" ref={(e) => { if (prend === 'alerte') e?.focus() }}>Annuler</button></div>
    </>
  )
}
const zone = () => screen.getByRole('main')
const ouvrir = (props: Parameters<typeof Page>[0]) => {
  const rendu = render(<Page {...props} />)
  screen.getByRole('button', { name: 'Menu' }).focus()
  zone().scrollTop = 300
  return rendu
}

describe('changement d’écran', () => {
  it('revient en haut et prend le focus sans défiler', () => {
    const { rerender } = ouvrir({ ecran: 'home' })
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    rerender(<Page ecran="chantiers" />)
    expect(zone().scrollTop).toBe(0)
    expect(zone()).toHaveFocus()
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]])
    expect(zone()).toHaveStyle({ outline: 'none' })
    focus.mockRestore()
  })

  it('à l’ouverture de la page, ou au même écran : rien ne bouge', () => {
    const { rerender } = ouvrir({ ecran: 'home' })
    rerender(<Page ecran="home" />)
    expect(zone().scrollTop).toBe(300)
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()
  })

  it('autre design : ni défilement ni focus, même quand le design final s’allume ensuite', () => {
    const { rerender } = ouvrir({ ecran: 'home', actif: false })
    rerender(<Page ecran="chantiers" actif={false} />)
    rerender(<Page ecran="chantiers" />)
    expect(zone().scrollTop).toBe(300)
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()
  })

  it.each([
    ['un champ du nouvel écran', 'champ', 'textbox', 'Champ'],
    ['une fenêtre ouverte', 'fenetre', 'button', 'Fermer'],
    ['une fenêtre de confirmation (déconnexion, suppression)', 'alerte', 'button', 'Annuler'],
  ] as const)('%s qui a déjà pris le focus le garde', (_cas, prend, role, name) => {
    const { rerender } = ouvrir({ ecran: 'home' })
    rerender(<Page ecran="chantiers" prend={prend} />)
    expect(zone().scrollTop).toBe(0)
    expect(screen.getByRole(role, { name })).toHaveFocus()
  })

  it.each([
    ['l’écran affiché est rouvert : retour en haut, focus laissé où il est', 'home', true, 0, 1],
    ['un autre écran est affiché : l’ouvrir suffit', 'chantiers', true, 300, 0],
    ['autre design : rien ne bouge', 'home', false, 300, 0],
  ])('écran choisi dans la recherche rapide, %s', (_cas, ecran, actif, haut, reouvertures) => {
    ouvrir({ ecran, actif })
    fireEvent.click(screen.getByRole('button', { name: /^Rouvrir/ }))
    expect(zone().scrollTop).toBe(haut)
    expect(screen.getByRole('button', { name: `Rouvrir l’accueil, ${reouvertures}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()
  })
})
