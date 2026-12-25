// tests/components/vitfixsignal/signaleau-cases-a-cocher.test.ts
//
// Constat Signal'Eau : affichage des cases à cocher seules (« Même adresse que le sinistre », natures de la fuite).
// La règle des libellés de champ (`.field > label` : bloc, 14,5 px, marge basse) est plus précise que `.tick` et
// l'emportait sur le libellé de la case, qui est lui aussi un `label` posé directement dans `.field` : case et texte
// collés, texte calé en bas de la case, marge en trop (essai du 10/12/2026). Le libellé de la case garde sa règle `.tick`.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(process.cwd(), 'components/vitfixsignal/signaleau/signaleau.module.css'), 'utf8')
const selecteurs = [...css.matchAll(/([^{}]+)\{/g)].flatMap(([, tete]) => tete.split(',').map((s) => s.trim()))

describe('constat Signal’Eau : cases à cocher seules', () => {
  it('la règle des libellés de champ ne s’applique pas au libellé d’une case à cocher', () => {
    const libellesDeChamp = selecteurs.filter((s) => /^\.field\s*>\s*label\b/.test(s))
    expect(libellesDeChamp).not.toHaveLength(0)
    for (const s of libellesDeChamp) expect(s).toContain(':not(.tick)')
  })

  it('le libellé d’une case à cocher garde sa mise en page : case et texte côte à côte, centrés, 10 px d’écart', () => {
    const regle = css.match(/(?:^|\n)\.tick \{([^}]*)\}/)?.[1] ?? ''
    expect(regle).toContain('display: flex;')
    expect(regle).toContain('gap: 10px;')
    expect(regle).toContain('align-items: center;')
  })
})
