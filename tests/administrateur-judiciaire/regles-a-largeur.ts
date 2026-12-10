import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * jsdom n'évalue pas les requêtes de largeur : les tests de feuilles de style chargent une feuille « à une largeur
 * donnée », ses blocs @media dépliés quand ils valent et retirés sinon. Une requête autre qu'une largeur (forced-colors,
 * prefers-reduced-motion…) est retirée. Un bloc @container (largeur) ne vaut que si l'on donne la largeur du conteneur
 * (jsdom ne la calcule pas) ; sans elle, il est retiré.
 */

/**
 * Vrai si la requête (« (min-width: 1025px) and (max-width: 1919px) ») vaut pour cette largeur (fenêtre, ou conteneur pour un bloc @container ; les bornes peuvent être décimales). Le texte vient
 * de CSSMediaRule.media.mediaText, que le navigateur écrit avec une seule espace autour de « and » ; chaque condition est
 * rognée avant d'être lue.
 */
export function requeteVraie(requete: string, largeur: number): boolean {
  return requete.split(/\sand\s/).every((condition) => {
    const borne = /^\(\s*(min|max)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(condition.trim())
    if (!borne) return false
    return borne[1] === 'min' ? largeur >= Number(borne[2]) : largeur <= Number(borne[2])
  })
}

/** Texte des règles appliquées à cette largeur : blocs @media dépliés quand ils valent, retirés sinon. */
export function reglesALargeur(regles: CSSRuleList, largeur: number, largeurConteneur?: number): string {
  return Array.from(regles, (regle) => {
    if (regle instanceof CSSMediaRule)
      return requeteVraie(regle.media.mediaText, largeur) ? reglesALargeur(regle.cssRules, largeur, largeurConteneur) : ''
    if (regle.constructor.name === 'CSSContainerRule') {
      const { conditionText, cssRules } = regle as CSSRule & { conditionText: string; cssRules: CSSRuleList }
      return largeurConteneur !== undefined && requeteVraie(conditionText, largeurConteneur)
        ? reglesALargeur(cssRules, largeur, largeurConteneur)
        : ''
    }
    return regle.cssText
  }).join('\n')
}

/** Dossier des feuilles du module. */
export const STYLES = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire', 'styles')

/** Feuilles du module, dans l'ordre où le layout les importe (app/(commun)/administrateur-judiciaire/layout.tsx). */
export const FEUILLES_DU_LAYOUT: readonly string[] = ['aj.css', 'aj-selecteur-copro.css', 'aj-correctifs.css']

let chargees: HTMLStyleElement[] = []

/**
 * Charge les feuilles demandées (celles du layout par défaut), dans cet ordre, telles qu'elles s'appliquent à cette largeur
 * de fenêtre ; largeurConteneur (px) donne la largeur du conteneur pour les blocs @container.
 */
export function feuillesALargeur(largeur: number, noms: readonly string[] = FEUILLES_DU_LAYOUT, largeurConteneur?: number): void {
  for (const nom of noms) {
    const brute = document.createElement('style')
    brute.textContent = readFileSync(join(STYLES, nom), 'utf8')
    document.head.appendChild(brute)
    const texte = reglesALargeur((brute.sheet as CSSStyleSheet).cssRules, largeur, largeurConteneur)
    brute.remove()
    const feuille = document.createElement('style')
    feuille.textContent = texte
    document.head.appendChild(feuille)
    chargees.push(feuille)
  }
}

/** Retire les feuilles chargées par feuillesALargeur (à appeler après chaque test). */
export function retirerFeuilles(): void {
  for (const feuille of chargees) feuille.remove()
  chargees = []
}
