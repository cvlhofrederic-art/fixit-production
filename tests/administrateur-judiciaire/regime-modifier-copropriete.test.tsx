import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import {
  choixFondementFormulaire,
  fondementApresListeRegime,
  FONDEMENTS_ASSISTANT_MANDAT,
  FONDEMENTS_FORMULAIRE_COPROPRIETE,
  optionsListeRegime,
  valeurListeRegime,
} from '@/lib/administrateur-judiciaire/domain/fondements'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Réponses du référent métier du 09/12/2026, #986 · c6 A (1) : dans la fenêtre « Modifier » d'une copropriété, la liste
 * « Régime » montrait son premier choix, « Syndic judiciaire (art. 46) », quand le fondement enregistré n'était pas écrit
 * comme un de ses quatre choix (Les Tilleuls, en « art. 29-1 — difficulté »). Elle montre désormais le choix qui
 * correspond au fondement enregistré ; si aucun ne correspond, le fondement tel quel, ajouté après les quatre choix.
 * « Enregistrer » sans toucher la liste garde le fondement enregistré, comme avant.
 */

const [ART_46, ART_47, ART_29_1, AD_HOC] = FONDEMENTS_FORMULAIRE_COPROPRIETE

describe('choixFondementFormulaire : le choix de la liste qui correspond au fondement enregistré', () => {
  it.each([
    ['art. 46 — carence', ART_46],
    ['art. 29-1 — difficulté', ART_29_1],
    [FONDEMENTS_ASSISTANT_MANDAT[0], ART_46],
    [FONDEMENTS_ASSISTANT_MANDAT[1], ART_47],
    [FONDEMENTS_ASSISTANT_MANDAT[2], ART_29_1],
    ['Syndic judiciaire', ART_46],
    ['mandataire ad hoc', AD_HOC],
    ['art. 29-1 A', AD_HOC],
    ['art. 29-1 B loi 1965', AD_HOC],
    ['art. 29-1 C', AD_HOC],
  ])('« %s » → « %s »', (fondement, choix) => {
    expect(choixFondementFormulaire(fondement)).toBe(choix)
  })

  it.each(FONDEMENTS_FORMULAIRE_COPROPRIETE)('un choix de la liste se retrouve lui-même (« %s »)', (choix) => {
    expect(choixFondementFormulaire(choix)).toBe(choix)
  })

  it.each(['', '   ', 'Désignation à préciser', null, undefined])('aucun choix pour « %s »', (fondement) => {
    expect(choixFondementFormulaire(fondement)).toBeNull()
  })
})

describe('liste « Régime » en modification : valeur, options et fondement enregistré', () => {
  it('fondement reconnu : le choix correspondant, parmi les quatre choix seulement', () => {
    expect(valeurListeRegime('art. 29-1 — difficulté')).toBe(ART_29_1)
    expect(optionsListeRegime('art. 29-1 — difficulté')).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE])
  })

  it('fondement non reconnu (vide compris) : montré tel quel, ajouté après les quatre choix, jamais un faux choix', () => {
    expect(valeurListeRegime('Désignation à préciser')).toBe('Désignation à préciser')
    expect(optionsListeRegime('Désignation à préciser')).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE, 'Désignation à préciser'])
    expect(valeurListeRegime('')).toBe('')
    expect(optionsListeRegime('')).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE, ''])
  })

  it('fondement non reconnu avec des espaces au bord ou doublés : la valeur de départ est celle que le navigateur donne à l’option', () => {
    // Une <option> sans attribut value a pour valeur son texte, espaces retirés au bord et réduits au milieu.
    expect(valeurListeRegime('  Désignation  à préciser ')).toBe('Désignation à préciser')
    expect(optionsListeRegime('  Désignation  à préciser ')).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE, 'Désignation à préciser'])
    expect(valeurListeRegime('   ')).toBe('')
    expect(optionsListeRegime('   ')).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE, ''])
  })

  it('liste laissée sur sa valeur de départ : le fondement enregistré est gardé tel quel', () => {
    expect(fondementApresListeRegime(ART_29_1, 'art. 29-1 — difficulté')).toBe('art. 29-1 — difficulté')
    expect(fondementApresListeRegime('Désignation à préciser', 'Désignation à préciser')).toBe('Désignation à préciser')
    expect(fondementApresListeRegime('', '')).toBe('')
    expect(fondementApresListeRegime('Désignation à préciser', '  Désignation  à préciser ')).toBe('  Désignation  à préciser ')
    expect(fondementApresListeRegime('', '   ')).toBe('   ')
  })

  it('autre choix : c’est lui qui est enregistré', () => {
    expect(fondementApresListeRegime(ART_46, 'art. 29-1 — difficulté')).toBe(ART_46)
    expect(fondementApresListeRegime(ART_47, 'Désignation à préciser')).toBe(ART_47)
  })
})

describe('fenêtre « Modifier » d’une copropriété (écran « Copropriétés », démonstration)', () => {
  const etat = () => useDonneesStore.getState()
  const fondementDe = (code: string) => {
    const copro = etat().coproprietes.find((candidate) => candidate.code === code)
    return etat().mandats.find((mandat) => mandat.coproprieteId === copro?.id)?.fondement
  }

  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await etat().loadAll()
    await act(async () => {
      render(
        <ToastProvider>
          <CoproprietesModule />
        </ToastProvider>,
      )
    })
    await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
  })

  /** Ouvre « Modifier » sur la carte de la copropriété et renvoie la fenêtre et sa liste « Régime ». */
  function ouvrirModifier(nom: string) {
    const carte = screen.getByText(nom, { selector: '.entity-card__title' }).closest('.panel') as HTMLElement
    fireEvent.click(within(carte).getByRole('button', { name: 'Modifier' }))
    const fenetre = screen.getByRole('dialog', { name: `Modifier ${nom}` })
    return { fenetre, regime: within(fenetre).getByLabelText('Régime') as HTMLSelectElement }
  }

  async function enregistrer(fenetre: HTMLElement): Promise<void> {
    await act(async () => {
      fireEvent.click(within(fenetre).getByRole('button', { name: /Enregistrer/ }))
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }

  const choixAffiches = (liste: HTMLSelectElement) => Array.from(liste.options).map((option) => option.textContent)

  it('Les Tilleuls (« art. 29-1 — difficulté ») : la liste montre « Administration provisoire (art. 29-1) »', () => {
    expect(fondementDe('TL')).toBe('art. 29-1 — difficulté')
    const { regime } = ouvrirModifier('Copropriété Les Tilleuls')
    expect(regime).toHaveValue(ART_29_1)
    expect(regime.selectedOptions[0]?.textContent).toBe(ART_29_1)
    expect(choixAffiches(regime)).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE])
  })

  it('les trois copropriétés en « art. 46 — carence » : « Syndic judiciaire (art. 46) », comme avant', () => {
    for (const nom of ['Résidence Le Méridien', 'Le Clos des Vignes', 'Villa Montaigne']) {
      const { fenetre, regime } = ouvrirModifier(nom)
      expect(regime.selectedOptions[0]?.textContent).toBe(ART_46)
      fireEvent.click(within(fenetre).getByRole('button', { name: 'Annuler' }))
    }
  })

  it('« Enregistrer » sans toucher la liste garde le fondement enregistré', async () => {
    const { fenetre } = ouvrirModifier('Copropriété Les Tilleuls')
    await enregistrer(fenetre)
    expect(fondementDe('TL')).toBe('art. 29-1 — difficulté')
  })

  it('un autre choix est enregistré tel qu’il est écrit dans la liste', async () => {
    const { fenetre, regime } = ouvrirModifier('Copropriété Les Tilleuls')
    fireEvent.change(regime, { target: { value: ART_47 } })
    await enregistrer(fenetre)
    expect(fondementDe('TL')).toBe(ART_47)
  })

  it('fondement non reconnu avec des espaces : la liste ne retombe pas sur son premier choix, et « Enregistrer » le garde', async () => {
    const tilleuls = etat().coproprietes.find((copro) => copro.code === 'TL')
    await act(async () => {
      await etat().updateCopropriete(tilleuls?.id ?? '', {
        nom: 'Copropriété Les Tilleuls',
        adresse: '3 rue des Lilas, 92100 Boulogne-Billancourt',
        nbLots: 24,
        rg: '24/04521',
        fondement: ' Désignation  à préciser ',
      })
    })
    const { fenetre, regime } = ouvrirModifier('Copropriété Les Tilleuls')
    expect(regime).toHaveValue('Désignation à préciser')
    expect(regime.selectedOptions[0]?.textContent).toBe(' Désignation  à préciser '.trim().replace(/\s+/g, ' '))
    await enregistrer(fenetre)
    expect(fondementDe('TL')).toBe(' Désignation  à préciser ')
  })

  it('fondement non reconnu : la liste le montre tel quel, après les quatre choix, et « Enregistrer » le garde', async () => {
    const tilleuls = etat().coproprietes.find((copro) => copro.code === 'TL')
    await act(async () => {
      await etat().updateCopropriete(tilleuls?.id ?? '', {
        nom: 'Copropriété Les Tilleuls',
        adresse: '3 rue des Lilas, 92100 Boulogne-Billancourt',
        nbLots: 24,
        rg: '24/04521',
        fondement: 'Désignation à préciser',
      })
    })
    const { fenetre, regime } = ouvrirModifier('Copropriété Les Tilleuls')
    expect(regime).toHaveValue('Désignation à préciser')
    expect(regime.selectedOptions[0]?.textContent).toBe('Désignation à préciser')
    expect(choixAffiches(regime)).toEqual([...FONDEMENTS_FORMULAIRE_COPROPRIETE, 'Désignation à préciser'])
    await enregistrer(fenetre)
    expect(fondementDe('TL')).toBe('Désignation à préciser')
  })
})
