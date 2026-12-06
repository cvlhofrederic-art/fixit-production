import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Champs restés sans repère de focus (défauts antérieurs au nouveau design, que le Rétro garde) : design-nouveau.css
 * leur en rend un (06/12/2026). Ces tests gardent le périmètre : chaque règle du bloc vit sous la racine du nouveau
 * design, les classes posées pour lui ne sont stylées nulle part ailleurs, et les champs visés portent bien leur classe.
 */
const racine = process.cwd()
const lire = (chemin: string) => readFileSync(join(racine, chemin), 'utf8').replaceAll('\r\n', '\n')

const feuille = lire('app/(commun)/pro/dashboard/design-nouveau.css')
const debut = feuille.indexOf('/* Champs restés sans repère de focus')
const bloc = feuille.slice(debut, feuille.indexOf('/* Petits écrans */', debut))

/** Coupe une liste de sélecteurs aux virgules de premier niveau (pas celles de :is() ou :not()). */
function decouper(liste: string): string[] {
  const morceaux: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of liste) {
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    if (c === ',' && profondeur === 0) {
      morceaux.push(courant.trim())
      courant = ''
    } else {
      courant += c
    }
  }
  if (courant.trim()) morceaux.push(courant.trim())
  return morceaux
}

const selecteurs = [...bloc.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)]
  .flatMap(regle => decouper(regle[1]))

/** Feuilles du dépôt (hors node_modules et builds). */
function feuilles(dossier: string): string[] {
  return readdirSync(join(racine, dossier), { withFileTypes: true }).flatMap(entree => {
    const chemin = `${dossier}/${entree.name}`
    if (entree.isDirectory()) return ['node_modules', '.next', '.open-next'].includes(entree.name) ? [] : feuilles(chemin)
    return entree.name.endsWith('.css') ? [chemin] : []
  })
}

describe('focus des champs restés sans repère, nouveau design seulement', () => {
  it('chaque règle du bloc est sous la racine du nouveau design (le Rétro ne change pas)', () => {
    expect(debut).toBeGreaterThan(-1)
    expect(selecteurs.length).toBeGreaterThan(20)
    const horsRacine = selecteurs.filter(s => !s.startsWith('.v5-app.dn-app ') && !s.startsWith('#artisan-dashboard-v5.dn-app '))
    expect(horsRacine).toEqual([])
  })

  it('les classes posées pour le nouveau design ne sont stylées que par design-nouveau.css', () => {
    const autres = [...feuilles('app'), ...feuilles('components')]
      .filter(chemin => !chemin.endsWith('design-nouveau.css'))
      .filter(chemin => /\.dn-(cadre-)?champ\b/.test(lire(chemin)))
    expect(autres).toEqual([])
    const classes = ['.dn-champ:focus', 'textarea.dn-champ-nu:focus', '.dn-champ-souligne:focus', '.dn-cadre-champ:has(> input:focus)']
    for (const classe of classes) {
      expect(selecteurs.some(s => s.includes(classe)), classe).toBe(true)
    }
  })

  it('les champs du devis artisan passent devant la bordure figée par dashboard-v5-overrides.css', () => {
    // « Détail complémentaire » d'une ligne : bordure en ligne #e5e7eb, que React écrit rgb(229, 231, 235) et qu'une règle
    // d'identifiant !important (1,1,0) fige ; seule une règle des champs ancrée elle aussi sur l'identifiant passe devant.
    const surcharges = lire('app/(commun)/pro/dashboard/dashboard-v5-overrides.css')
    expect(surcharges).toContain('#artisan-dashboard-v5 [style*="border: 1px solid rgb(229, 231, 235)"]')
    expect(selecteurs.some(s => s.startsWith('#artisan-dashboard-v5.dn-app .devis-create :is(input:'))).toBe(true)
  })

  it('les champs visés portent leur classe', () => {
    expect(lire('components/dashboard/GestionnaireSections.tsx').match(/className="dn-champ"/g)).toHaveLength(8)
    expect(lire('components/dashboard/MateriauxSection.tsx')).toContain('className="v22-form-input dn-champ-nu"')
    expect(lire('components/dashboard/MotifsSection.tsx')).toContain('<input className="dn-champ-souligne" type="text"')
    expect(lire('components/common/ReceiptScanner.tsx')).toContain('border border-amber-300 rounded-lg px-2 py-1 dn-cadre-champ"')
  })
})
