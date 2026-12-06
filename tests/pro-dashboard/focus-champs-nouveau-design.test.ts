import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Champs restés sans repère de focus (défauts antérieurs au nouveau design, que le Rétro garde) : design-nouveau.css
 * leur en rend un (06/12/2026). Ces tests gardent le périmètre : chaque règle du bloc vit sous la racine du nouveau
 * design, les classes posées pour lui ne sont stylées nulle part ailleurs, les déclarations qui font gagner une règle
 * sont bien là, et les champs visés portent leur classe.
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

/** Règles d'une feuille, commentaires retirés : sélecteurs et corps. */
function regles(css: string): Array<{ selecteurs: string[]; corps: string }> {
  return [...css.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(regle => ({ selecteurs: decouper(regle[1]), corps: regle[2] }))
}

const reglesBloc = regles(bloc)
const selecteurs = reglesBloc.flatMap(regle => regle.selecteurs)

/** Corps des règles dont un sélecteur répond au critère (plusieurs règles : corps mis bout à bout). */
function corpsDe(critere: (selecteur: string) => boolean, liste = reglesBloc): string {
  return liste.filter(regle => regle.selecteurs.some(critere)).map(regle => regle.corps).join('\n')
}

/** Fichiers du dépôt qui portent l'une des extensions (hors node_modules et builds). */
function fichiers(dossier: string, extensions: string[]): string[] {
  return readdirSync(join(racine, dossier), { withFileTypes: true }).flatMap(entree => {
    const chemin = `${dossier}/${entree.name}`
    if (entree.isDirectory()) return ['node_modules', '.next', '.open-next'].includes(entree.name) ? [] : fichiers(chemin, extensions)
    return extensions.some(extension => entree.name.endsWith(extension)) ? [chemin] : []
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
    // Feuilles et styles des composants (<style>, styled-jsx) : un sélecteur .dn-champ… n'existe que dans la feuille du
    // nouveau design. Les className="dn-champ…" des composants n'ont pas de point devant.
    const autres = [...fichiers('app', ['.css', '.tsx']), ...fichiers('components', ['.css', '.tsx'])]
      .filter(chemin => !chemin.endsWith('design-nouveau.css'))
      .filter(chemin => /\.dn-(cadre-)?champ\b/.test(lire(chemin)))
    expect(autres).toEqual([])
    const classes = ['.dn-champ:focus', 'textarea.dn-champ-nu:focus', '.dn-champ-souligne:focus', '.dn-cadre-champ:has(> input:focus)']
    for (const classe of classes) {
      expect(selecteurs.some(s => s.includes(classe)), classe).toBe(true)
    }
  })

  it('les champs du devis artisan passent devant les règles qui figent leur bordure et retirent leur anneau', () => {
    // « Détail complémentaire » d'une ligne : bordure en ligne #e5e7eb, que React écrit rgb(229, 231, 235) et qu'une règle
    // d'identifiant !important (1,1,0) fige ; seule une règle des champs ancrée elle aussi sur l'identifiant passe devant.
    const surcharges = lire('app/(commun)/pro/dashboard/dashboard-v5-overrides.css')
    expect(surcharges).toContain('#artisan-dashboard-v5 [style*="border: 1px solid rgb(229, 231, 235)"]')
    // dashboard-v5.css retire bordure de focus, ombre et anneau sous .devis-create, toujours en !important : sans ses
    // propres !important, la règle des champs ne changerait rien.
    const champs = corpsDe(s => s.startsWith('#artisan-dashboard-v5.dn-app .devis-create :is(input:'))
    expect(champs).toContain('border-color: var(--dn-ink) !important')
    expect(champs).toContain('box-shadow: 0 0 0 3px var(--dn-yellow-soft) !important')
    expect(champs).toContain('outline: 2px solid transparent !important')
    expect(corpsDe(s => s.startsWith('.v5-app.dn-app .devis-create :is(button,'))).toContain('outline: 2px solid var(--dn-ink) !important')
  })

  it("pourcentage de la marge du scanner : le cadre passe à l'encre, le champ sort de la règle des champs", () => {
    const regleChamps = selecteurs.find(s => s.startsWith('#artisan-dashboard-v5.dn-app .devis-create :is(input:'))
    expect(regleChamps).toContain(':not(.dn-cadre-champ > input)')
    expect(corpsDe(s => s === '.v5-app.dn-app .devis-create .dn-cadre-champ:has(> input:focus)')).toContain('border-color: var(--dn-ink)')
    expect(corpsDe(s => s === '.v5-app.dn-app .devis-create .dn-cadre-champ > input:focus')).toContain('outline: 2px solid transparent !important')
  })

  it("formulaire BTP : anneau transparent sur ses champs (couleurs forcées), le sélecteur « Chantier » reprend l'encre", () => {
    // ChantierSelect est un composant importé : seul select d'un .dv-fg sans la classe jsx- de styled-jsx, il n'a ni
    // bordure ni halo, et l'anneau transparent de la règle commune lui retirerait son seul repère au clavier. Une règle
    // plus précise (0,6,1 contre 0,5,1) lui rend l'anneau à l'encre : la règle commune ne doit donc pas passer en
    // !important, qui l'emporterait quelle que soit la précision.
    expect(lire('components/DevisFactureFormBTP.tsx')).toContain('<ChantierSelect')
    const toutes = regles(feuille)
    const commune = corpsDe(s => s === '.v5-app.dn-app .dvbtp-root .dv-fg select:focus', toutes)
    expect(commune).toContain('border-color: var(--dn-ink)')
    expect(commune).toContain('outline: 2px solid transparent')
    expect(commune).not.toContain('!important')
    const chantier = corpsDe(s => s === '.v5-app.dn-app .dvbtp-root .dv-fg select:not([class*="jsx-"]):focus-visible', toutes)
    expect(chantier).toContain('outline: 2px solid var(--dn-ink)')
    expect(chantier).toContain('outline-offset: 2px')
  })

  it('les champs visés portent leur classe', () => {
    expect(lire('components/dashboard/GestionnaireSections.tsx').match(/className="dn-champ"/g)).toHaveLength(8)
    expect(lire('components/dashboard/MateriauxSection.tsx')).toContain('className="v22-form-input dn-champ-nu"')
    expect(lire('components/dashboard/MotifsSection.tsx')).toContain('<input className="dn-champ-souligne" type="text"')
    expect(lire('components/common/ReceiptScanner.tsx')).toContain('border border-amber-300 rounded-lg px-2 py-1 dn-cadre-champ"')
  })
})
