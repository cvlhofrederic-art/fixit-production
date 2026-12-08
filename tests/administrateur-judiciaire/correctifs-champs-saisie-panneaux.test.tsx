import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalculateurMajorite } from '@/components/administrateur-judiciaire/modules/mandat/CalculateurMajorite'
import { RedactionAutomatiqueJuge } from '@/components/administrateur-judiciaire/modules/mandat/composants/RedactionAutomatiqueJuge'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import type { Fiche360Copropriete } from '@/lib/administrateur-judiciaire/domain/fiche-360'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Champs de saisie habillés comme les listes déroulantes de la PR 909 (décision du 02/12/2026, page « Suites du 01/12 »,
 * point #909 · 4, réponse A).
 *
 * Constat : la PR 909 a habillé les listes du module (aj-correctifs.css, règle « :where(select:not(.btn)) ») ; les champs
 * de saisie voisins gardent l'aspect du navigateur (cadre noir fin, angles droits). Dans le calculateur de majorité de
 * l'AG élective, « Majorité » (liste) fait 42 px de haut, « Voix pour », « Voix contre » et « Abstentions » environ deux fois
 * moins : alignés par le bas, le libellé « Majorité » est environ 20 px plus haut que les trois autres. Dans la rédaction du
 * dossier du juge, « Document » est habillée, « Signataire » et « Observations complémentaires » ne le sont pas.
 *
 * Option retenue (A) : dans ces deux panneaux seulement, les champs de saisie prennent l'aspect des listes de la PR 909
 * (hauteur, cadre, angles, police), pour que les libellés s'alignent. Les autres champs du module ne changent pas.
 *
 * Hauteur, mesurée dans Chrome (jsdom ne calcule pas la mise en page) : avec les réglages de la liste (10 px en haut et en
 * bas), un champ d'une ligne fait 40 px, la liste 42 px, car Chrome ajoute 1 px au-dessus et au-dessous du texte d'une
 * liste. Le champ d'une ligne prend donc 11 px en haut et en bas : 42 px, libellés alignés. Les zones de texte (plusieurs
 * lignes, sans liste à côté) gardent le remplissage de la liste. « Signataire » est dans une grille dont la ligne est
 * plus haute (sous « Document », une phrase d'aide) : son libellé ne s'étire plus, sinon le champ ferait 52 px.
 * « Texte rédigé », la grande zone affichée après la rédaction, est habillée aussi, comme la zone des observations
 * (réponses du référent métier du 07/12/2026, #961 · c1, réponse A). Les quatre effets de l'habillage soumis le 07/12/2026
 * sont validés tels quels (même relevé, #961 · c2, réponse A) : « Copropriétaires pour (nombre) » et « Durée de
 * prorogation » habillés, observations dans la police de l'écran, « Signataire » calé en haut, 11 px pour un champ d'une
 * ligne. Ces tests comparent le style calculé de chaque champ à celui de la liste du même panneau.
 */

// Rédaction rendue sans moteur : seul le champ « Texte rédigé » qui s'affiche après la rédaction est regardé ici.
vi.mock('@/lib/administrateur-judiciaire/domain/actes/actes-juge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/administrateur-judiciaire/domain/actes/actes-juge')>()),
  genererActeJuge: () => ({
    titre: 'Rapport d’étape fictif',
    texte: 'Texte fictif du rapport.',
    aCompleter: 0,
    signalements: [],
  }),
}))

/** Classe posée sur les seuls champs visés par la décision. */
const CLASSE = 'vfx-champ-comme-liste'

const MODULE = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')

/** Propriétés qui font l'aspect d'une liste de la PR 909 (règle « :where(select:not(.btn)) » de aj-correctifs.css). */
const ASPECT = ['border', 'border-radius', 'background', 'padding', 'font-size', 'font-family', 'color'] as const

/** Les mêmes, sans le remplissage (celui d'un champ d'une ligne est plus haut d'1 px, voir plus haut). */
const SANS_REMPLISSAGE = ASPECT.filter((propriete) => propriete !== 'padding')

/** Remplissage d'une liste de la PR 909, et celui d'un champ d'une ligne pour la même hauteur dans Chrome. */
const REMPLISSAGE_LISTE = '10px 12px'
const REMPLISSAGE_CHAMP_UNE_LIGNE = '11px 12px'

/** Fiche fictive réduite à ce que lit le panneau de rédaction (régime tiré du fondement). */
const FICHE_FICTIVE = { vue: { fondement: 'Art. 47 du décret du 17 mars 1967' } } as unknown as Fiche360Copropriete

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <div id="aj-root" lang="fr">
          {element}
        </div>
      </ToastContext.Provider>,
    )
  })
}

const aspect = (element: Element, proprietes: readonly string[] = ASPECT): Record<string, string> => {
  const calcule = getComputedStyle(element)
  return Object.fromEntries(proprietes.map((propriete) => [propriete, calcule.getPropertyValue(propriete)]))
}

const champ = (libelle: string) => screen.getByLabelText(libelle) as HTMLInputElement | HTMLTextAreaElement
const liste = (nom: string) => screen.getByRole('combobox', { name: nom })

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

describe('calculateur de majorité de l’AG élective : champs de saisie à l’aspect de la liste « Majorité »', () => {
  for (const largeur of [1440, 375])
    it(`à ${largeur} px : « Voix pour », « Voix contre », « Abstentions » et « Copropriétaires pour (nombre) » ont le cadre, les angles, la police et la hauteur de « Majorité »`, async () => {
      feuillesALargeur(largeur)
      await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
      fireEvent.change(liste('Majorité'), { target: { value: 'art26' } })
      const reference = aspect(liste('Majorité'), SANS_REMPLISSAGE)
      expect(reference['border-radius']).toBe('8px')
      expect(getComputedStyle(liste('Majorité')).padding).toBe(REMPLISSAGE_LISTE)
      for (const libelle of ['Voix pour', 'Voix contre', 'Abstentions', 'Copropriétaires pour (nombre)']) {
        expect(aspect(champ(libelle), SANS_REMPLISSAGE), libelle).toEqual(reference)
        expect(getComputedStyle(champ(libelle)).padding, libelle).toBe(REMPLISSAGE_CHAMP_UNE_LIGNE)
      }
    })

  it('les champs gardent leur largeur (140 px au plus, écrite dans le composant)', async () => {
    feuillesALargeur(1440)
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    expect(champ('Voix pour').style.maxWidth).toBe('140px')
  })
})

describe('rédaction du dossier du juge : champs de saisie à l’aspect de la liste « Document »', () => {
  for (const largeur of [1440, 375])
    it(`à ${largeur} px : « Signataire », « Durée de prorogation » et « Observations complémentaires » ont le cadre, les angles et la police de « Document », les deux premiers sa hauteur`, async () => {
      feuillesALargeur(largeur)
      await rendre(<RedactionAutomatiqueJuge fiche={null} impayes={[]} />)
      fireEvent.change(liste('Type de document'), { target: { value: 'requete_prorogation' } })
      const reference = aspect(liste('Type de document'), SANS_REMPLISSAGE)
      expect(reference['border-radius']).toBe('8px')
      for (const libelle of ['Signataire', 'Durée de prorogation', 'Observations complémentaires'])
        expect(aspect(champ(libelle), SANS_REMPLISSAGE), libelle).toEqual(reference)
      expect(getComputedStyle(champ('Signataire')).padding).toBe(REMPLISSAGE_CHAMP_UNE_LIGNE)
      expect(getComputedStyle(champ('Durée de prorogation')).padding).toBe(REMPLISSAGE_CHAMP_UNE_LIGNE)
      expect(getComputedStyle(champ('Observations complémentaires')).padding).toBe(REMPLISSAGE_LISTE)
    })

  it('« Signataire » ne s’étire pas sur la hauteur de la ligne (sous « Document », une phrase d’aide)', async () => {
    await rendre(<RedactionAutomatiqueJuge fiche={null} impayes={[]} />)
    expect((champ('Signataire').closest('label') as HTMLLabelElement).style.alignContent).toBe('start')
  })

  // « Texte rédigé » (la grande zone affichée après « Rédiger le texte ») est habillée elle aussi, comme la zone des
  // observations (réponses du référent métier du 07/12/2026, #961 · c1, réponse A) : même cadre, mêmes angles, même
  // remplissage que la liste « Document ». Sa police et son interligne restent ceux écrits dans le composant.
  for (const largeur of [1440, 375])
    it(`à ${largeur} px : « Texte rédigé », affiché après « Rédiger le texte », a le cadre, les angles et le remplissage de « Document », comme les observations (police Manrope et interligne écrits dans le composant)`, async () => {
      feuillesALargeur(largeur)
      await rendre(<RedactionAutomatiqueJuge fiche={FICHE_FICTIVE} impayes={[]} />)
      fireEvent.click(screen.getByRole('button', { name: 'Rédiger le texte' }))
      const sansPolice = ASPECT.filter((propriete) => propriete !== 'font-family')
      const texteRedige = aspect(champ('Texte rédigé'), sansPolice)
      expect(champ('Texte rédigé').classList.contains(CLASSE)).toBe(true)
      expect(texteRedige['border-radius']).toBe('8px')
      expect(texteRedige).toEqual(aspect(liste('Type de document'), sansPolice))
      expect(texteRedige).toEqual(aspect(champ('Observations complémentaires'), sansPolice))
      expect(getComputedStyle(champ('Texte rédigé')).padding).toBe(REMPLISSAGE_LISTE)
      expect(champ('Texte rédigé').style.fontFamily).toMatch(/^Manrope\b/)
      expect(champ('Texte rédigé').style.lineHeight).toBe('1.55')
    })
})

describe('les autres champs du module ne changent pas', () => {
  /** Fichiers .tsx du module, chemin relatif écrit avec « / ». */
  const composants = (dossier: string): string[] =>
    readdirSync(dossier).flatMap((nom) => {
      const chemin = join(dossier, nom)
      if (statSync(chemin).isDirectory()) return composants(chemin)
      return nom.endsWith('.tsx') ? [relative(MODULE, chemin).split(sep).join('/')] : []
    })

  it('la classe n’est posée que dans les deux panneaux de la décision', () => {
    const porteurs = composants(MODULE).filter((fichier) => readFileSync(join(MODULE, fichier), 'utf8').includes(CLASSE))
    expect(porteurs.sort()).toEqual(['modules/mandat/CalculateurMajorite.tsx', 'modules/mandat/composants/RedactionAutomatiqueJuge.tsx'])
  })

  it('un champ libre sans la classe garde l’aspect du navigateur ; un champ de formulaire (.field) garde le sien', () => {
    document.body.innerHTML = `<div id="aj-root" lang="fr">
      <label>Note <input id="libre" type="text"></label>
      <textarea id="zone" aria-label="Note longue"></textarea>
      <div class="field"><input id="de-champ" type="text"></div>
    </div>`
    const lire = (id: string) => aspect(document.getElementById(id) as HTMLElement, [...ASPECT, 'width'])
    feuillesALargeur(1440)
    const avec = { libre: lire('libre'), zone: lire('zone'), deChamp: lire('de-champ') }
    retirerFeuilles()
    feuillesALargeur(1440, ['aj.css', 'aj-selecteur-copro.css'])
    expect(avec).toEqual({ libre: lire('libre'), zone: lire('zone'), deChamp: lire('de-champ') })
    expect(avec.libre['border-radius']).not.toBe('8px')
    document.body.innerHTML = ''
  })

  it('les listes de la PR 909 gardent leur règle à faible priorité (:where)', () => {
    expect(readFileSync(join(MODULE, 'styles', 'aj-correctifs.css'), 'utf8')).toMatch(/#aj-root :where\(select:not\(\.btn\)\)\{/)
  })
})
