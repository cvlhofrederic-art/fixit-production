import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lirePlafondSaisi, PlafondEmploiFondsCabinet } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/PlafondEmploiFondsCabinet'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import {
  enregistrerModeComptesCabinet,
  enregistrerPlafondEmploiFondsCabinet,
  lireReglagePlafondEmploiFonds,
  lireReglagesComptesCabinet,
} from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ajouterCompteBancaireDemo, initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Décision du 02/12/2026, point #928 · 4, réponse A du référent métier : le réglage du cabinet du plafond d'emploi du
 * fonds de travaux est un montant en euros, par tranche. Il était saisi là où se trouve l'autre réglage du cabinet du
 * module (écran « Banque et recouvrement », panneau « Comptes bancaires du mandat », à côté de « Réglage du cabinet (mode
 * par défaut) »), jusqu'à la décision du 09/12/2026 ci-dessous. Il s'enregistre sur la ligne du cabinet (table « cabinets », champ non indexé : aucune version nouvelle de
 * la base). Données de démonstration (Le Clos des Vignes), fictives.
 * Décision du 09/12/2026, #988 · c1 A : le champ et son bouton sont retirés de l'écran « Banque et recouvrement » ; ils
 * reviennent avec l'écran de l'opération de travaux. Le composant est donc essayé rendu seul, et l'écran ne le montre plus.
 */

const LIBELLE = 'Réglage du cabinet (plafond d’emploi du fonds de travaux par tranche)'
const INDICATION = 'Sert à défaut de plafond fixé par l’acte sur l’opération de travaux, avec une alerte. Vide : aucun réglage.'

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  await ajouterCompteBancaireDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => cleanup())

describe('#928 · 4 A — réglage du cabinet enregistré dans la base locale', () => {
  it('aucun réglage tant qu’il n’est pas saisi ; saisi, puis retiré, sur la seule ligne du cabinet', async () => {
    expect(await lireReglagePlafondEmploiFonds()).toBeNull()
    await enregistrerPlafondEmploiFondsCabinet(8_000)
    expect(await lireReglagePlafondEmploiFonds()).toEqual({ plafondParTrancheCentimes: 8_000 })
    await enregistrerPlafondEmploiFondsCabinet(null)
    expect(await lireReglagePlafondEmploiFonds()).toBeNull()
    expect(await ajDb.cabinets.count()).toBe(1)
  })

  it('le mode de tenue des comptes et le plafond vivent sur la même ligne sans s’écraser', async () => {
    await enregistrerModeComptesCabinet('caisse_depots')
    await enregistrerPlafondEmploiFondsCabinet(12_000)
    await enregistrerModeComptesCabinet('banque_et_caisse_depots')
    expect(await ajDb.cabinets.count()).toBe(1)
    expect(await lireReglagesComptesCabinet()).toEqual({ modeParDefaut: 'banque_et_caisse_depots' })
    expect(await lireReglagePlafondEmploiFonds()).toEqual({ plafondParTrancheCentimes: 12_000 })
  })

  it('refuse un montant qui n’est pas en centimes entiers, positifs ou nuls, sans rien écrire', async () => {
    for (const invalide of [-1, 10.5, Number.NaN])
      await expect(enregistrerPlafondEmploiFondsCabinet(invalide)).rejects.toThrow(/réglage du cabinet invalide.*centimes entiers positifs ou nuls attendus/)
    expect(await ajDb.cabinets.count()).toBe(0)
  })

  it('valeur illisible écrite hors de l’écran : refusée à la lecture, jamais lue comme « aucun réglage »', async () => {
    await ajDb.cabinets.add({ id: 'cab-1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', plafondEmploiFondsTrancheCentimes: -5 } as never)
    await expect(lireReglagePlafondEmploiFonds()).rejects.toThrow(/réglage du cabinet invalide \(-5\)/)
  })
})

describe('#928 · 4 A — saisie du montant en euros', () => {
  it('vide : aucun réglage ; euros à la virgule ou au point, avec ou sans espaces et « € » ; sinon illisible', () => {
    expect(lirePlafondSaisi('')).toBeNull()
    expect(lirePlafondSaisi('   ')).toBeNull()
    expect(lirePlafondSaisi('80')).toBe(8_000)
    expect(lirePlafondSaisi('1 500,50 €')).toBe(150_050)
    expect(lirePlafondSaisi('12.5')).toBe(1_250)
    expect(lirePlafondSaisi('0')).toBe(0)
    for (const illisible of ['-10', 'abc', '10,555', '(80)']) expect(lirePlafondSaisi(illisible)).toBe('illisible')
  })

  it('un point suivi de trois chiffres, sans virgule (« 1.500 », séparateur des milliers ?) : illisible, jamais 1,50 €', () => {
    for (const ambigu of ['1.500', '1.500 €', '12.000', ' 1.500 ', '.500', '1.500EUR']) expect(lirePlafondSaisi(ambigu)).toBe('illisible')
    // Avec la virgule décimale, le point est forcément celui des milliers ; avec un ou deux chiffres après, c'est une décimale.
    expect(lirePlafondSaisi('1.500,00')).toBe(150_000)
    expect(lirePlafondSaisi('1.5')).toBe(150)
    expect(lirePlafondSaisi('1.50')).toBe(150)
    expect(lirePlafondSaisi('1 500')).toBe(150_000)
  })
})

async function rendre() {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <PlafondEmploiFondsCabinet />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(champ()).not.toBeDisabled())
  return { push }
}

const champ = () => screen.getByLabelText(LIBELLE) as HTMLInputElement
const bouton = () => screen.getByRole('button', { name: 'Enregistrer le plafond' })

async function enregistrer(push: ReturnType<typeof vi.fn<ToastApi['push']>>, texte: string) {
  const avant = push.mock.calls.length
  fireEvent.change(champ(), { target: { value: texte } })
  await act(async () => {
    fireEvent.click(bouton())
  })
  await patienter()
  return push.mock.calls.slice(avant).map(([toast]) => toast)
}

describe('#928 · 4 A — champ du réglage du cabinet, rendu seul (hors écran depuis la décision du 09/12/2026, #988 · c1 A)', () => {
  it('le champ est en euros, avec ce qu’il fait', async () => {
    await rendre()
    expect(champ().value).toBe('')
    const bloc = champ().closest('.field') as HTMLElement
    expect(bloc.textContent).toContain('€')
    expect(bloc.querySelector('.field-hint')?.textContent).toBe(INDICATION)
  })

  it('« Enregistrer le plafond » : écrit dans la base, le dit par un toast, et le relit au rendu suivant', async () => {
    const { push } = await rendre()
    const toasts = await enregistrer(push, '80')
    expect(toasts).toEqual([{ kind: 'success', title: 'Réglage du cabinet enregistré', desc: 'Plafond d’emploi du fonds de travaux par tranche : 80,00 €.' }])
    expect(await lireReglagePlafondEmploiFonds()).toEqual({ plafondParTrancheCentimes: 8_000 })
    cleanup()
    await rendre()
    expect(champ().value).toBe('80,00')
  })

  it('champ vidé : le réglage est retiré', async () => {
    await enregistrerPlafondEmploiFondsCabinet(8_000)
    const { push } = await rendre()
    expect(champ().value).toBe('80,00')
    const toasts = await enregistrer(push, '')
    expect(toasts).toEqual([{ kind: 'success', title: 'Réglage du cabinet enregistré', desc: 'Plafond d’emploi du fonds de travaux par tranche : aucun.' }])
    expect(await lireReglagePlafondEmploiFonds()).toBeNull()
  })

  it('montant illisible : signalé sous le champ, rien n’est écrit', async () => {
    const { push } = await rendre()
    const toasts = await enregistrer(push, '-10')
    expect(toasts).toEqual([])
    expect(within(champ().closest('.field') as HTMLElement).getByRole('alert').textContent).toBe('Montant en euros attendu, par exemple 1 500,00 ; vide : aucun réglage.')
    expect(champ().getAttribute('aria-invalid')).toBe('true')
    expect(await ajDb.cabinets.count()).toBe(0)
  })

  it('« 1.500 » : signalé sous le champ comme illisible, rien n’est écrit (pas de plafond de 1,50 €)', async () => {
    const { push } = await rendre()
    const toasts = await enregistrer(push, '1.500')
    expect(toasts).toEqual([])
    expect(within(champ().closest('.field') as HTMLElement).getByRole('alert').textContent).toBe('Montant en euros attendu, par exemple 1 500,00 ; vide : aucun réglage.')
    expect(await ajDb.cabinets.count()).toBe(0)
  })

  it('valeur enregistrée illisible : dite sous le champ, jamais montrée comme « aucun » ; un montant saisi la remplace', async () => {
    await ajDb.cabinets.add({ id: 'cab-1', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', plafondEmploiFondsTrancheCentimes: -5 } as never)
    const push = vi.fn<ToastApi['push']>(() => undefined)
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
          <PlafondEmploiFondsCabinet />
        </ToastContext.Provider>,
      )
    })
    await waitFor(() => expect(within(champ().closest('.field') as HTMLElement).queryByRole('alert')).not.toBeNull())
    expect(within(champ().closest('.field') as HTMLElement).getByRole('alert').textContent).toMatch(/^Réglage enregistré illisible : .*réglage du cabinet invalide \(-5\)/)
    expect(champ().getAttribute('aria-invalid')).toBe('true')
    expect(champ().value).toBe('')
    expect(champ()).not.toBeDisabled()
    const toasts = await enregistrer(push, '80')
    expect(toasts).toEqual([{ kind: 'success', title: 'Réglage du cabinet enregistré', desc: 'Plafond d’emploi du fonds de travaux par tranche : 80,00 €.' }])
    expect(await lireReglagePlafondEmploiFonds()).toEqual({ plafondParTrancheCentimes: 8_000 })
    expect(within(champ().closest('.field') as HTMLElement).queryByRole('alert')).toBeNull()
    expect(await ajDb.cabinets.count()).toBe(1)
  })

  it('désactivé (disabled) : ni saisie ni enregistrement, même une fois le réglage lu', async () => {
    await enregistrerPlafondEmploiFondsCabinet(8_000)
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <PlafondEmploiFondsCabinet disabled />
        </ToastContext.Provider>,
      )
    })
    // Le réglage enregistré s'affiche : la lecture est finie, seul `disabled` bloque encore le champ et le bouton.
    await waitFor(() => expect(champ().value).toBe('80,00'))
    expect(champ()).toBeDisabled()
    expect(bouton()).toBeDisabled()
  })
})

describe('Décision du 09/12/2026, #988 · c1 A — champ retiré de l’écran « Banque et recouvrement »', () => {
  const panneau = () => within(screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement)

  it('ni le champ, ni « Enregistrer le plafond », ni son indication, même avec un réglage enregistré, qui reste intact', async () => {
    await enregistrerPlafondEmploiFondsCabinet(8_000)
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <TresorerieModule />
        </ToastContext.Provider>,
      )
    })
    await patienter()
    // Panneau prêt : l'autre réglage du cabinet, voisin de l'ancien champ, n'est plus désactivé.
    await waitFor(() => expect(panneau().getByLabelText('Réglage du cabinet (mode par défaut)')).not.toBeDisabled())
    expect(screen.queryByLabelText(LIBELLE)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer le plafond' })).toBeNull()
    expect(screen.queryByText(INDICATION)).toBeNull()
    expect(document.body.textContent).not.toContain('plafond d’emploi du fonds de travaux par tranche')
    expect(await lireReglagePlafondEmploiFonds()).toEqual({ plafondParTrancheCentimes: 8_000 })
  })
})
