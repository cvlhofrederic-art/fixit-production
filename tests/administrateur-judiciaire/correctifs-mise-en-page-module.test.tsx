import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import 'fake-indexeddb/auto'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AgElectiveModule } from '@/components/administrateur-judiciaire/modules/mandat/AgElectiveModule'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Mise en page du module (aj-correctifs.css), décisions du référent métier du 28/11/2026 sur les pages de validation de
 * la PR « En-têtes et affichage » (points 3, 4 et 6) et des suites de la PR 799 (point 4 de la PR « téléphone »), toutes
 * au choix A, « PR à part », et décision du 02/12/2026 (#908 point 2) pour l'icône au-dessus de 768 px :
 * - le fil de la barre du haut (« Banque & recouvrement ») était tronqué sur ordinateur : la barre de recherche se réduit
 *   avant lui ;
 * - l'écran « AG élective » gardait ses deux panneaux côte à côte sur téléphone (grille écrite en ligne) ;
 * - « Suivi budgétaire cumulé » gardait quatre colonnes serrées sur téléphone ; « Échéances prioritaires » passe son lien
 *   sous le titre quand la place manque ; la première colonne des tableaux reste blanche au survol sous 1025 px ;
 * - l'icône des en-têtes de panneau n'est plus écrasée, à toutes les largeurs (téléphone le 28/11/2026, au-dessus le 02/12/2026) ;
 * - l'icône des tuiles d'« Ordonnances & missions » garde sa taille, la mention passe à la ligne à côté (réponses du
 *   référent métier du 14/12/2026, #986 · d4 A).
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur ; la mise
 * en page a été mesurée dans Chrome avant et après (captures de la PR).
 */

const MODULE = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')
const lireSource = (...chemin: string[]) => readFileSync(join(MODULE, ...chemin), 'utf8')
const SANS_CORRECTIF = ['aj.css', 'aj-selecteur-copro.css']

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

/** Dernière déclaration d'une propriété pour ce sélecteur exact (seul ou dans une liste), dans l'ordre des feuilles chargées. */
function derniere(selecteur: string, propriete: string): { valeur: string; priorite: string } {
  let trouvee = { valeur: '', priorite: '' }
  for (const feuille of Array.from(document.styleSheets))
    for (const regle of Array.from(feuille.cssRules))
      if (regle instanceof CSSStyleRule && regle.selectorText.split(',').some((s) => s.trim() === selecteur)) {
        const v = regle.style.getPropertyValue(propriete)
        if (v) trouvee = { valeur: v, priorite: regle.style.getPropertyPriority(propriete) }
      }
  return trouvee
}
const valeur = (selecteur: string, propriete: string) => derniere(selecteur, propriete).valeur.replaceAll(/\s+/g, ' ')

describe('barre du haut : la barre de recherche se réduit avant le fil (point 3 de la décision du 28/11/2026)', () => {
  const RECHERCHE = '#aj-root .vfx-recherche-globale'
  const FIL = '#aj-root .topbar .crumb:not(.crumb-mobile)'

  it('constat sans le correctif : recherche et fil se réduisent ensemble, la recherche s’arrête à 150 px', () => {
    feuillesALargeur(1440, SANS_CORRECTIF)
    expect(valeur(RECHERCHE, 'flex')).toBe('0 1 210px')
    expect(valeur(RECHERCHE, 'min-width')).toBe('150px')
    expect(valeur(FIL, 'flex')).toBe('0 1 auto')
  })

  for (const largeur of [1280, 1366, 1440, 1600, 1920])
    it(`à ${largeur} px : la recherche se réduit bien plus vite que le fil, jusqu’à sa loupe et son raccourci`, () => {
      feuillesALargeur(largeur)
      // Mêmes largeur de départ (210 px) et absence de croissance qu'avant.
      expect(valeur(RECHERCHE, 'flex')).toBe('0 1 210px')
      // Le fil garde son facteur de réduction (1) : la recherche en a cent mille (avec mille, le fil perdait encore 0,3 px et ses dernières lettres passaient en points de suspension), le fil ne se réduit qu'une fois la
      // recherche à son minimum.
      expect(Number(valeur(RECHERCHE, 'flex-shrink'))).toBeGreaterThanOrEqual(100000)
      expect(valeur(FIL, 'flex')).toBe('0 1 auto')
      // Minimum : bordures 2 + marges 20 + loupe 14 + deux écarts de 8 + raccourci « Ctrl K » 52 px = 104 px.
      expect(valeur(RECHERCHE, 'min-width')).toBe('108px')
    })

  it('la loupe et le raccourci ne rétrécissent pas, le texte d’invite se coupe par des points de suspension', () => {
    feuillesALargeur(1440)
    expect(valeur('#aj-root .vfx-recherche-globale__texte', 'min-width')).toBe('0px')
    expect(valeur('#aj-root .vfx-recherche-globale__texte', 'text-overflow')).toBe('ellipsis')
    expect(valeur('#aj-root .vfx-recherche-globale kbd', 'flex')).toBe('0 0 auto')
    expect(valeur('#aj-root .vfx-recherche-globale>svg', 'flex')).toBe('0 0 auto')
  })

  it('sous 1280 px, la barre de recherche reste remplacée par la loupe', () => {
    feuillesALargeur(1279)
    expect(valeur('#aj-root .topbar .vfx-recherche-globale', 'display')).toBe('none')
    expect(valeur('#aj-root .topbar .vfx-loupe-palette', 'display')).toBe('grid')
  })

  it('le sélecteur de copropriété garde sa priorité : sa largeur minimale reste celle de son contenu', () => {
    feuillesALargeur(1440)
    expect(valeur('#aj-root .vfx-selecteur-copro', 'min-width')).toBe('auto')
    expect(valeur('#aj-root .vfx-selecteur-copro', 'flex')).toBe('1 1 auto')
  })
})

describe('« AG élective » : les deux panneaux l’un sous l’autre sur téléphone (point 4)', () => {
  /**
   * La grille est écrite en ligne dans AgElectiveModule.tsx (gridTemplateColumns: '1.3fr 1fr'), fichier qu'une maquette
   * en cours touche : la règle la retrouve par son attribut style, avec !important (une déclaration en ligne l'emporte
   * sinon), et par le panneau « Étapes de la convocation » (classe canal-progress) pour ne pas viser l'autre grille de
   * même forme du module (Cockpit.tsx).
   */
  const REGLE = '#aj-root div[style*="grid-template-columns: 1.3fr 1fr"]:has(> .panel .canal-progress)'

  it('AgElectiveModule.tsx : la grille garde ses colonnes écrites en ligne, que la règle vise', () => {
    const source = lireSource('modules', 'mandat', 'AgElectiveModule.tsx')
    expect(source).toContain("gridTemplateColumns: '1.3fr 1fr'")
    expect(source).toContain('className="canal-progress"')
  })

  it('le sélecteur de la règle trouve la grille réellement rendue (et elle seule)', () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastProvider>
          <AgElectiveModule />
        </ToastProvider>
      </div>,
    )
    const trouvees = document.querySelectorAll(REGLE.replace('#aj-root ', ''))
    expect(trouvees).toHaveLength(1)
    expect(trouvees[0].getAttribute('style')).toContain('grid-template-columns: 1.3fr 1fr')
  })

  for (const largeur of [320, 375, 768])
    it(`à ${largeur} px : une colonne, avec !important`, () => {
      feuillesALargeur(largeur)
      expect(derniere(REGLE, 'grid-template-columns')).toEqual({ valeur: '1fr', priorite: 'important' })
    })

  for (const largeur of [769, 1024, 1440])
    it(`à ${largeur} px : rien ne change, deux colonnes`, () => {
      feuillesALargeur(largeur)
      expect(derniere(REGLE, 'grid-template-columns').valeur).toBe('')
    })
})

describe('« Suivi budgétaire cumulé » : plus de quatre colonnes serrées sur téléphone (point 6, défaut 1)', () => {
  const GRILLE = '#aj-root .vfx-grille-suivi-budgetaire'

  it('TableauDeBordModule.tsx : la grille porte la classe et n’a plus de colonnes écrites en ligne', () => {
    const source = lireSource('modules', 'mandat', 'TableauDeBordModule.tsx')
    expect(source).not.toContain("gridTemplateColumns: '1.1fr 1fr 1fr 1.2fr'")
    expect(source).toMatch(/<div className="vfx-grille-suivi-budgetaire">\r?\n\s*<div>\r?\n\s*<div style=\{STYLE_SURTITRE_TOTAL\}>Budgets cumulés/)
  })

  for (const largeur of [700, 768, 769, 1024, 1440])
    it(`à ${largeur} px : quatre colonnes, mêmes valeurs qu’avant (1.1fr 1fr 1fr 1.2fr, écart de 32 px)`, () => {
      feuillesALargeur(largeur)
      expect(valeur(GRILLE, 'display')).toBe('grid')
      expect(valeur(GRILLE, 'grid-template-columns')).toBe('1.1fr 1fr 1fr 1.2fr')
      expect(valeur(GRILLE, 'gap')).toBe('32px')
      expect(valeur(GRILLE, 'align-items')).toBe('flex-end')
      expect(valeur(GRILLE, 'margin-bottom')).toBe('22px')
    })

  for (const largeur of [320, 375, 480, 640, 699])
    it(`à ${largeur} px : une ou deux colonnes de 150 px au moins, jamais trois ni quatre`, () => {
      feuillesALargeur(largeur)
      // Chaque colonne fait au moins 150 px et au moins la moitié de la place moins la moitié de l'écart (24 px) : deux
      // colonnes au plus, quelle que soit la largeur (avec 150 px seuls, trois colonnes sur un écran de 560 à 699 px environ).
      expect(valeur(GRILLE, 'grid-template-columns')).toBe('repeat(auto-fit,minmax(max(150px,calc(50% - 12px)),1fr))')
      expect(valeur(GRILLE, 'gap')).toBe('18px 24px')
      expect(valeur(GRILLE, 'margin-bottom')).toBe('22px')
    })
})

describe('suivi budgétaire : jamais plus de deux colonnes (calcul de la règle, de 150 à 640 px de place)', () => {
  /** Nombre de colonnes d'une grille auto-fit de colonnes de `min` px au moins, écart `ecart` px, dans `place` px. */
  const colonnes = (place: number, min: number, ecart: number) => Math.max(1, Math.floor((place + ecart) / (min + ecart)))
  it('avec 150 px seuls, trois colonnes pour une place de 498 à 671 px, soit un écran de 560 à 699 px environ (le défaut que la règle évite) ; avec la règle, deux au plus', () => {
    expect(colonnes(640, 150, 24)).toBe(3)
    for (let place = 150; place <= 640; place += 6) expect(colonnes(place, Math.max(150, place / 2 - 12), 24)).toBeLessThanOrEqual(2)
    expect(colonnes(200, Math.max(150, 200 / 2 - 12), 24)).toBe(1)
    expect(colonnes(500, Math.max(150, 500 / 2 - 12), 24)).toBe(2)
  })
})

describe('« Échéances prioritaires » (point 6, défaut 3)', () => {
  it('le lien « Voir tout » passe sous le titre quand la place manque : l’en-tête demande le retour à la ligne', () => {
    const source = lireSource('modules', 'mandat', 'TableauDeBordModule.tsx')
    expect(source).toMatch(/<Panel\r?\n\s*title="Échéances prioritaires"\r?\n\s*icon="scale"\r?\n\s*controlesALaLigne\r?\n/)
  })
})

describe('première colonne des tableaux au survol d’une ligne, sous 1025 px (point 6, défaut 4)', () => {
  const SURVOL = '#aj-root .tbl tbody tr:hover td:first-child'

  it('constat sans le correctif : la première colonne garde son fond blanc, la ligne se colore', () => {
    feuillesALargeur(1024, SANS_CORRECTIF)
    expect(valeur('#aj-root .tbl tbody td:first-child', 'background')).toBe('rgb(255, 255, 255)')
    expect(valeur('#aj-root .tbl tbody tr:hover', 'background')).toBe('var(--cream)')
    expect(valeur(SURVOL, 'background')).toBe('')
  })

  for (const largeur of [320, 768, 1024])
    it(`à ${largeur} px : la première colonne prend la couleur du survol de la ligne`, () => {
      feuillesALargeur(largeur)
      expect(valeur(SURVOL, 'background')).toBe('var(--cream)')
    })

  for (const largeur of [1025, 1440])
    it(`à ${largeur} px : rien ne change`, () => {
      feuillesALargeur(largeur)
      expect(valeur(SURVOL, 'background')).toBe('')
    })
})

describe('icône des en-têtes de panneau écrasée (point 4 de la décision sur les suites de la PR 799 ; à toutes les largeurs, décision du 02/12/2026, #908 point 2)', () => {
  const ICONE = '#aj-root .panel-head .h-ico'

  it('constat sans le correctif : l’icône fait 28 px de large mais rien ne l’empêche de rétrécir', () => {
    feuillesALargeur(375, SANS_CORRECTIF)
    expect(valeur(ICONE, 'width')).toBe('28px')
    expect(valeur(ICONE, 'flex-shrink')).toBe('')
  })

  for (const largeur of [320, 375, 768, 769, 1024, 1440])
    it(`à ${largeur} px : l’icône garde ses 28 px, pour tous les panneaux (une seule règle)`, () => {
      feuillesALargeur(largeur)
      expect(valeur(ICONE, 'flex-shrink')).toBe('0')
      expect(valeur(ICONE, 'width')).toBe('28px')
    })
})

describe('« Échéances prioritaires » entre 1025 et 1100 px (point 6, défaut 2, vérifié par mesure : deux lignes de 1025 à 1050 px)', () => {
  // Réservé à « Échéances prioritaires », premier panneau de sa grille : les autres en-têtes qui passent à la ligne ne sont
  // pas visés (la décision ne nomme que celui-ci).
  const ENTETE = '#aj-root .vfx-grille-echeances-mandats>.panel:first-child .panel-head.vfx-entete-a-la-ligne'
  const TITRE = '#aj-root .vfx-grille-echeances-mandats>.panel:first-child .vfx-entete-a-la-ligne>div:not(.h-ico):not(.right)'
  const AUTRE_ENTETE = '#aj-root .panel-head.vfx-entete-a-la-ligne'

  it('constat sans le correctif : à 1025 px, l’en-tête ne passe pas à la ligne et le titre se réduit', () => {
    feuillesALargeur(1025, SANS_CORRECTIF)
    expect(valeur(ENTETE, 'flex-wrap')).toBe('')
  })

  for (const largeur of [1025, 1050, 1100])
    it(`à ${largeur} px : le lien passe sous le titre quand la place manque (le titre garde sa largeur de texte)`, () => {
      feuillesALargeur(largeur)
      expect(valeur(ENTETE, 'flex-wrap')).toBe('wrap')
      expect(valeur(TITRE, 'flex')).toBe('0 1 auto')
      expect(valeur(TITRE, 'min-width')).toBe('0px')
    })

  for (const largeur of [1101, 1440])
    it(`à ${largeur} px : rien ne change`, () => {
      feuillesALargeur(largeur)
      expect(valeur(ENTETE, 'flex-wrap')).toBe('')
      expect(valeur(TITRE, 'flex')).toBe('')
    })

  for (const largeur of [1025, 1100])
    it(`à ${largeur} px : les autres en-têtes qui passent à la ligne ne sont pas touchés`, () => {
      feuillesALargeur(largeur)
      expect(valeur(AUTRE_ENTETE, 'flex-wrap')).toBe('')
    })

  it('« Échéances prioritaires » est bien le premier panneau de sa grille', () => {
    const source = lireSource('modules', 'mandat', 'TableauDeBordModule.tsx')
    expect(source).toMatch(/<div className="vfx-grille-echeances-mandats">\r?\n\s*<Panel\r?\n\s*title="Échéances prioritaires"/)
  })
})

describe('icône des tuiles d’« Ordonnances & missions » écrasée par une mention longue (#986 · d4 A, réponses du référent métier du 14/12/2026)', () => {
  // Réservé aux tuiles de cet écran, comme la correction simulée sur la page de validation : la règle d'aj.css vaut pour
  // toutes les tuiles du module, mais les autres écrans n'ont pas été vérifiés ni montrés.
  const ICONE = '#aj-root .vfx-tuiles-missions .kpi .ico'
  const ICONE_DES_TUILES = '#aj-root .kpi .ico'

  it('constat sans le correctif : l’icône fait 32 px de large mais rien ne l’empêche de rétrécir', () => {
    feuillesALargeur(375, SANS_CORRECTIF)
    expect(valeur(ICONE_DES_TUILES, 'width')).toBe('32px')
    expect(valeur(ICONE_DES_TUILES, 'flex-shrink')).toBe('')
    expect(valeur(ICONE, 'flex-shrink')).toBe('')
  })

  it('le sélecteur de la règle trouve les quatre tuiles de l’écran, « Mission expirée » comprise', () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastProvider>
          <OrdonnancesMissionsModule />
        </ToastProvider>
      </div>,
    )
    const icones = Array.from(document.querySelectorAll(ICONE.replace('#aj-root ', '')))
    expect(icones).toHaveLength(4)
    expect(icones).toHaveLength(document.querySelectorAll('.kpi .ico').length)
    expect(icones.map((icone) => icone.closest('.kpi')?.querySelector('.lbl')?.textContent)).toContainEqual(
      expect.stringMatching(/^Missions? expirées?$/),
    )
  })

  for (const largeur of [320, 375, 414, 768, 1024, 1440])
    it(`à ${largeur} px : l’icône des tuiles de l’écran garde ses 32 px ; les tuiles des autres écrans ne changent pas`, () => {
      feuillesALargeur(largeur)
      expect(valeur(ICONE, 'flex-shrink')).toBe('0')
      expect(valeur(ICONE_DES_TUILES, 'width')).toBe('32px')
      expect(valeur(ICONE_DES_TUILES, 'flex-shrink')).toBe('')
    })
})
