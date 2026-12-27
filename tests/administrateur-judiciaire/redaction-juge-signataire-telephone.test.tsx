import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RedactionAutomatiqueJuge } from '@/components/administrateur-judiciaire/modules/mandat/composants/RedactionAutomatiqueJuge'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Dossier du juge, panneau « Mode IA · rédaction automatique », sur téléphone (réponses du référent métier du 07/12/2026,
 * #961 · c3, réponse A : « sur téléphone, mettre le champ « Signataire (facultatif) » sous la liste « Document », les
 * deux en entier »).
 *
 * Constat (mesuré dans Chrome le 07/12/2026) : la liste « Document » et le champ « Signataire (facultatif) » restaient
 * côte à côte à toutes les largeurs, dans une grille écrite en ligne (deux colonnes d'au moins 220 px). Sur téléphone, le
 * panneau est plus étroit : le champ du signataire ne se voyait que sur 29, 84 et 123 px de ses 220 px (320, 375 et
 * 414 px d'écran) et il cachait la flèche de la liste, qui fait 480 px (sa plus longue option), dont 230 visibles à 375 px.
 *
 * Correction, celle de la simulation montrée au référent métier (capture 961-2, option A) : sous 769 px (le seuil
 * « téléphone » du module), la grille passe à une colonne, à la largeur du panneau (minmax(0, 1fr)) ; chaque libellé
 * (une grille lui aussi) reçoit la même colonne, pour que la liste se réduise à la largeur du panneau au lieu de garder
 * ses 480 px. Le champ du signataire passe sous la liste ; les deux tiennent en entier. À partir de 769 px, rien ne
 * change : deux colonnes d'au moins 220 px, comme avant. La grille passe donc dans aj-correctifs.css (une déclaration en
 * ligne l'emporterait sur la règle du téléphone).
 *
 * Au-dessus du téléphone (réponses du référent métier du 14/12/2026, #1000 · c1, option A : « au-dessus du téléphone
 * aussi, la liste « Document » se fait aussi étroite que sa colonne ») : de 769 à 1 342 px, la liste gardait ses 480 px
 * dans une colonne plus étroite et passait sous le champ du signataire, qui cachait souvent sa flèche (de 769 à environ
 * 1 005 px, puis d'environ 1 025 à 1 290 px ; mesuré dans Chrome le 10/12/2026). La règle des libellés, celle de la
 * simulation montrée au référent métier (capture 1000-4, option A), vaut maintenant à toutes les largeurs ; la grille
 * garde ses deux colonnes d'au moins 220 px à partir de 769 px. Mesures de la simulation : flèche visible de 769 à
 * 1 440 px, champ du signataire inchangé ; la fin d'un nom très long peut passer sous la flèche. La phrase d'aide sous la
 * liste passe à la ligne à la largeur de la colonne, et non plus à 480 px : une ligne de plus, donc un panneau plus long
 * d'environ 18,6 px, pour la requête en prorogation (de 769 à environ 1 011 px, d'environ 1 025 à 1 299 px) et pour le
 * rapport intermédiaire (de 769 à environ 846 px, d'environ 1 025 à 1 118 px) ; lignes comptées dans Chrome le
 * 16/12/2026 (détail dans aj-correctifs.css).
 *
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur. La mise
 * en page a été mesurée dans Chrome sur la simulation (les deux en entier, panneau plus long de 75 px à 375 et 414 px,
 * de 93 px à 320 px, aucune page qui défile de côté).
 */

/** Classe de la grille « Document » / « Signataire ». */
const CLASSE = 'vfx-grille-document-signataire'

/** Colonnes attendues, écrites avec « , » suivie d'une espace (voir normaliser). */
const UNE_COLONNE = 'minmax(0, 1fr)'
const DEUX_COLONNES = 'minmax(220px, 1fr) minmax(220px, 1fr)'
/** Valeur initiale : aucune colonne écrite, la colonne implicite suit le contenu (une liste y garde la largeur de son plus long choix). */
const SANS_COLONNE = 'none'

const MODULE = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')

/** La valeur lue garde l'écriture de la feuille (sans espace après la virgule) : on la normalise avant de comparer. */
const normaliser = (valeur: string): string => valeur.replace(/\s*,\s*/g, ', ').trim()

async function rendre(): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <div id="aj-root" lang="fr">
          <RedactionAutomatiqueJuge fiche={null} impayes={[]} />
        </div>
      </ToastContext.Provider>,
    )
  })
}

/** Libellé (élément label) qui contient le champ de ce nom. */
const libelleDe = (nom: string): HTMLLabelElement => screen.getByLabelText(nom).closest('label') as HTMLLabelElement

/** Grille qui contient la liste « Document » et le champ « Signataire ». */
const grille = (): HTMLElement => libelleDe('Type de document').parentElement as HTMLElement

/** Disposition lue à une largeur : colonnes et écart de la grille, colonnes de chacun des deux libellés. */
const disposition = () => {
  const calcule = getComputedStyle(grille())
  return {
    affichage: calcule.display,
    colonnes: normaliser(calcule.gridTemplateColumns),
    ecart: calcule.gap,
    colonnesDocument: normaliser(getComputedStyle(libelleDe('Type de document')).gridTemplateColumns),
    colonnesSignataire: normaliser(getComputedStyle(libelleDe('Signataire')).gridTemplateColumns),
  }
}

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

describe('rédaction du dossier du juge : sur téléphone, « Signataire (facultatif) » sous la liste « Document » (#961 · c3 A)', () => {
  it('la liste et le champ sont dans la même grille, la liste d’abord ; la grille porte la classe et n’a plus de colonnes écrites en ligne', async () => {
    await rendre()
    const enfants = Array.from(grille().children)
    expect(enfants).toEqual([libelleDe('Type de document'), libelleDe('Signataire')])
    expect(libelleDe('Type de document').textContent).toMatch(/^Document/)
    expect(libelleDe('Signataire').textContent).toMatch(/^Signataire \(facultatif\)/)
    expect(grille().classList.contains(CLASSE)).toBe(true)
    expect(grille().style.gridTemplateColumns).toBe('')
  })

  for (const largeur of [320, 375, 414, 768])
    it(`à ${largeur} px : une colonne à la largeur du panneau ; la liste et le champ prennent cette largeur, le champ sous la liste`, async () => {
      feuillesALargeur(largeur)
      await rendre()
      expect(disposition()).toEqual({
        affichage: 'grid',
        colonnes: UNE_COLONNE,
        ecart: '10px',
        colonnesDocument: UNE_COLONNE,
        colonnesSignataire: UNE_COLONNE,
      })
    })

  for (const largeur of [769, 1024, 1180, 1440])
    it(`à ${largeur} px : deux colonnes d’au moins 220 px côte à côte ; la liste prend la largeur de sa colonne (#1000 · c1 A)`, async () => {
      feuillesALargeur(largeur)
      await rendre()
      expect(disposition()).toEqual({
        affichage: 'grid',
        colonnes: DEUX_COLONNES,
        ecart: '10px',
        colonnesDocument: UNE_COLONNE,
        colonnesSignataire: UNE_COLONNE,
      })
    })

  it('le champ du signataire reste calé en haut de son libellé, comme avant (#909 · 4)', async () => {
    feuillesALargeur(375)
    await rendre()
    expect(libelleDe('Signataire').style.alignContent).toBe('start')
  })

  for (const largeur of [375, 1024])
    it(`à ${largeur} px, le libellé de « Durée de prorogation », hors de cette grille, ne change pas`, async () => {
      feuillesALargeur(largeur)
      await rendre()
      // La durée ne s'affiche qu'avec une prorogation demandée.
      fireEvent.change(screen.getByRole('combobox', { name: 'Type de document' }), { target: { value: 'requete_prorogation' } })
      const duree = libelleDe('Durée de prorogation')
      expect(duree.parentElement).not.toBe(grille())
      expect(getComputedStyle(duree).gridTemplateColumns).toBe(SANS_COLONNE)
    })

  it('la classe n’est posée que dans RedactionAutomatiqueJuge.tsx', () => {
    const porteurs = readdirSync(MODULE, { recursive: true })
      .map(String)
      .filter((fichier) => fichier.endsWith('.tsx') && readFileSync(join(MODULE, fichier), 'utf8').includes(CLASSE))
      .map((fichier) => fichier.split(sep).join('/'))
    expect(porteurs).toEqual(['modules/mandat/composants/RedactionAutomatiqueJuge.tsx'])
  })
})
