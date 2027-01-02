import './fuseau-paris'
import 'fake-indexeddb/auto'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CleFormModal } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/CleFormModal'
import { LotFormModal } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/LotFormModal'
import { OngletLots } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/OngletLots'
import type { LigneLot } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Écran « Lots & copropriétaires » en données réelles, défauts vus sur les captures du 19/12/2026 (tête 92e4ee0ff) :
 * - sur la fiche du téléphone, les étiquettes « Quote-part des parties communes » et « Copropriétaire en place et compte »
 *   prenaient la ligne et écrasaient la valeur (« 320/1 00 », copropriétaire coupé ; à 320 px, un seul chiffre et plus de
 *   copropriétaire). La valeur passe sous son étiquette (pleineLargeur de DataTable, comme « Encaissement » et « Actions »
 *   de l'écran Encaissements, « Copropriétaire » de l'analyse d'un relevé) ;
 * - fiche d'un lot sans copropriétaire : « Corriger » à droite comme sur les autres fiches, « Rattacher un copropriétaire »
 *   à la suite ; sur ordinateur, rien ne change (boutons à gauche de la cellule) ;
 * - « Absent de la clé » (et « À saisir ») en texte courant, pas en police à chasse fixe comme un nombre ;
 * - aide du champ Base : espaces insécables dans les nombres.
 * Puis les défauts d'aspect du point Q37 (décision du 22/12/2026) : tableau d'un lot sans copropriétaire qui défilait de
 * 11 px à 1 024 px, aide « Facultatif. » collée à l'encadré de la clé 001. En-têtes des onglets :
 * correctifs-entetes-affichage.test.tsx.
 * Puis les points 1109-8 et 1110-7 (décision du 28/12/2026) : encadrés de la fenêtre d'une clé collés à la ligne du total,
 * motif d'un rattachement qui ne s'annule plus, sur la ligne du lot.
 * Feuilles du module chargées à une largeur donnée ; jsdom ne calcule pas la mise en page, mesurée dans Chrome par l'outil
 * de capture de la PR (débordement nul à 375 et 320 px).
 */

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
})

const ETIQUETTE_QUOTE_PART = 'Quote-part des parties communes'
const ETIQUETTE_COPROPRIETAIRE = 'Copropriétaire en place et compte'

/** Lignes fictives : un lot tenu, un lot sans copropriétaire, sans quote-part et absent de la clé 001. */
const LIGNES: LigneLot[] = [
  {
    lotId: 'L1',
    numero: '1',
    nature: 'Appartement',
    usage: 'Habitation',
    quotePart: '320/1\u00A0000',
    cle001: '320',
    titulaires: ['Personne 1 — Copropriétaire 1/1 · compte 00001'],
    sansCoproprietaire: false,
    etats: [{ kind: 'sage', texte: 'Droits complets' }],
  },
  {
    lotId: 'L3',
    numero: '3',
    nature: 'Boutique',
    usage: 'Commercial',
    quotePart: 'À saisir',
    cle001: 'Absent de la clé',
    titulaires: [],
    sansCoproprietaire: true,
    etats: [
      { kind: 'rust', texte: 'Sans copropriétaire' },
      { kind: 'amber', texte: 'Quote-part à saisir' },
    ],
  },
]

function racine(): HTMLElement {
  const noeud = document.createElement('div')
  noeud.id = 'aj-root'
  document.body.appendChild(noeud)
  return noeud
}

function rendreOnglet(annulables: ReadonlySet<string> = new Set(), motifs: ReadonlyMap<string, string> = new Map()): HTMLElement[] {
  render(<OngletLots lignes={LIGNES} annulables={annulables} motifs={motifs} onSaisir={vi.fn()} onCorriger={vi.fn()} onRattacher={vi.fn()} onAnnuler={vi.fn()} />, { container: racine() })
  return within(screen.getByRole('table', { name: 'Lots' })).getAllByRole('row').slice(1)
}

const cellule = (rangee: HTMLElement, etiquette: string): HTMLElement => {
  const trouvee = within(rangee)
    .getAllByRole('cell')
    .find((c) => c.getAttribute('data-label') === etiquette)
  if (!trouvee) throw new Error(`cellule « ${etiquette} » absente`)
  return trouvee
}

describe('fiches du téléphone : chaque valeur lisible en entier', () => {
  it('seules la quote-part et le copropriétaire passent sous leur étiquette, valeur entière dans sa cellule', () => {
    const [tenu, sansCoproprietaire] = rendreOnglet()
    for (const rangee of [tenu, sansCoproprietaire]) {
      const pleines = within(rangee)
        .getAllByRole('cell')
        .filter((c) => c.classList.contains('vfx-fiche-pleine'))
        .map((c) => c.getAttribute('data-label'))
      expect(pleines).toEqual([ETIQUETTE_QUOTE_PART, ETIQUETTE_COPROPRIETAIRE])
    }
    expect(cellule(tenu, ETIQUETTE_QUOTE_PART).textContent).toBe('320/1\u00A0000')
    expect(cellule(tenu, ETIQUETTE_COPROPRIETAIRE).textContent).toBe('Personne 1 — Copropriétaire 1/1 · compte 00001')
  })

  it('à 375 et 320 px, l’étiquette passe au-dessus de la valeur ; à côté pour les autres ; sur ordinateur (769 px), rien ne change', () => {
    for (const [largeur, direction] of [
      [375, 'column'],
      [320, 'column'],
      [769, 'row'],
    ] as const) {
      cleanup()
      retirerFeuilles()
      document.body.innerHTML = ''
      feuillesALargeur(largeur)
      const [tenu] = rendreOnglet()
      expect(getComputedStyle(cellule(tenu, ETIQUETTE_QUOTE_PART)).flexDirection).toBe(direction)
      expect(getComputedStyle(cellule(tenu, ETIQUETTE_COPROPRIETAIRE)).flexDirection).toBe(direction)
      expect(getComputedStyle(cellule(tenu, 'Nature')).flexDirection).toBe('row')
      expect(getComputedStyle(cellule(tenu, 'Clé 001')).flexDirection).toBe('row')
    }
  })
})

describe('fiche d’un lot sans copropriétaire : boutons de la cellule « Actions »', () => {
  it('« Corriger » puis « Rattacher un copropriétaire », dans un bloc en ligne qui suit l’alignement du texte (à droite sur la fiche)', () => {
    feuillesALargeur(375)
    const [tenu, sansCoproprietaire] = rendreOnglet()
    const boutons = within(cellule(sansCoproprietaire, 'Actions')).getAllByRole('button')
    expect(boutons.map((b) => b.textContent)).toEqual(['Corriger', 'Rattacher un copropriétaire'])
    const bloc = boutons[0].parentElement as HTMLElement
    expect(boutons[1].parentElement).toBe(bloc)
    // Bloc en ligne, pas une boîte flex : ses boutons se rangent selon l'alignement du texte de la cellule, à droite sur la
    // fiche du téléphone (règle des fiches), à gauche sur ordinateur, comme « Corriger » seul sur les autres fiches.
    expect(getComputedStyle(bloc).display).toBe('inline-block')
    expect(getComputedStyle(cellule(sansCoproprietaire, 'Actions')).textAlign).toBe('right')
    const seul = within(cellule(tenu, 'Actions')).getAllByRole('button')
    expect(seul.map((b) => b.textContent)).toEqual(['Corriger'])
    expect(getComputedStyle(seul[0].parentElement as HTMLElement).display).toBe('inline-block')
  })

  it('« Annuler le rattachement » prend la même place, pour un lot tenu dont le rattachement s’annule', () => {
    // Un lot sans copropriétaire garde « Rattacher… », même si l'ancienne liste le donne encore pour annulable.
    const [tenu, sansCoproprietaire] = rendreOnglet(new Set(['L1', 'L3']))
    const boutons = within(cellule(tenu, 'Actions')).getAllByRole('button')
    expect(boutons.map((b) => b.textContent)).toEqual(['Corriger', 'Annuler le rattachement'])
    expect(boutons[1].getAttribute('aria-label')).toBe('Annuler le rattachement du lot 1')
    expect(boutons[1].className).toBe(boutons[0].className)
    expect(boutons[1].parentElement).toBe(boutons[0].parentElement)
    expect(within(cellule(sansCoproprietaire, 'Actions')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Corriger', 'Rattacher un copropriétaire'])
  })
})

describe('rattachement qui ne s’annule plus : le motif sur la ligne du lot (décision du 28/12/2026, point 1110-7)', () => {
  const MOTIF = 'Un appel déjà écrit, exigible le 01/01/2027, porte sur ce lot.'
  const MOTIFS = new Map([
    ['L1', MOTIF],
    ['L3', MOTIF],
  ])

  it('à la place du bouton : « Annulation impossible » puis le motif, sous « Corriger »', () => {
    const [tenu] = rendreOnglet(new Set(), MOTIFS)
    const actions = cellule(tenu, 'Actions')
    expect(within(actions).getAllByRole('button').map((b) => b.textContent)).toEqual(['Corriger'])
    const motif = within(actions).getByText(MOTIF)
    expect(motif.textContent).toBe(MOTIF)
    expect(motif.previousElementSibling?.textContent).toBe('Annulation impossible')
    expect(actions.textContent).toBe(`CorrigerAnnulation impossible${MOTIF}`)
  })

  it('pas de motif : ni titre ni texte', () => {
    const [tenu] = rendreOnglet()
    expect(cellule(tenu, 'Actions').textContent).toBe('Corriger')
  })

  it('un bouton possible l’emporte : annulation proposée, ou lot sans copropriétaire', () => {
    const [tenu, sansCoproprietaire] = rendreOnglet(new Set(['L1']), MOTIFS)
    expect(cellule(tenu, 'Actions').textContent).toBe('CorrigerAnnuler le rattachement')
    expect(cellule(sansCoproprietaire, 'Actions').textContent).toBe('CorrigerRattacher un copropriétaire')
  })
})

describe('défauts d’aspect du point Q37 (décision du 22/12/2026)', () => {
  /** Marge droite écrite sur l'élément ; vide : celle du tableau (22 px). */
  const margeDroite = (element: HTMLElement): string => element.style.paddingRight

  it('en-têtes longs : marge droite réduite, les cellules gardent la leur (le tableau tient à 1 024 px)', () => {
    const [tenu] = rendreOnglet()
    const entetes = within(screen.getByRole('table', { name: 'Lots' })).getAllByRole('columnheader')
    expect(entetes.filter((h) => margeDroite(h) === '8px').map((h) => h.textContent)).toEqual([
      'Quote-part des parties communes (état descriptif)',
      'Clé 001 (état de répartition des charges)',
      'Copropriétaire en place et compte',
    ])
    expect(entetes.filter((h) => !['', '8px'].includes(margeDroite(h)))).toEqual([])
    // Une marge écrite sur les cellules décalerait les fiches du téléphone.
    expect(within(tenu).getAllByRole('cell').map(margeDroite)).toEqual(Array(8).fill(''))
  })

  it('fenêtre d’un lot : l’encadré de la clé 001 s’écarte de l’aide « Facultatif. » comme les champs entre eux', () => {
    render(<LotFormModal lot={null} lotsDuSyndicat={[]} cleGeneraleExiste onClose={vi.fn()} onEnregistrer={vi.fn(async () => true)} />, {
      container: racine(),
    })
    expect((screen.getByText('La clé 001 n’est pas modifiée').closest('.alert')?.parentElement as HTMLElement).style.marginTop).toBe('14px')
  })
})

describe('fenêtre d’une clé : encadrés écartés de la ligne du total (décision du 28/12/2026, point 1109-8)', () => {
  it('lot absent de la clé 001 et total différent de la base : 14 px au-dessus de chaque encadré, comme dans la fenêtre d’un lot', () => {
    const lot = (id: string, numero: string) => ({ id, coproprieteId: 'C1', numero, tantiemes: { numerateur: 500, denominateur: 1000 } })
    render(
      <CleFormModal
        cle={{ id: 'K1', code: '001', libelle: 'Charges communes générales', lots: [{ lotId: 'L1', tantiemes: 500 }], baseDeclaree: 1000 } as never}
        verrouillee={false}
        codesPris={['001']}
        lotsDuSyndicat={[lot('L1', '1'), lot('L2', '2')] as never}
        onClose={vi.fn()}
        onEnregistrer={vi.fn(async () => true)}
      />,
      { container: racine() },
    )
    const encadres = Array.from(document.querySelectorAll('.alert'))
    expect(encadres).toHaveLength(2)
    expect(encadres.map((e) => (e.parentElement as HTMLElement).style.marginTop)).toEqual(['14px', '14px'])
  })
})

describe('textes et nombres', () => {
  it('« Absent de la clé » et « À saisir » en texte courant ; les nombres en police à chasse fixe', () => {
    const [tenu, sansCoproprietaire] = rendreOnglet()
    expect(cellule(tenu, 'Clé 001').querySelector('.mono')?.textContent).toBe('320')
    expect(cellule(tenu, ETIQUETTE_QUOTE_PART).querySelector('.mono')?.textContent).toBe('320/1\u00A0000')
    expect(cellule(sansCoproprietaire, 'Clé 001').textContent).toBe('Absent de la clé')
    expect(cellule(sansCoproprietaire, 'Clé 001').querySelector('.mono')).toBeNull()
    expect(cellule(sansCoproprietaire, ETIQUETTE_QUOTE_PART).textContent).toBe('À saisir')
    expect(cellule(sansCoproprietaire, ETIQUETTE_QUOTE_PART).querySelector('.mono')).toBeNull()
  })

  it('aide du champ Base de la fenêtre d’un lot : espaces insécables dans « 1 000 » et « 10 000 »', () => {
    render(<LotFormModal lot={null} lotsDuSyndicat={[]} cleGeneraleExiste={false} onClose={vi.fn()} onEnregistrer={vi.fn(async () => true)} />, {
      container: racine(),
    })
    expect(screen.getByText(/^Total des quotes-parts de l’immeuble/).textContent).toBe('Total des quotes-parts de l’immeuble (1\u00A0000, 10\u00A0000…).')
  })
})
