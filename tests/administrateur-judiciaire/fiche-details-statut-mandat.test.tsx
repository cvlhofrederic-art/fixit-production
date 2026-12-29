import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FICHES_COPROPRIETES_DEMO } from '@/components/administrateur-judiciaire/data/coproprietes'
import { CoproprietesModule } from '@/components/administrateur-judiciaire/modules/patrimoine/CoproprietesModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoCoproprietes, repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Fiche « Détails » d'une copropriété, décision du 07/12/2026 (réponses du référent métier, #960 · c4 A) : la
 * première pastille de l'en-tête est le statut du mandat, la même que sur la carte du portefeuille. Avant, c'était le
 * champ « statutGestion » de la fiche (« En gestion » ou « Sorti », « En gestion » à la création, jamais changé) : un
 * mandat archivé y restait « En gestion ». Le champ reste dans la base. Aucun écran ne permet encore d'archiver :
 * mandat archivé fictif, écrit dans la base locale. Données de démonstration fictives.
 */

const NOMS = ['Résidence Le Méridien', 'Le Clos des Vignes', 'Copropriété Les Tilleuls', 'Villa Montaigne']

async function recharger(): Promise<void> {
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

async function reinitialiser(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  await recharger()
}

async function monter(): Promise<void> {
  await act(async () => {
    render(
      <ToastProvider>
        <CoproprietesModule />
      </ToastProvider>,
    )
  })
  await waitFor(() => expect(document.querySelectorAll('.entity-card').length).toBe(4))
}

const carte = (nom: string): HTMLElement =>
  screen.getByText(nom, { selector: '.entity-card__title' }).closest('.entity-card') as HTMLElement

/** Première pastille d'un bloc, telle qu'elle est rendue (texte, teinte et point compris). */
const premierePastille = (bloc: HTMLElement): string => bloc.querySelector('.pill')?.outerHTML ?? ''

const pastilles = (bloc: HTMLElement): string[] =>
  Array.from(bloc.querySelectorAll('.pill')).map((p) => p.textContent ?? '')

async function ouvrirFiche(nom: string): Promise<HTMLElement> {
  fireEvent.click(within(carte(nom)).getByRole('button', { name: 'Détails' }))
  return screen.findByRole('dialog', { name: nom })
}

async function fermerFiche(boite: HTMLElement): Promise<void> {
  fireEvent.click(within(boite).getAllByRole('button', { name: /Fermer/ })[0])
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

async function mandatDe(coproprieteId: string) {
  const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === coproprieteId)
  if (!mandat) throw new Error(`mandat de démonstration introuvable (${coproprieteId})`)
  return mandat
}

beforeEach(reinitialiser)
afterEach(cleanup)

describe('fiche « Détails » : première pastille = statut du mandat (décision du 07/12/2026, #960 · c4 A)', () => {
  it('mandat archivé : la fiche dit « Archivé », comme sa carte, et plus « En gestion »', async () => {
    // Le Clos des Vignes (C2), archivé pour l'exemple ; le champ de sa fiche de démonstration reste « En gestion ».
    expect(FICHES_COPROPRIETES_DEMO.CV.statutGestion).toBe('En gestion')
    await repoMandats.update((await mandatDe('C2')).id, { statut: 'Archivé' })
    await recharger()
    await monter()
    const pastilleCarte = premierePastille(carte('Le Clos des Vignes'))
    expect(pastilleCarte).toContain('>Archivé<')
    const boite = await ouvrirFiche('Le Clos des Vignes')
    expect(premierePastille(boite)).toBe(pastilleCarte)
    expect(pastilles(boite)).not.toContain('En gestion')
  })

  it('chaque fiche reprend la pastille du statut de sa carte, même texte et même teinte', async () => {
    await repoMandats.update((await mandatDe('C2')).id, { statut: 'Archivé' })
    await recharger()
    await monter()
    for (const nom of NOMS) {
      const pastilleCarte = premierePastille(carte(nom))
      const boite = await ouvrirFiche(nom)
      expect(premierePastille(boite), nom).toBe(pastilleCarte)
      await fermerFiche(boite)
    }
  })

  it('le champ « Sorti » de la fiche n’est plus affiché ; il reste dans la base', async () => {
    // Résidence Le Méridien (C1) : mandat « En gestion » ; fiche écrite dans la base, champ à « Sorti » pour l'exemple.
    await repoCoproprietes.update('C1', { fiche: { ...FICHES_COPROPRIETES_DEMO.LM, statutGestion: 'Sorti' } })
    await recharger()
    await monter()
    const boite = await ouvrirFiche('Résidence Le Méridien')
    expect(pastilles(boite)[0]).toBe('En gestion')
    expect(within(boite).queryByText('Sorti')).toBeNull()
    const enregistree = (await ajDb.coproprietes.toArray()).find((c) => c.code === 'LM')
    expect(enregistree?.fiche?.statutGestion).toBe('Sorti')
  })
})
