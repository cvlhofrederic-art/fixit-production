// tests/components/use-document-cancel-softdelete.test.ts
//
// Suppression d'un brouillon : si le brouillon est aussi persisté en base
// (id UUID stable), on doit le SOFT-DELETE en DB (deleted_at), sinon il
// réapparaît au rechargement (fetchDocumentsFromSupabase filtre deleted_at IS
// NULL, sans filtre de statut). Incident DEV-2026-010 (brouillon en base,
// supprimé en local mais re-fetché). RLS owner_update autorise l'UPDATE.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const { from, update, updateEq } = vi.hoisted(() => {
  // Chaîne .update(...).eq(...).eq(...) : chaque filtre passe par updateEq ; la chaîne se résout sans erreur.
  type Chaine = { eq: (colonne: string, valeur: unknown) => Chaine; then: (suite: (r: { error: null }) => unknown) => Promise<unknown> }
  const updateEq = vi.fn((): Chaine => chaine)
  const chaine: Chaine = { eq: updateEq, then: (suite) => Promise.resolve({ error: null as null }).then(suite) }
  const update = vi.fn(() => chaine)
  const from = vi.fn(() => ({ update }))
  return { from, update, updateEq }
})
vi.mock('@/lib/supabase', () => ({ supabase: { from } }))

import { isDocDraftStatus, useDocumentCancel } from '@/components/dashboard/useDocumentCancel'

const STABLE_ID = '50e30094-3af7-442b-b2b0-4e8c8fc12b64'

beforeEach(() => {
  localStorage.clear()
  from.mockClear()
  update.mockClear()
  updateEq.mockClear()
})

describe('useDocumentCancel — option estBrouillon (18/12/2026)', () => {
  // DevisSection : un devis passé « envoyé » sans numéro définitif reste un brouillon (estDevisBrouillon).
  it('le document que l\'option reconnaît est supprimé comme un brouillon, sans fenêtre d\'annulation', () => {
    const setSavedDocuments = vi.fn()
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments,
      estBrouillon: d => d.status === 'envoye' && !d.docNumber,
    }))
    act(() => result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: '', status: 'envoye' }))

    expect(result.current.cancellingDoc).toBeNull()
    expect(setSavedDocuments).toHaveBeenCalledTimes(1)
    expect(updateEq).toHaveBeenCalledWith('id', STABLE_ID)
    // Seulement s'il est encore brouillon en base : un autre onglet a pu l'émettre depuis (relecture du 18/12/2026).
    expect(updateEq).toHaveBeenCalledWith('status', 'draft')
  })

  it('sans l\'option : un devis « envoyé » reste un document émis (fenêtre d\'annulation)', () => {
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments: vi.fn(),
    }))
    act(() => result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: 'DEV-2026-010', status: 'envoye' }))

    expect(result.current.cancellingDoc).toMatchObject({ docNumber: 'DEV-2026-010' })
    expect(from).not.toHaveBeenCalled()
  })
})

describe('useDocumentCancel — soft-delete DB des brouillons persistés', () => {
  it('brouillon DEVIS avec id stable → UPDATE deleted_at sur table devis', () => {
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments: vi.fn(),
    }))
    result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: 'DEV-2026-010', status: 'brouillon' })

    expect(from).toHaveBeenCalledWith('devis')
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ deleted_at: expect.any(String) }))
    expect(updateEq).toHaveBeenCalledWith('id', STABLE_ID)
    // Seulement s'il est encore brouillon en base : un autre onglet a pu l'émettre depuis (relecture du 18/12/2026).
    expect(updateEq).toHaveBeenCalledWith('status', 'draft')
  })

  it('brouillon FACTURE avec id stable → table factures', () => {
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'facture', confirmDraftDelete: () => true, setSavedDocuments: vi.fn(),
    }))
    result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: 'BR-2026-001', status: 'brouillon' })
    expect(from).toHaveBeenCalledWith('factures')
  })

  it('brouillon SANS id stable (localStorage pur) → aucun appel DB', () => {
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments: vi.fn(),
    }))
    result.current.handleRemoveDoc({ docNumber: 'BR-2026-002', status: 'brouillon' })
    expect(from).not.toHaveBeenCalled()
  })

  it('document ÉMIS (non brouillon) → pas de soft-delete ici (passe par la modale d\'annulation)', () => {
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments: vi.fn(),
    }))
    result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: 'DEV-2026-011', status: 'envoye' })
    expect(from).not.toHaveBeenCalled()
  })

  // Devis marqué « ✓ Accepté » depuis la liste (accepte) ou lu en base (accepted) : il était pris pour un brouillon,
  // la liste lui proposait la corbeille et la suppression posait deleted_at en base.
  it.each(['accepte', 'accepted'])('devis ACCEPTÉ (%s) → ni suppression ni soft-delete : modale d\'annulation, comme un devis signé', (status) => {
    const setSavedDocuments = vi.fn()
    const { result } = renderHook(() => useDocumentCancel<{ id?: string; docNumber?: string; status?: string }>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments,
    }))
    act(() => result.current.handleRemoveDoc({ id: STABLE_ID, docNumber: 'DEV-2026-012', status }))
    expect(isDocDraftStatus(status, 'devis')).toBe(false)
    expect(from).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(result.current.cancellingDoc).toEqual(expect.objectContaining({ docNumber: 'DEV-2026-012', status }))
  })
})
