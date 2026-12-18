import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Page Modules de l'artisan (ModulesArtisan) dans le nouveau design (06/12/2026) : ses interrupteurs suivent ceux des
 * autres écrans. Allumés, ils prennent le vert de la maquette par --tv-toggle-on (le jaune d'avant reste la valeur de
 * repli, donc le Rétro ne change pas) ; au focus, l'anneau à l'encre remplace l'anneau orange, sous la seule racine du
 * nouveau design.
 */
const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8').replaceAll('\r\n', '\n')

describe("page Modules de l'artisan, nouveau design", () => {
  it("interrupteur allumé : variable du nouveau design, jaune d'avant en repli (Rétro)", () => {
    const page = lire('components/dashboard/ModulesArtisan.tsx')
    expect(page).toMatch(/\.ma-tgl input:checked \+ \.ma-sl \{ background: var\(--tv-toggle-on, \$\{JAUNE\}\); \}/)
    expect(page).toContain("const JAUNE = '#FFC107'")
    expect(lire('app/(commun)/pro/dashboard/design-nouveau.css')).toContain('--tv-toggle-on: #16A34A;')
  })

  it("anneau de focus à l'encre, sous la seule racine du nouveau design", () => {
    const regles = lire('app/(commun)/pro/dashboard/design-nouveau.css').replaceAll(/\/\*[\s\S]*?\*\//g, '')
    expect(regles).toContain(
      '.v5-app.dn-app .ma-tgl input:focus-visible + .ma-sl { box-shadow: none; outline: 2px solid var(--dn-ink); outline-offset: 2px; }',
    )
    const horsRacine = regles.split('\n').filter(ligne => ligne.includes('.ma-') && !ligne.startsWith('.v5-app.dn-app '))
    expect(horsRacine).toEqual([])
  })
})
