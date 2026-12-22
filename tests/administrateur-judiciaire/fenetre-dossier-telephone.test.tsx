import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_DOSSIERS_SUIVI } from '@/components/administrateur-judiciaire/data/suivi-dossiers'
import { DossierSuiviModal } from '@/components/administrateur-judiciaire/modules/cabinet/composants/DossierSuiviModal'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { calculerStatutSuiviDossier } from '@/lib/administrateur-judiciaire/domain/suivi-dossiers'
import { STYLES, feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Fenêtre « Dossier — <nom> » (écran « Suivi des dossiers », bouton « Ouvrir dossier ») sur un petit téléphone
 * (réponses du référent métier du 14/12/2026, #996 · c1, option A : la fenêtre tient dans l'écran dès 320 px).
 *
 * Constat (mesuré dans Chrome le 16/12/2026, base de démonstration, les quatre dossiers) : de 320 à 374 px d'écran, la
 * fenêtre gardait 326,5 px de large ; elle sortait de l'écran à droite de 30,5 px à 320 px, de 0,5 px à 350 px, et
 * tenait à partir de 351 px. Cause : la fenêtre ne se fait pas plus étroite que son contenu. (1) Le champ « Ajouter une
 * diligence » gardait sa largeur propre (194 px, une vingtaine de caractères) dans la largeur minimale de la fenêtre :
 * champ, écart de 8 px et bouton « Ajouter » (86,5 px) font 288,5 px, plus les marges du corps (36 px) et les bords
 * (2 px). (2) Ensuite, la grille « Données de la copropriété » / « Prochaine échéance » (deux colonnes, de 231,7 à
 * 271,5 px selon le dossier) ne tenait pas, pour trois dossiers sur quatre, dans les 234 px du corps d'une fenêtre de
 * 272 px (320 px d'écran moins deux marges de 24 px) : avec le seul champ corrigé, la fenêtre faisait encore de 304,2 à
 * 309,5 px et sortait de l'écran de 8,2 à 13,5 px. (3) Les lignes de la checklist (case, libellé, « Ouvrir », « Envoyer »
 * sur une ligne, dans un cadre en overflow: hidden) cachaient déjà jusqu'à 35,6 px des 89,8 px de « Envoyer » ; fenêtre
 * ramenée à la largeur de l'écran sans passage à la ligne, elles l'auraient caché en entier (jusqu'à 90,1 px).
 *
 * Correction, sous 351 px seulement (là où la fenêtre sortait de l'écran) : le champ ne compte plus sa largeur propre
 * (width: 0 ; flex: 1, écrit en ligne, lui fait toujours prendre la place libre de sa ligne) ; la grille passe à une
 * colonne (« Prochaine échéance » sous « Données de la copropriété ») ; les lignes de la checklist passent à la ligne
 * quand leurs boutons ne tiennent pas. La grille, écrite en ligne avant, passe dans aj-correctifs.css (une déclaration en
 * ligne l'emporterait sur la règle du téléphone), identique à partir de 351 px. Aucun texte ne change.
 *
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur (valeurs
 * calculées par jsdom : « nowrap » et « auto » quand rien n'est déclaré, « flex: 1 » écrit « 1 1 0% ») ; la largeur de la
 * fenêtre se mesure dans Chrome : après correction, 272 px à 320 px d'écran (302 px à 350 px), rien ne sort de l'écran
 * ni du corps de la fenêtre, « Envoyer » se voit en entier ; à partir de 351 px, chaque élément de la fenêtre garde sa
 * place et sa taille au pixel près (quatre dossiers, de 351 à 1 440 px).
 */

/** Classes posées par DossierSuiviModal.tsx. */
const GRILLE = 'vfx-grille-dossier-donnees'
const LIGNE_ETAPE = 'vfx-ligne-etape-dossier'
const SAISIE = 'vfx-saisie-diligence'

const PLACEHOLDER_DILIGENCE = 'Ajouter une diligence (action, appel, courrier…)'

/** Largeurs d'écran où la fenêtre sortait de l'écran (320 à 350 px), et au-dessus (rien ne change). */
const TELEPHONE_ETROIT = [320, 330, 340, 350]
const AU_DESSUS = [351, 360, 375, 414, 768, 1024, 1440]

const MODULE = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')

/** La valeur lue garde l'écriture de la feuille (sans espace après la virgule) : on la normalise avant de comparer. */
const normaliser = (valeur: string): string => valeur.replace(/\s*,\s*/g, ', ').trim()

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

/** Fenêtre du dossier de démonstration (code), rendue dans #aj-root, statut calculé comme SuiviDossiersModule (7 jours). */
async function rendre(code: string): Promise<void> {
  const ligne = DEMO_DOSSIERS_SUIVI.find((dossier) => dossier.code === code)
  if (!ligne) throw new Error(`Dossier de démonstration ${code} introuvable`)
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  racine.lang = 'fr'
  document.body.appendChild(racine)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <DossierSuiviModal dossier={{ ...ligne, stat: calculerStatutSuiviDossier(ligne, 7) }} onClose={() => {}} onSave={() => {}} />
      </ToastContext.Provider>,
      { container: racine },
    )
  })
}

/** Grille « Données de la copropriété » / « Prochaine échéance ». */
const grille = (): HTMLElement => screen.getByText('Données de la copropriété').parentElement?.parentElement as HTMLElement

/** Lignes de la checklist (case, libellé, « Ouvrir », « Envoyer »). */
const lignesEtapes = (): HTMLElement[] =>
  screen.getAllByRole('checkbox', { name: /^Étape : / }).map((caseACocher) => caseACocher.parentElement as HTMLElement)

const saisie = (): HTMLInputElement => screen.getByPlaceholderText(PLACEHOLDER_DILIGENCE) as HTMLInputElement

/** Disposition lue à une largeur : grille, lignes de la checklist, champ de la diligence. */
const disposition = () => {
  const g = getComputedStyle(grille())
  const s = getComputedStyle(saisie())
  return {
    grille: { affichage: g.display, colonnes: normaliser(g.gridTemplateColumns), ecart: g.gap, margeBasse: g.marginBottom },
    lignes: [...new Set(lignesEtapes().map((ligne) => `${getComputedStyle(ligne).display} ${getComputedStyle(ligne).flexWrap}`))],
    saisie: { largeur: s.width, largeurMin: s.minWidth, flex: saisie().style.flex },
  }
}

describe('fenêtre « Dossier » : elle tient dans l’écran dès 320 px (réponses du référent métier du 14/12/2026, #996 · c1 A)', () => {
  it('constat : la grille, les lignes de la checklist et le champ de la diligence portent leur classe ; la grille n’a plus de colonnes écrites en ligne', async () => {
    await rendre('LM')
    expect(grille().classList.contains(GRILLE)).toBe(true)
    expect(grille().style.gridTemplateColumns).toBe('')
    expect(screen.getByText('Prochaine échéance').parentElement?.parentElement).toBe(grille())
    expect(lignesEtapes()).toHaveLength(6)
    for (const ligne of lignesEtapes()) expect(ligne.classList.contains(LIGNE_ETAPE)).toBe(true)
    expect(saisie().classList.contains(SAISIE)).toBe(true)
  })

  for (const largeur of TELEPHONE_ETROIT)
    it(`à ${largeur} px : une colonne, lignes de la checklist à la ligne, champ de la diligence sans largeur propre`, async () => {
      feuillesALargeur(largeur)
      await rendre('LM')
      expect(disposition()).toEqual({
        grille: { affichage: 'grid', colonnes: 'minmax(0, 1fr)', ecart: '16px', margeBasse: '16px' },
        lignes: ['flex wrap'],
        saisie: { largeur: '0px', largeurMin: 'auto', flex: '1 1 0%' },
      })
    })

  for (const largeur of AU_DESSUS)
    it(`à ${largeur} px : rien ne change (deux colonnes, lignes de la checklist sur une ligne, champ à sa largeur propre)`, async () => {
      feuillesALargeur(largeur)
      await rendre('LM')
      expect(disposition()).toEqual({
        grille: { affichage: 'grid', colonnes: '1fr 1fr', ecart: '16px', margeBasse: '16px' },
        lignes: ['flex nowrap'],
        saisie: { largeur: 'auto', largeurMin: 'auto', flex: '1 1 0%' },
      })
    })

  for (const code of ['CV', 'TL', 'VM'])
    it(`à 320 px, dossier ${code} : même disposition`, async () => {
      feuillesALargeur(320)
      await rendre(code)
      expect(disposition().grille.colonnes).toBe('minmax(0, 1fr)')
      expect(disposition().lignes).toEqual(['flex wrap'])
      expect(disposition().saisie.largeur).toBe('0px')
    })

  it('aj-correctifs.css : la grille partout, le téléphone seulement sous 351 px (@media (max-width: 350px))', () => {
    const feuille = document.createElement('style')
    feuille.textContent = readFileSync(join(STYLES, 'aj-correctifs.css'), 'utf8')
    document.head.appendChild(feuille)
    const touchees = Array.from((feuille.sheet as CSSStyleSheet).cssRules).flatMap((regle) => {
      if (regle instanceof CSSStyleRule) return [{ media: '', texte: regle.cssText }]
      if (regle instanceof CSSMediaRule)
        return Array.from(regle.cssRules, (r) => ({ media: regle.media.mediaText, texte: r.cssText }))
      return []
    }).filter(({ texte }) => [GRILLE, LIGNE_ETAPE, SAISIE].some((classe) => texte.includes(classe)))
    feuille.remove()
    expect(touchees.map(({ media, texte }) => `${media} | ${normaliser(texte.replace(/\s+/g, ' '))}`)).toEqual([
      ` | #aj-root .${GRILLE} { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }`,
      `(max-width: 350px) | #aj-root .${GRILLE} { grid-template-columns: minmax(0, 1fr); }`,
      `(max-width: 350px) | #aj-root .${LIGNE_ETAPE} { flex-wrap: wrap; }`,
      `(max-width: 350px) | #aj-root .${SAISIE} { width: 0px; }`,
    ])
  })

  it('les trois classes ne sont posées que dans DossierSuiviModal.tsx', () => {
    for (const classe of [GRILLE, LIGNE_ETAPE, SAISIE]) {
      const porteurs = readdirSync(MODULE, { recursive: true })
        .map(String)
        .filter((fichier) => /\.tsx?$/.test(fichier) && readFileSync(join(MODULE, fichier), 'utf8').includes(classe))
        .map((fichier) => fichier.split(sep).join('/'))
      expect(porteurs).toEqual(['modules/cabinet/composants/DossierSuiviModal.tsx'])
    }
  })
})
