import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { feuillesALargeur, retirerFeuilles, STYLES } from './regles-a-largeur'

/**
 * Listes déroulantes natives et petites valeurs grises des tableaux (décision du 28/11/2026, point 3 de la page des suites
 * de la PR 799, choix A : « dans une PR à part, pour tout le module : styler ces listes comme les autres et renforcer le
 * contraste »).
 *
 * Constat : la remise à zéro « all: revert » de aj.css rend aux listes <select> leur aspect du navigateur (angles droits,
 * cadre noir fin, police du système) partout où aucune règle ne les habille. Seules sont habillées celles des champs
 * (.field select), des boutons (select.btn) et du sélecteur de contexte des agents (.agent-ctx-field select). Les autres
 * (liste « Imputer à… » de « Lignes de relevé », « Copropriétaire ligne N » de l'analyse d'un relevé, heures du planning,
 * majorité du calculateur, type de document de la rédaction automatique…) gardaient l'aspect du navigateur.
 *
 * Même constat pour « Sens » (D 512, C 512) : 11 px en gris --navy-300 (5,48:1 sur blanc, déjà au-dessus du seuil AA de 4,5:1,
 * mais très petit et pâle). Les valeurs qui partagent cet aspect dans les cellules de tableau (11 px, --navy-300) passent en
 * --navy-500.
 *
 * jsdom ne résout pas les variables CSS : les valeurs de variables sont lues dans les feuilles, les autres par le style calculé.
 */

const CORRECTIFS = readFileSync(join(STYLES, 'aj-correctifs.css'), 'utf8')
const FEUILLE_MAQUETTE = readFileSync(join(STYLES, 'aj.css'), 'utf8')

afterEach(() => {
  retirerFeuilles()
  document.body.innerHTML = ''
})

function monter(): Record<'enTableau' | 'libre' | 'champ' | 'bouton' | 'agent' | 'enLigne', HTMLSelectElement> {
  document.body.innerHTML = `<div id="aj-root" lang="fr">
    <table class="tbl"><tbody><tr><td><select id="en-tableau" aria-label="Imputer à"><option>Imputer à…</option></select></td></tr></tbody></table>
    <label>Majorité <select id="libre" aria-label="Majorité"><option>Art. 24</option></select></label>
    <div class="field"><select id="champ"><option>Nature</option></select></div>
    <select id="bouton" class="btn"><option>Statut</option></select>
    <div class="agent-ctx-field"><select id="agent"><option>Contexte</option></select></div>
    <select id="en-ligne" style="border-radius: 4px; padding: 5px 8px"><option>Rôle</option></select>
  </div>`
  const prendre = (id: string) => document.getElementById(id) as HTMLSelectElement
  return {
    enTableau: prendre('en-tableau'),
    libre: prendre('libre'),
    champ: prendre('champ'),
    bouton: prendre('bouton'),
    agent: prendre('agent'),
    enLigne: prendre('en-ligne'),
  }
}

describe('listes déroulantes : même aspect que celles des champs', () => {
  it('sans le correctif, la liste d’un tableau n’a pas l’aspect des listes de champ (constat du 28/11/2026)', () => {
    feuillesALargeur(1440, ['aj.css', 'aj-selecteur-copro.css'])
    const { enTableau, champ } = monter()
    expect(getComputedStyle(champ).getPropertyValue('border-radius')).toBe('8px')
    expect(getComputedStyle(enTableau).getPropertyValue('border-radius')).not.toBe('8px')
  })

  for (const largeur of [1440, 375])
    it(`à ${largeur} px : une liste hors champ prend le cadre, les angles, le fond, le corps et la couleur des listes de champ`, () => {
      feuillesALargeur(largeur)
      const { enTableau, libre, champ } = monter()
      for (const liste of [enTableau, libre]) {
        const calcule = getComputedStyle(liste)
        const reference = getComputedStyle(champ)
        for (const propriete of ['border', 'border-radius', 'background', 'padding', 'font-size', 'font-family', 'color'])
          expect(calcule.getPropertyValue(propriete), propriete).toBe(reference.getPropertyValue(propriete))
        expect(calcule.getPropertyValue('border-radius')).toBe('8px')
        expect(calcule.fontSize).toBe('13px')
      }
    })

  it('ne change ni les listes de champ, ni celles des boutons, ni celles du sélecteur de contexte des agents', () => {
    feuillesALargeur(1440)
    const avant = monter()
    const lire = (liste: HTMLSelectElement) => {
      const s = getComputedStyle(liste)
      return ['width', 'padding', 'font-family', 'font-size', 'color', 'cursor', 'border', 'border-radius', 'background'].map((p) => s.getPropertyValue(p)).join('|')
    }
    const avecCorrectif = { champ: lire(avant.champ), bouton: lire(avant.bouton), agent: lire(avant.agent) }
    retirerFeuilles()
    feuillesALargeur(1440, ['aj.css', 'aj-selecteur-copro.css'])
    const sans = monter()
    expect(avecCorrectif).toEqual({ champ: lire(sans.champ), bouton: lire(sans.bouton), agent: lire(sans.agent) })
  })

  it('une liste dont le style est écrit dans la page garde ce style', () => {
    feuillesALargeur(1440)
    const { enLigne } = monter()
    expect(getComputedStyle(enLigne).getPropertyValue('border-radius')).toBe('4px')
    expect(getComputedStyle(enLigne).getPropertyValue('padding')).toBe('5px 8px')
  })

  it('la règle est une base à faible priorité (:where) : aucune règle de champ, de bouton ou d’agent n’est surclassée', () => {
    expect(CORRECTIFS).toMatch(/#aj-root :where\(select:not\(\.btn\)\)\{/)
  })
})

describe('petites valeurs grises des cellules de tableau : contraste renforcé', () => {
  /** Luminance relative et rapport de contraste WCAG 2.x entre deux couleurs « #rrggbb ». */
  const luminance = (hexa: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hexa.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contraste = (a: string, b: string) => {
    const [clair, fonce] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (clair + 0.05) / (fonce + 0.05)
  }
  const jeton = (nom: string) => (new RegExp(`--${nom}:\\s*(#[0-9A-Fa-f]{6})`).exec(FEUILLE_MAQUETTE) as RegExpExecArray)[1]

  it('constat : --navy-300 sur blanc fait 5,48:1 (au-dessus de 4,5:1) mais la valeur reste très petite', () => {
    expect(contraste(jeton('navy-300'), '#FFFFFF')).toBeCloseTo(5.48, 1)
  })

  it('--navy-500 (valeur retenue) fait au moins 7:1 sur blanc et sur le fond des en-têtes (--paper)', () => {
    expect(contraste(jeton('navy-500'), '#FFFFFF')).toBeGreaterThanOrEqual(7)
    expect(contraste(jeton('navy-500'), jeton('paper'))).toBeGreaterThanOrEqual(7)
  })

  /**
   * jsdom donne la priorité au style écrit dans la page sur une règle !important de feuille (ce que les navigateurs ne font
   * pas) : la règle est donc lue dans la feuille (sélecteur, valeur, priorité) et appliquée aux éléments par matches().
   * L'effet réel est vérifié dans Chrome (captures de la PR).
   */
  function regleDeLaValeurGrise(): CSSStyleRule {
    const feuille = document.createElement('style')
    feuille.textContent = CORRECTIFS
    document.head.appendChild(feuille)
    const regles = Array.from((feuille.sheet as CSSStyleSheet).cssRules).filter(
      (regle): regle is CSSStyleRule => regle instanceof CSSStyleRule && regle.selectorText.includes('--navy-300'),
    )
    feuille.remove()
    expect(regles).toHaveLength(1)
    return regles[0]
  }

  const dansUneCellule = (style: string) =>
    `<div id="aj-root"><table class="tbl"><tbody><tr><td><span id="sens" style="${style}">D 512</span></td></tr></tbody></table></div>`

  it('la règle donne --navy-500 en priorité (le style est écrit dans le composant)', () => {
    const regle = regleDeLaValeurGrise()
    expect(regle.style.getPropertyValue('color')).toBe('var(--navy-500)')
    expect(CORRECTIFS).toContain('[style*="11px"]{color:var(--navy-500)!important}')
  })

  // React écrit « font-size: 11px; color: var(--navy-300) » côté navigateur, « font-size:11px;color:var(--navy-300) » côté serveur.
  for (const [nom, style] of [
    ['écrit côté navigateur', 'font-size: 11px; color: var(--navy-300);'],
    ['écrit côté serveur', 'font-size:11px;color:var(--navy-300)'],
    ['couleur avant le corps', 'color: var(--navy-300); font-size: 11px;'],
  ])
    it(`« Sens » (${nom}) est visé dans une cellule de tableau`, () => {
      document.body.innerHTML = dansUneCellule(style)
      expect((document.getElementById('sens') as HTMLElement).matches(regleDeLaValeurGrise().selectorText)).toBe(true)
    })

  it('ne vise ni les valeurs d’une autre taille, ni d’une autre couleur, ni celles hors tableau', () => {
    document.body.innerHTML = `<div id="aj-root">
      <table class="tbl"><tbody><tr><td>
        <span id="douze" style="font-size: 12px; color: var(--navy-300);">débit</span>
        <span id="onze-cinq" style="font-size: 11.5px; color: var(--navy-300);">Compte principal</span>
        <span id="vert" style="font-size: 11px; color: var(--sage-700);">Forte</span>
      </td></tr></tbody></table>
      <p><span id="hors" style="font-size: 11px; color: var(--navy-300);">note</span></p>
    </div>`
    const { selectorText } = regleDeLaValeurGrise()
    for (const id of ['douze', 'onze-cinq', 'vert', 'hors']) expect((document.getElementById(id) as HTMLElement).matches(selectorText), id).toBe(false)
  })
})
