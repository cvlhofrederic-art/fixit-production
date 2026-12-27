// Zone de texte des lignes : elle grandit avec le texte, sans faire recalculer toute la page à chaque lettre (sur téléphone,
// un devis de soixante lignes se figeait une demi-seconde par lettre).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZoneDeTexte } from '@/components/dashboard/final/editeur/sections/lignes/ZoneDeTexte'
import { placeDuNombre, tailleDuTotal } from '@/components/dashboard/final/editeur/sections/lignes/ligne'

/** Une zone de 20 px par tranche de dix lettres, dans une boîte de 20 px tant que rien n'est écrit dans son style. */
const LIGNE = 20
const contenu = (zone: HTMLElement) => LIGNE * Math.max(1, Math.ceil((zone as HTMLTextAreaElement).value.length / 10))
const boite = (zone: HTMLElement) => Number.parseFloat(zone.style.height) || LIGNE

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return Math.max(contenu(this), boite(this)) })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return boite(this) })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return boite(this) })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

function Banc({ debut = '' }: Readonly<{ debut?: string }>) {
  const [texte, setTexte] = useState(debut)
  return (
    <>
      <ZoneDeTexte aria-label="Texte" value={texte} onChange={(e) => setTexte(e.target.value.toUpperCase())} />
      <button type="button" onClick={() => setTexte('remplacé')}>Remplacer</button>
    </>
  )
}
const zone = () => screen.getByLabelText<HTMLTextAreaElement>('Texte')
const ecrire = (value: string) => act(async () => { fireEvent.change(zone(), { target: { value } }) })
const patienter = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('hauteur', () => {
  it('celle du texte dès l’ouverture, puis plus grande quand il déborde', async () => {
    render(<Banc debut={'a'.repeat(25)} />)
    await patienter(0)
    expect(zone()).toHaveStyle({ height: '60px' })
    await ecrire('b'.repeat(45))
    expect(zone()).toHaveStyle({ height: '100px' })
  })

  it('une lettre qui tient dans la zone n’écrit rien dans son style', async () => {
    render(<Banc debut={'a'.repeat(25)} />)
    await patienter(300)
    const styles = vi.spyOn(zone().style, 'height', 'set')
    await ecrire('a'.repeat(26))
    expect(styles).not.toHaveBeenCalled()
  })

  it('raccourci : la place se rend à la pause, pas pendant la frappe', async () => {
    render(<Banc debut={'a'.repeat(45)} />)
    await patienter(0)
    await ecrire('court')
    expect(zone()).toHaveStyle({ height: '100px' })
    await patienter(300)
    expect(zone().style.height).toBe('')
  })
})

describe('texte', () => {
  it('suit ce que le logiciel enregistre, frappe et remplacement compris', async () => {
    render(<Banc debut="mur" />)
    expect(zone()).toHaveValue('mur')
    await ecrire('mur nord')
    expect(zone()).toHaveValue('MUR NORD')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remplacer' })) })
    expect(zone()).toHaveValue('remplacé')
  })

  it('n’est jamais recopié dans le contenu de la balise', async () => {
    render(<Banc debut="mur" />)
    await ecrire('mur nord')
    expect(zone().textContent).toBe('')
  })
})

describe('nombres dans leur case', () => {
  it('court : place des flèches ; long : toute la case ; très long : plus petit', () => {
    expect(placeDuNombre('12', 5)).toHaveProperty('paddingRight')
    expect(placeDuNombre('1234,56', 5)).toBeUndefined()
    expect(placeDuNombre('987654321,98', 10)).toHaveProperty('fontSize', 10.5)
  })
  it('un total qui dépasse treize caractères rapetisse', () => {
    expect(tailleDuTotal('1 234,56 €')).toBeUndefined()
    expect(tailleDuTotal('987 654 321,98 €')).toEqual({ fontSize: 13 })
  })
})
