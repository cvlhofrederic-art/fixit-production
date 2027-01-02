import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Etats } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/OngletLots'

/**
 * Pastilles d'état d'un lot ou d'une clé : un seul bloc dans la cellule. Sur la fiche du téléphone, la cellule est en flex :
 * trois pastilles posées à même la cellule se rangeaient côte à côte et la dernière était coupée à 320 px.
 */
describe('pastilles d’état', () => {
  it('trois états : un seul bloc, les pastilles l’une sous l’autre', () => {
    const { container } = render(
      <Etats
        etats={[
          { texte: 'Numéro en double', kind: 'rust' },
          { texte: 'Sans copropriétaire', kind: 'amber' },
          { texte: 'Écart avec la clé 001', kind: 'rust' },
        ]}
      />,
    )
    expect(container.children).toHaveLength(1)
    const bloc = container.children[0] as HTMLElement
    expect([...bloc.children].map((e) => [e.textContent, (e as HTMLElement).style.display])).toEqual([
      ['Numéro en double', 'block'],
      ['Sans copropriétaire', 'block'],
      ['Écart avec la clé 001', 'block'],
    ])
  })

  it('aucun état : rien dans la cellule', () => {
    const { container } = render(<Etats etats={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
