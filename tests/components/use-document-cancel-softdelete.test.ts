// tests/components/use-document-cancel-softdelete.test.ts
//
// Suppression d'un brouillon : si le brouillon est aussi persisté en base
// (id UUID stable), on doit le SOFT-DELETE en DB (deleted_at), sinon il
// réapparaît au rechargement (fetchDocumentsFromSupabase filtre deleted_at IS
// NULL, sans filtre de statut). Incident DEV-2026-010 (brouillon en base,
// supprimé en local mais re-fetché). RLS owner_update autorise l'UPDATE.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const { from, update, updateEq, select, maybeSingle, base, langue } = vi.hoisted(() => {
  // Réponses de la base : lignes touchées par l'UPDATE (count), puis la ligne ÉMISE relue quand rien n'a été touché
  // (null : rien d'émis en base sous cet identifiant). Les filtres de la relecture sont notés dans base.filtresRelus.
  const base = { touchees: 1 as number | null, emise: null as { id: string } | null, filtresRelus: [] as unknown[][] }
  const langue = { valeur: 'fr' }
  // Chaîne .update(...).eq(...).eq(...) : chaque filtre passe par updateEq ; la chaîne se résout sans erreur.
  type Chaine = {
    eq: (colonne: string, valeur: unknown) => Chaine
    then: (suite: (r: { error: null; count: number | null }) => unknown) => Promise<unknown>
  }
  const updateEq = vi.fn((): Chaine => chaine)
  const chaine: Chaine = { eq: updateEq, then: (suite) => Promise.resolve({ error: null as null, count: base.touchees }).then(suite) }
  const update = vi.fn(() => chaine)
  type Lecture = { [nom in 'eq' | 'neq' | 'is']: (colonne: string, valeur: unknown) => Lecture } & { maybeSingle: () => Promise<unknown> }
  const filtre = (nom: string) => (colonne: string, valeur: unknown): Lecture => {
    base.filtresRelus.push([nom, colonne, valeur])
    return lecture
  }
  const maybeSingle = vi.fn(() => Promise.resolve({ data: base.emise, error: null }))
  const lecture: Lecture = { eq: filtre('eq'), neq: filtre('neq'), is: filtre('is'), maybeSingle }
  const select = vi.fn(() => lecture)
  const from = vi.fn(() => ({ update, select }))
  return { from, update, updateEq, select, maybeSingle, base, langue }
})
vi.mock('@/lib/supabase', () => ({ supabase: { from } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.valeur }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/lib/documents/societe-client', () => ({ changerEtatDocumentSociete: vi.fn() }))

import { isDocDraftStatus, useDocumentCancel } from '@/components/dashboard/useDocumentCancel'
import { changerEtatDocumentSociete } from '@/lib/documents/societe-client'
import { MESSAGES_REFUS_DOCUMENTS } from '@/lib/documents/messages-refus'
import { toast } from 'sonner'

const STABLE_ID = '50e30094-3af7-442b-b2b0-4e8c8fc12b64'

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  base.touchees = 1
  base.emise = null
  base.filtresRelus = []
  langue.valeur = 'fr'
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
    // Le nombre de lignes touchées est demandé : 0 alors que la base garde le document émis se dit (bloc suivant).
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ deleted_at: expect.any(String) }), { count: 'exact' })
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

// Corbeille d'un brouillon de la liste que la base garde émis (relecture du 18/12/2026) : devis « envoyé » sans numéro
// écrit « sent » par « Enregistrer brouillon », ou document émis depuis dans un autre onglet. La suppression, bornée aux
// brouillons, ne touchait aucune ligne : le document quittait la liste et le navigateur sans un mot, puis revenait au
// rechargement.
describe('useDocumentCancel — corbeille d\'un document que la base garde émis', () => {
  type Doc = { id?: string; docNumber?: string; status?: string }
  const ENVOYE: Doc = { id: STABLE_ID, docNumber: '', status: 'envoye' }
  const AUTRE: Doc = { id: '50e30094-3af7-442b-b2b0-4e8c8fc12b65', docNumber: 'DEV-2026-001', status: 'envoye' }
  const CLE_DOCS = 'fixit_documents_art-1'

  /** Liste de l'écran, tenue à jour par les mises à jour fonctionnelles du module. */
  function liste(initiale: Doc[]) {
    const suivi = { etat: initiale }
    const setSavedDocuments = vi.fn((maj: Doc[] | ((prev: Doc[]) => Doc[])) => {
      suivi.etat = typeof maj === 'function' ? maj(suivi.etat) : maj
    })
    return { suivi, setSavedDocuments }
  }
  const supprimer = (setSavedDocuments: (maj: Doc[] | ((prev: Doc[]) => Doc[])) => void, sousCompte = false) => {
    localStorage.setItem(CLE_DOCS, JSON.stringify([ENVOYE, AUTRE]))
    const { result } = renderHook(() => useDocumentCancel<Doc>({
      artisanId: 'art-1', docType: 'devis', confirmDraftDelete: () => true, setSavedDocuments, sousCompte,
      estBrouillon: d => d.status === 'envoye' && !d.docNumber,
    }))
    act(() => result.current.handleRemoveDoc(ENVOYE))
  }
  /** Fin des promesses en cours (écriture, relecture). */
  const finDesEchanges = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })

  it.each(['fr', 'pt'] as const)('titulaire, écran %s : aucune ligne touchée, document émis en base → il revient (liste, navigateur), et le refus se dit', async (l) => {
    langue.valeur = l
    base.touchees = 0
    base.emise = { id: STABLE_ID }
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS.brouillon_deja_emis[l]))
    expect(suivi.etat).toHaveLength(2)
    expect(suivi.etat).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    // Relu par son identifiant : seulement une ligne émise, et pas déjà supprimée.
    expect(base.filtresRelus).toEqual([['eq', 'id', STABLE_ID], ['neq', 'status', 'draft'], ['is', 'deleted_at', null]])
  })

  it('titulaire : aucune ligne touchée, rien d\'émis en base (brouillon resté dans le navigateur) → supprimé, sans message', async () => {
    base.touchees = 0
    base.emise = null
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments)

    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(1))
    await finDesEchanges()
    expect(toast.error).not.toHaveBeenCalled()
    expect(suivi.etat).toEqual([AUTRE])
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual([AUTRE])
  })

  it('titulaire : le brouillon supprimé en base (une ligne touchée) → aucune relecture, aucun message', async () => {
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments)

    await finDesEchanges()
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ deleted_at: expect.any(String) }), { count: 'exact' })
    expect(select).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(suivi.etat).toEqual([AUTRE])
  })

  it('salarié invité : refus « déjà émis » du serveur → le document revient, refus dit dans la langue de l\'écran', async () => {
    langue.valeur = 'pt'
    vi.mocked(changerEtatDocumentSociete).mockResolvedValue({ ok: false, message: 'texte français du serveur', code: 'brouillon_deja_emis' })
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments, true)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS.brouillon_deja_emis.pt))
    expect(changerEtatDocumentSociete).toHaveBeenCalledWith('supprimer_brouillon', 'devis', STABLE_ID)
    expect(suivi.etat).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    expect(from).not.toHaveBeenCalled()
  })

  it("salarié invité : un autre refus (droits) → le document revient, et le refus se dit dans la langue de l'écran (il partait en français sur /pt)", async () => {
    langue.valeur = 'pt'
    vi.mocked(changerEtatDocumentSociete).mockResolvedValue({
      ok: false, message: MESSAGES_REFUS_DOCUMENTS.aucun_droit_modification.fr, code: 'aucun_droit_modification',
    })
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments, true)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS.aucun_droit_modification.pt))
    // Rien n'a été supprimé en base : il quittait l'écran, puis revenait au rechargement (relecture du 19/12/2026).
    expect(suivi.etat).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
  })

  // Le serveur n'a rien écrit : session expirée (aucun appel), écriture refusée par la base, réponse sans code.
  it.each([
    ['session expirée', { ok: false as const, message: MESSAGES_REFUS_DOCUMENTS.session_expiree.fr, code: 'session_expiree' as const }],
    ["échec de l'écriture", { ok: false as const, message: 'La suppression a échoué. Réessayez.', code: 'suppression_impossible' as const }],
    ['réponse sans code', { ok: false as const, message: 'Document illisible. Réessayez dans un instant.' }],
  ])('salarié invité : %s → le document revient, et l\'échec se dit', async (_cas, resultat) => {
    vi.mocked(changerEtatDocumentSociete).mockResolvedValue(resultat)
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments, true)

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(suivi.etat).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
  })

  // Rien à remettre : pas en base (la suppression locale suffit), ou issue inconnue (réseau coupé après l'écriture ?).
  it.each([
    ['document_introuvable', MESSAGES_REFUS_DOCUMENTS.document_introuvable],
    ['reseau_indisponible', MESSAGES_REFUS_DOCUMENTS.reseau_indisponible],
  ] as const)("salarié invité : %s → le document reste supprimé à l'écran, et le refus se dit", async (code, textes) => {
    langue.valeur = 'pt'
    vi.mocked(changerEtatDocumentSociete).mockResolvedValue({ ok: false, message: textes.fr, code })
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments, true)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(textes.pt))
    expect(suivi.etat).toEqual([AUTRE])
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual([AUTRE])
  })

  // Nombre de lignes non rendu (en-tête Content-Range absent) : la relecture décide seule (relecture du 19/12/2026).
  it('titulaire : nombre de lignes non rendu, document émis en base → il revient, et le refus se dit', async () => {
    base.touchees = null
    base.emise = { id: STABLE_ID }
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS.brouillon_deja_emis.fr))
    expect(suivi.etat).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual(expect.arrayContaining([ENVOYE, AUTRE]))
  })

  it("titulaire : nombre de lignes non rendu, rien d'émis en base → supprimé, sans message", async () => {
    base.touchees = null
    base.emise = null
    const { suivi, setSavedDocuments } = liste([ENVOYE, AUTRE])
    supprimer(setSavedDocuments)

    await waitFor(() => expect(maybeSingle).toHaveBeenCalledTimes(1))
    await finDesEchanges()
    expect(toast.error).not.toHaveBeenCalled()
    expect(suivi.etat).toEqual([AUTRE])
    expect(JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')).toEqual([AUTRE])
  })
})
