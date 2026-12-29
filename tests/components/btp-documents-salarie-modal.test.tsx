// @vitest-environment jsdom
// tests/components/btp-documents-salarie-modal.test.tsx — fenêtre « Documents » d'un salarié, ouverte depuis Équipes
// (04/12/2026). Ce qui est promis : la confirmation de retrait se ferme par « Annuler » ou Échap sans fermer la
// fenêtre ; Échap ferme ensuite la fenêtre ; « Retirer » appelle la route puis enlève le document de la liste.
// Les appels réseau sont simulés (api-documents) : aucune donnée réelle.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'

const h = vi.hoisted(() => ({ retraits: [] as string[] }))

const PAIE: DocumentSalarieEcran = {
  id: 'doc-paie', membreId: 'fiche-1', categorie: 'fiche_paie', titre: 'Fiche de paie — novembre 2026',
  periode: '2026-11-01', nomFichier: 'paie.pdf', typeMime: 'application/pdf', taille: 2048,
  deposeParSalarie: false, consulteLe: null, creeLe: '2026-12-01T09:00:00Z',
}

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/components/dashboard/btp/espace-salarie/api-documents', () => ({
  listerDocuments: async () => ({ ok: true, disponible: true, documents: [PAIE] }),
  retirerDocument: async (id: string) => { h.retraits.push(id); return { ok: true } },
  deposerDocument: async () => ({ ok: false, code: 'serveur' }),
  telechargerDocument: async () => ({ ok: true }),
  ouvrirDocument: async () => ({ ok: true }),
  telechargerTout: async () => ({ ok: true, telecharges: 0, echecs: [] }),
  toutTelechargerDisponible: () => true,
}))

const { DocumentsSalarieModal } = await import('@/components/dashboard/btp/espace-salarie/DocumentsSalarieModal')

const MEMBRE = { id: 'fiche-1', prenom: 'João', nom: 'Silva', email: 'joao@exemple.test' }

async function ouvrir() {
  const onClose = vi.fn()
  render(<DocumentsSalarieModal membre={MEMBRE} isPt={false} onClose={onClose} />)
  await screen.findByText('Fiche de paie — novembre 2026')
  return onClose
}

const confirmation = () => screen.queryByRole('alertdialog')

afterEach(() => { cleanup(); h.retraits.length = 0 })

describe('DocumentsSalarieModal : confirmation de retrait', () => {
  it('Échap ferme d’abord la confirmation, puis la fenêtre', async () => {
    const onClose = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Fiche de paie — novembre 2026' }))
    expect(confirmation()).not.toBeNull()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(confirmation()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(h.retraits).toHaveLength(0)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('« Annuler » ferme la confirmation sans rien retirer', async () => {
    const onClose = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Fiche de paie — novembre 2026' }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(confirmation()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(h.retraits).toHaveLength(0)
  })

  it('« Retirer » appelle la route et enlève le document de la liste', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Fiche de paie — novembre 2026' }))
    const boite = confirmation()
    expect(boite).not.toBeNull()
    const bouton = [...(boite as HTMLElement).querySelectorAll('button')].find(b => b.textContent === 'Retirer')
    await act(async () => { fireEvent.click(bouton as HTMLButtonElement) })
    expect(h.retraits).toEqual(['doc-paie'])
    expect(confirmation()).toBeNull()
    expect(screen.queryByText('Fiche de paie — novembre 2026')).toBeNull()
  })
})
