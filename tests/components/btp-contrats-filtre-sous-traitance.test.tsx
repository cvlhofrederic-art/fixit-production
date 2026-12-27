// tests/components/btp-contrats-filtre-sous-traitance.test.tsx
//
// Écran « Contratos » du tableau de bord BTP pro (ContratsSection, components/dashboard/GestionnaireSections.tsx) :
// le filtre « Sous-traitance » / « Subempreitada » changeait de couleur mais ne filtrait rien (défaut constaté le
// 06/12/2026 sur origin/main). Il ne garde plus que les contrats de ce type. Un contrat garde le libellé de la langue où
// il a été créé : le libellé français et le libellé portugais comptent tous deux. Le type se choisit aussi à la
// création d'un contrat (choix du 06/12/2026, délégué par Frédéric), sans quoi le filtre resterait toujours vide.
// Puis, défauts relevés le 18/12/2026 : statut affiché dans la langue de création (pastille orange pour un contrat actif
// créé dans l'autre langue), référence différente dans le tableau et sur le PDF, fenêtre de création sans rôle de
// dialogue ni fermeture à Échap.
// Montage avec le vrai LanguageProvider (donc les vrais locales/fr.json et locales/pt.json).

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/pdf/contrat-generator', () => ({ generateContratPdf: vi.fn(async () => ({ save: vi.fn() })) }))

import { LanguageProvider } from '@/lib/i18n/context'
import { generateContratPdf } from '@/lib/pdf/contrat-generator'
import { ContratsSection } from '@/components/dashboard/GestionnaireSections'

const FICHE = { id: 'fiche-essai' }
const contrat = (id: string, type: string, titre: string) => ({
  id, titre, client: '', type, dateDebut: '2026-11-01', dateFin: '', montant: '', periodicite: 'Annuel', statut: 'Actif',
  description: '', createdAt: '2026-11-01T00:00:00Z',
})

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(`fixit_contrats_${FICHE.id}`, JSON.stringify([
    contrat('c-000001', 'Maintenance', 'Entretien chaudière'),
    contrat('c-000002', 'Sous-traitance', 'Lot plomberie Gaia'),
    contrat('c-000003', 'Subempreitada', 'Lote eletricidade Braga'),
  ]))
})
afterEach(() => cleanup())

const monter = (langue: 'fr' | 'pt') =>
  render(<LanguageProvider initialLocale={langue}><ContratsSection artisan={FICHE as never} /></LanguageProvider>).container

/** Colonne « Parties » de chaque ligne du tableau (titre du contrat). */
const contratsAffiches = (c: HTMLElement) => [...c.querySelectorAll('tbody tr')].map(tr => tr.querySelectorAll('td')[2]?.textContent ?? '')

describe('Contratos — filtre « Sous-traitance »', () => {
  it('français : le filtre ne garde que les contrats de sous-traitance, « Tous » les rend tous', () => {
    const c = monter('fr')
    expect(contratsAffiches(c)).toEqual(['Entretien chaudière', 'Lot plomberie Gaia', 'Lote eletricidade Braga'])
    fireEvent.click(screen.getByRole('button', { name: 'Sous-traitance' }))
    expect(contratsAffiches(c)).toEqual(['Lot plomberie Gaia', 'Lote eletricidade Braga'])
    fireEvent.click(screen.getByRole('button', { name: 'Tous' }))
    expect(contratsAffiches(c)).toHaveLength(3)
  })

  it('portugais : « Subempreitada » filtre de même', () => {
    const c = monter('pt')
    fireEvent.click(screen.getByRole('button', { name: 'Subempreitada' }))
    expect(contratsAffiches(c)).toEqual(['Lot plomberie Gaia', 'Lote eletricidade Braga'])
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
    expect(contratsAffiches(c)).toHaveLength(3)
  })

  it('aucun contrat de sous-traitance : la liste filtrée est vide', () => {
    localStorage.setItem(`fixit_contrats_${FICHE.id}`, JSON.stringify([contrat('c-000001', 'Maintenance', 'Entretien chaudière')]))
    const c = monter('fr')
    fireEvent.click(screen.getByRole('button', { name: 'Sous-traitance' }))
    expect(contratsAffiches(c)).toEqual([''])
    expect(c.textContent).toContain('Aucun contrat')
  })

  for (const langue of ['fr', 'pt'] as const) {
    it(`${langue} : le type « Sous-traitance » se choisit à la création, et le contrat créé passe le filtre`, () => {
      const pt = langue === 'pt'
      localStorage.clear()
      const c = monter(langue)
      fireEvent.click(screen.getByRole('button', { name: pt ? '+ Novo contrato' : '+ Nouveau contrat' }))
      const type = [...c.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === (pt ? 'Manutenção' : 'Maintenance')))
      if (!type) throw new Error('liste des types absente')
      const libelle = pt ? 'Subempreitada' : 'Sous-traitance'
      expect([...type.options].map(o => o.value)).toContain(libelle)
      fireEvent.change(type, { target: { value: libelle } })
      fireEvent.change(c.querySelector('input:not([type])') as HTMLInputElement, { target: { value: 'Lot carrelage' } })
      fireEvent.click(screen.getByRole('button', { name: pt ? 'Criar o contrato' : 'Créer le contrat' }))
      fireEvent.click(screen.getByRole('button', { name: libelle }))
      expect(contratsAffiches(c)).toEqual(['Lot carrelage'])
    })
  }
})

describe('Contratos — statut, référence, fenêtre de création', () => {
  /** Pastille de statut de chaque ligne : libellé et couleur. */
  const statuts = (c: HTMLElement) => [...c.querySelectorAll('tbody tr')].map(tr => {
    const pastille = tr.querySelectorAll('td')[5]?.querySelector('span')
    return { libelle: pastille?.textContent, couleur: pastille?.style.color }
  })

  it.each([
    ['fr', ['Actif', 'Actif', 'Expiré', 'Expiré', 'Suspendu']],
    ['pt', ['Ativo', 'Ativo', 'Expirado', 'Expirado', 'Suspenso']],
  ] as const)('%s : statut dans la langue de l’écran, à la couleur de son statut quelle que soit la langue de création', (langue, libelles) => {
    // Actif et expiré enregistrés en français puis en portugais ; « Suspendu » a la couleur des autres statuts (orange).
    const enregistres = ['Actif', 'Ativo', 'Expiré', 'Expirado', 'Suspendu']
      .map((statut, i) => ({ ...contrat(`c-00000${i + 1}`, 'Maintenance', 'Entretien chaudière'), statut }))
    localStorage.setItem(`fixit_contrats_${FICHE.id}`, JSON.stringify(enregistres))
    const lignes = statuts(monter(langue))
    expect(lignes.map(l => l.libelle)).toEqual(libelles)
    // Couleurs comparées entre elles, pas à une valeur : le nouveau design les écrit en variables (var(--tv-green, …)).
    const [actif, actifAutreLangue, expire, expireAutreLangue, autre] = lignes.map(l => l.couleur)
    expect([actifAutreLangue, expireAutreLangue]).toEqual([actif, expire])
    expect(new Set([actif, expire, autre]).size).toBe(3)
    // Rien n'est réécrit : chaque contrat garde le libellé enregistré.
    expect(localStorage.getItem(`fixit_contrats_${FICHE.id}`)).toBe(JSON.stringify(enregistres))
  })

  it('la référence du tableau est celle du PDF', async () => {
    const c = monter('fr')
    expect([...c.querySelectorAll('tbody tr')].map(tr => tr.querySelector('td')?.textContent)).toEqual(['CTR-000001', 'CTR-000002', 'CTR-000003'])
    fireEvent.click(c.querySelectorAll('tbody button')[1])
    await waitFor(() => expect(generateContratPdf).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateContratPdf).mock.calls[0][0].contrat.numero).toBe('CTR-000002')
  })

  it.each([['pt', 'Actif'], ['fr', 'Ativo']] as const)('écran %s, contrat enregistré « %s » : le PDF, en français seulement, reçoit le statut enregistré', async (langue, enregistre) => {
    localStorage.setItem(`fixit_contrats_${FICHE.id}`, JSON.stringify([{ ...contrat('c-000001', 'Maintenance', 'Entretien chaudière'), statut: enregistre }]))
    vi.mocked(generateContratPdf).mockClear()
    fireEvent.click(monter(langue).querySelector('tbody button') as HTMLButtonElement)
    await waitFor(() => expect(generateContratPdf).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateContratPdf).mock.calls[0][0].contrat.statut).toBe(enregistre)
  })

  it.each(['fr', 'pt'] as const)('%s : la fenêtre de création est un dialogue nommé, que Échap ferme', (langue) => {
    monter(langue)
    fireEvent.click(screen.getByRole('button', { name: langue === 'pt' ? '+ Novo contrato' : '+ Nouveau contrat' }))
    const fenetre = screen.getByRole('dialog', { name: langue === 'pt' ? 'Novo contrato' : 'Nouveau contrat' })
    expect(fenetre).toHaveAttribute('aria-modal', 'true')
    fireEvent.keyDown(fenetre, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
