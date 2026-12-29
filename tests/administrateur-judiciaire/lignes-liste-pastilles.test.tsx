import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { creerModuleGenerique } from '@/components/administrateur-judiciaire/modules/ModuleGenerique'
import { DoleancesModule } from '@/components/administrateur-judiciaire/modules/extranet/DoleancesModule'
import { PlanningModule } from '@/components/administrateur-judiciaire/modules/gestion/PlanningModule'
import { CockpitModule } from '@/components/administrateur-judiciaire/modules/mandat/Cockpit'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { effacerLiaison, ecrireLiaison, type DemandeLiaison } from '@/lib/liaison-copro-aj/stockage'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Décision du 02/12/2026, page « Suites du 01/12 », #908 · 3 A : sur toutes les listes de cette forme (lignes .list-row :
 * vignette, texte, case, colonne de droite), une pastille de statut n'est plus jamais coupée, dès 320 px, sans rien
 * changer là où rien n'est coupé. Mesuré dans Chrome (démonstration, chaque copropriété choisie, deux demandes du portail
 * fictives) :
 * - « Échéances prioritaires » (tableau de bord) : pastille de droite coupée de 320 à 349 px, plus à partir de 350 px.
 *   Sous 350 px, les lignes dont la colonne de droite est une pastille passent à deux colonnes, comme « État des mandats »
 *   sur téléphone (décision du 03/12/2026, #927 · c3 A) : la case vide disparaît, la pastille passe sous le texte,
 *   alignée sur lui. Mêmes lignes : écrans génériques (aucun déclaré aujourd'hui).
 * - « Doléances », lignes « demande du portail » (quatre pastilles dans les détails) : statut coupé jusqu'à 414 px, date
 *   jusqu'à 520 px, et plus loin encore avec des noms plus longs. Leurs détails passent à la ligne, à toutes les
 *   largeurs : rien ne bouge tant qu'ils tiennent sur une ligne.
 * - Rien ne change ailleurs : lignes de démonstration des « Doléances » (aucune pastille coupée), « Planning » (rien de
 *   coupé), cockpit (flèche à droite, ancre redirigée), « État des mandats » (sa propre règle, sous 769 px).
 * Suites de #989 (réponses du référent métier du 09/12/2026), mesurées dans Chrome le 08/12/2026 :
 * - #989 · c1 B : doléances de démonstration des « Doléances », la date de droite restait coupée de 320 à 339 px
 *   (« 30/05 » se lisait « 30/ » à 320 px). Sous 340 px, leurs détails passent à la ligne, comme ceux des demandes du
 *   portail ; la date reste à droite. « Planning » ne change pas.
 * - #989 · c5 B : de 1 025 à 1 028 px, le menu de gauche apparaît et les deux panneaux du tableau de bord sont côte à côte ;
 *   « À préparer » (« Échéances prioritaires ») perdait 1 à 2 px au bord droit, car la règle sous 350 px suit la largeur de
 *   l'écran, pas celle du panneau. La règle suit maintenant la largeur du panneau (requête de conteneur, jusqu'à 309,3 px :
 *   le panneau mesure 307,8 px à 1 025 px de fenêtre, 309,1 px à 1 028, 309,5 px à 1 029) : la pastille passe sous le texte
 *   quand le panneau est aussi étroit, quelle que soit la largeur de fenêtre (barre de défilement comprise). Rien d'autre : au-dessus,
 *   les pastilles entières serrées sur deux lignes restent ainsi (option A non retenue).
 * jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui s'appliquent à chaque largeur.
 */

const SOUS_350 = [320, 349]
const A_PARTIR_DE_350 = [350, 359, 360, 375, 414, 768, 1024, 1440]
const TOUTES = [...SOUS_350, ...A_PARTIR_DE_350]
/** Doléances de démonstration : détails à la ligne sous 340 px (#989 · c1 B). */
const SOUS_340 = [320, 339]
/** Largeurs des lignes à date ou heure à droite (« Doléances », « Planning ») : celles de #989, plus les bords de 340 px. */
const LARGEURS_LIGNES_A_DATE = [...SOUS_340, 340, ...TOUTES.filter((largeur) => largeur !== 320)]
/**
 * Menu de gauche affiché, panneaux du tableau de bord côte à côte : « À préparer » coupée (#989 · c5 B). Couples
 * [largeur de fenêtre, largeur du panneau « Échéances prioritaires »] mesurés dans Chrome le 08/12/2026 (1 025 à 1 028 px :
 * pastille coupée de 1 à 2 px ; 1 029 px : entière). La règle suit la largeur du panneau, pas celle de la fenêtre.
 */
const MENU_ET_PANNEAUX_ETROITS: ReadonlyArray<readonly [number, number]> = [
  [1025, 307.8],
  [1026, 308.2],
  [1027, 308.6],
  [1028, 309.1],
  // Même panneau étroit avec une barre de défilement classique : la fenêtre paraît plus large, pas le panneau.
  [1036, 305],
  [1043, 309],
]
const AUTOUR_DU_MENU: ReadonlyArray<readonly [number, number]> = [
  [1024, 384.2],
  [1029, 309.5],
  [1036, 312.6],
  [1100, 340.7],
  [1440, 610],
]

/** Demandes déposées sur le portail copropriétaire (données fictives) : l'une non vue (« Nouveau »), l'autre vue. */
const DEMANDES_PORTAIL: DemandeLiaison[] = [
  {
    id: 'sig-essai-1',
    codeCopro: 'LM',
    nomCopro: 'Résidence Le Méridien',
    coproprietaireId: 'cp-essai-1',
    nomCoproprietaire: 'Copropriétaire Exemple',
    lot: 'Lot 12 — Apt B3',
    type: 'Infiltration',
    description: 'Tache au plafond',
    priorite: 'normale',
    partieCommune: false,
    zone: '',
    creeLe: '2026-12-07T08:00:00.000Z',
    misAJourLe: '2026-12-07T08:00:00.000Z',
    statut: 'en_attente',
    messages: [],
    vueParAj: false,
  },
  {
    id: 'sig-essai-2',
    codeCopro: 'LM',
    nomCopro: 'Résidence Le Méridien',
    coproprietaireId: 'cp-essai-2',
    nomCoproprietaire: 'Indivision Exemple-Démonstration',
    lot: 'Lot 4',
    type: 'Fuite',
    description: 'Fuite sur colonne',
    priorite: 'urgente',
    partieCommune: true,
    zone: 'cage d’escalier B',
    creeLe: '2026-12-06T08:00:00.000Z',
    misAJourLe: '2026-12-06T08:00:00.000Z',
    statut: 'en_cours',
    messages: [],
    vueParAj: true,
  },
]

beforeAll(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  ecrireLiaison({ version: 1, demandes: DEMANDES_PORTAIL, votes: [], avis: [] })
})

afterEach(() => {
  cleanup()
  retirerFeuilles()
})

afterAll(() => {
  effacerLiaison()
})

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <div id="aj-root" lang="fr">
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
        </ToastContext.Provider>
      </div>,
    )
  })
}

/** Lignes .list-row du panneau dont le titre vaut ce texte (toutes les lignes de la page sans titre). */
const lignes = (titre?: string): HTMLElement[] => {
  const racine = titre
    ? (Array.from(document.querySelectorAll('h3'))
        .find((entete) => entete.textContent === titre)
        ?.closest('.panel') as HTMLElement | undefined)
    : document.body
  expect(racine, `panneau « ${titre} » introuvable`).toBeDefined()
  const trouvees = Array.from((racine as HTMLElement).querySelectorAll<HTMLElement>('.list-row'))
  expect(trouvees.length).toBeGreaterThan(0)
  return trouvees
}

/** Vrai pour une ligne « demande du portail » des « Doléances » : sa première pastille de détails est « Portail · … ». */
const estDemandePortail = (ligne: HTMLElement): boolean =>
  ligne.querySelector('.info .meta .pill')?.textContent?.startsWith('Portail · ') ?? false

/**
 * Disposition d'une ligne : colonnes de la grille, puis, pour chaque élément après le texte, affichage, colonne et
 * alignement (affichage seul pour un élément masqué) ; passage à la ligne des détails. jsdom ne déplie pas le raccourci
 * grid-column et laisse vides les propriétés que rien ne déclare : « auto » et « nowrap » (valeurs initiales) à défaut.
 */
const disposition = (ligne: HTMLElement) => {
  const style = (element: Element) => getComputedStyle(element)
  const details = ligne.querySelector('.info .meta')
  return {
    colonnes: style(ligne).gridTemplateColumns,
    apresLeTexte: Array.from(ligne.children)
      .slice(2)
      .map((element) =>
        style(element).display === 'none'
          ? { affichage: 'none' }
          : {
              affichage: style(element).display,
              colonne: style(element).getPropertyValue('grid-column') || 'auto',
              alignement: style(element).justifySelf || 'auto',
            },
      ),
    details: details ? style(details).flexWrap || 'nowrap' : null,
  }
}

/** Disposition d'origine d'une ligne à date ou heure à droite (trois éléments : vignette, texte, date). */
const DATE_A_DROITE = {
  colonnes: 'auto 1fr auto auto',
  apresLeTexte: [{ affichage: 'block', colonne: 'auto', alignement: 'auto' }],
  details: 'nowrap',
}

describe('« Échéances prioritaires » (tableau de bord) : pastille sous le texte sous 350 px (#908 · 3 A)', () => {
  for (const largeur of SOUS_350)
    it(`à ${largeur} px : deux colonnes, case vide masquée, pastille sous le texte, alignée sur lui`, async () => {
      feuillesALargeur(largeur)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires')) {
        expect(ligne.children).toHaveLength(4)
        expect(ligne.children[3].classList.contains('pill')).toBe(true)
        expect(disposition(ligne)).toEqual({
          colonnes: 'auto 1fr',
          apresLeTexte: [
            { affichage: 'none' },
            { affichage: 'inline-flex', colonne: '2', alignement: 'start' },
          ],
          details: 'nowrap',
        })
      }
    })

  for (const largeur of A_PARTIR_DE_350)
    it(`à ${largeur} px : rien ne change (quatre colonnes, pastille à droite)`, async () => {
      feuillesALargeur(largeur)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires'))
        expect(disposition(ligne)).toEqual({
          colonnes: 'auto 1fr auto auto',
          apresLeTexte: [
            { affichage: 'block', colonne: 'auto', alignement: 'auto' },
            { affichage: 'inline-flex', colonne: 'auto', alignement: 'auto' },
          ],
          details: 'nowrap',
        })
    })

  it('à 320 px, « État des mandats » garde sa propre règle (#927 · c3 A) : ses pastilles ne sont pas réalignées', async () => {
    feuillesALargeur(320)
    await rendre(<TableauDeBordModule />)
    for (const ligne of lignes('État des mandats'))
      expect(disposition(ligne)).toEqual({
        colonnes: 'auto 1fr',
        apresLeTexte: [
          { affichage: 'none' },
          { affichage: 'inline-flex', colonne: '2', alignement: 'auto' },
        ],
        details: 'nowrap',
      })
  })
})

describe('« Échéances prioritaires », panneau de 309,3 px ou moins (menu de gauche affiché, de 1 025 à 1 028 px sans barre de défilement) : pastille sous le texte (#989 · c5 B)', () => {
  /** Disposition d'une ligne d'« Échéances prioritaires » sous 350 px (#908 · 3 A), reprise sur ces quatre largeurs. */
  const PASTILLE_SOUS_LE_TEXTE = {
    colonnes: 'auto 1fr',
    apresLeTexte: [
      { affichage: 'none' },
      { affichage: 'inline-flex', colonne: '2', alignement: 'start' },
    ],
    details: 'nowrap',
  }
  /** Disposition d'origine : quatre colonnes, pastille à droite. */
  const PASTILLE_A_DROITE = {
    colonnes: 'auto 1fr auto auto',
    apresLeTexte: [
      { affichage: 'block', colonne: 'auto', alignement: 'auto' },
      { affichage: 'inline-flex', colonne: 'auto', alignement: 'auto' },
    ],
    details: 'nowrap',
  }

  for (const [largeur, panneau] of MENU_ET_PANNEAUX_ETROITS)
    it(`à ${largeur} px (panneau de ${panneau} px) : deux colonnes, case vide masquée, pastille sous le texte, alignée sur lui`, async () => {
      feuillesALargeur(largeur, undefined, panneau)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires')) {
        expect(ligne.children[3].classList.contains('pill')).toBe(true)
        expect(disposition(ligne)).toEqual(PASTILLE_SOUS_LE_TEXTE)
      }
    })

  for (const [largeur, panneau] of AUTOUR_DU_MENU)
    it(`à ${largeur} px (panneau de ${panneau} px) : rien ne change (quatre colonnes, pastille à droite)`, async () => {
      feuillesALargeur(largeur, undefined, panneau)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('Échéances prioritaires')) expect(disposition(ligne)).toEqual(PASTILLE_A_DROITE)
    })

  for (const largeur of [1025, 1028])
    it(`à ${largeur} px (panneau de 307,8 px) : « État des mandats » ne change pas (pastilles à droite)`, async () => {
      feuillesALargeur(largeur, undefined, 307.8)
      await rendre(<TableauDeBordModule />)
      for (const ligne of lignes('État des mandats')) {
        const { colonnes, apresLeTexte, details } = disposition(ligne)
        expect(colonnes).toBe('auto 1fr auto auto')
        expect(apresLeTexte.map(({ affichage }) => affichage)).not.toContain('none')
        expect(apresLeTexte.map((element) => ('colonne' in element ? element.colonne : null))).toEqual(['auto', 'auto'])
        expect(details).toBe('nowrap')
      }
    })

  it('à 1 025 px, hors du tableau de bord, une liste à pastille ne change pas (écran générique, même panneau étroit)', async () => {
    const Ecran = creerModuleGenerique({
      panels: [
        {
          kind: 'list',
          title: 'Contrats',
          items: [{ thumb: 'CA', title: 'Contrat ascenseur', meta: 'Échéance 2027', pill: 'À renouveler', pillKind: 'amber' }],
        },
      ],
    })
    feuillesALargeur(1025, undefined, 300)
    await rendre(<Ecran />)
    const [ligne] = lignes('Contrats')
    expect(disposition(ligne)).toEqual(PASTILLE_A_DROITE)
  })
})

describe('« Doléances » : détails à la ligne, demandes du portail à toutes les largeurs (#908 · 3 A), doléances de démonstration sous 340 px (#989 · c1 B)', () => {
  it('rend les deux demandes du portail, puis les doléances de démonstration', async () => {
    feuillesALargeur(1440)
    await rendre(<DoleancesModule />)
    const toutes = lignes()
    expect(toutes.filter(estDemandePortail)).toHaveLength(2)
    expect(toutes.filter((ligne) => !estDemandePortail(ligne)).length).toBeGreaterThan(0)
    const [nonVue] = toutes.filter(estDemandePortail)
    expect(Array.from(nonVue.querySelectorAll('.info .meta .pill'), (pastille) => pastille.textContent)).toEqual([
      'Portail · Copropriétaire Exemple',
      'Nouveau',
      'Moyenne',
      'Ouverte',
    ])
  })

  it('les lignes « demande du portail », et elles seules, portent la classe vfx-ligne-demande-portail', async () => {
    feuillesALargeur(1440)
    await rendre(<DoleancesModule />)
    for (const ligne of lignes())
      expect(ligne.classList.contains('vfx-ligne-demande-portail'), ligne.textContent ?? '').toBe(estDemandePortail(ligne))
  })

  it('les doléances de démonstration, et elles seules, portent la classe vfx-ligne-doleance-demo', async () => {
    feuillesALargeur(1440)
    await rendre(<DoleancesModule />)
    for (const ligne of lignes())
      expect(ligne.classList.contains('vfx-ligne-doleance-demo'), ligne.textContent ?? '').toBe(!estDemandePortail(ligne))
  })

  for (const largeur of LARGEURS_LIGNES_A_DATE) {
    const demoALaLigne = SOUS_340.includes(largeur)
    it(`à ${largeur} px : demande du portail, détails à la ligne, date à droite ; doléances de démonstration, détails ${demoALaLigne ? 'à la ligne' : 'sur une ligne'}, date à droite`, async () => {
      feuillesALargeur(largeur)
      await rendre(<DoleancesModule />)
      for (const ligne of lignes()) {
        expect(ligne.children).toHaveLength(3)
        expect(disposition(ligne)).toEqual(
          estDemandePortail(ligne) || demoALaLigne ? { ...DATE_A_DROITE, details: 'wrap' } : DATE_A_DROITE,
        )
      }
    })
  }
})

describe('« Planning » et cockpit : rien ne change, à aucune largeur (#908 · 3 A ; #989 · c1 B)', () => {
  for (const largeur of LARGEURS_LIGNES_A_DATE)
    it(`« Planning », à ${largeur} px : heure à droite, détails sur une ligne`, async () => {
      feuillesALargeur(largeur)
      await rendre(<PlanningModule />)
      for (const ligne of lignes()) {
        expect(ligne.children).toHaveLength(3)
        expect(disposition(ligne)).toEqual(DATE_A_DROITE)
      }
    })

  for (const largeur of SOUS_350)
    it(`cockpit (« Assistants IA »), à ${largeur} px : la flèche reste à droite`, async () => {
      feuillesALargeur(largeur)
      await rendre(<CockpitModule />)
      for (const ligne of lignes('Assistants IA')) {
        expect(ligne.querySelector(':scope > .pill')).toBeNull()
        const { colonnes, apresLeTexte } = disposition(ligne)
        expect(colonnes).toBe('auto 1fr auto auto')
        expect(apresLeTexte.map(({ affichage }) => affichage)).not.toContain('none')
        expect(apresLeTexte.map((element) => ('colonne' in element ? element.colonne : null))).toEqual(['auto', 'auto'])
      }
    })
})

describe('écrans génériques (liste à pastille, aucun déclaré aujourd’hui) : même ligne, même correction', () => {
  const Ecran = creerModuleGenerique({
    panels: [
      {
        kind: 'list',
        title: 'Contrats',
        items: [{ thumb: 'CA', title: 'Contrat ascenseur', meta: 'Échéance 2027', pill: 'À renouveler', pillKind: 'amber' }],
      },
    ],
  })

  for (const largeur of SOUS_350)
    it(`à ${largeur} px : pastille sous le texte`, async () => {
      feuillesALargeur(largeur)
      await rendre(<Ecran />)
      const [ligne] = lignes('Contrats')
      expect(disposition(ligne)).toEqual({
        colonnes: 'auto 1fr',
        apresLeTexte: [
          { affichage: 'none' },
          { affichage: 'inline-flex', colonne: '2', alignement: 'start' },
        ],
        details: 'nowrap',
      })
    })

  for (const largeur of [350, 360])
    it(`à ${largeur} px : rien ne change`, async () => {
      feuillesALargeur(largeur)
      await rendre(<Ecran />)
      const [ligne] = lignes('Contrats')
      expect(disposition(ligne)).toEqual({
        colonnes: 'auto 1fr auto auto',
        apresLeTexte: [
          { affichage: 'block', colonne: 'auto', alignement: 'auto' },
          { affichage: 'inline-flex', colonne: 'auto', alignement: 'auto' },
        ],
        details: 'nowrap',
      })
    })
})
