// tests/components/fenetres-annulation-suppression-textes.test.tsx
//
// Textes des deux fenêtres des listes Devis et Factures (société et artisan), en portugais et en français.
//  - Annulation d'un document émis (DocumentCancelModal) : message de succès accordé au document. « Orçamento » est
//    masculin (« anulado »), « fatura » féminin (« anulada ») ; jusqu'au 18/12/2026, le message disait « anulada »
//    pour les deux, et l'exemple de motif portugais contenait le mot français « avenant ».
//  - Même fenêtre : les refus du serveur (document absent, déjà annulé, statut sans annulation, panne, limite de
//    débit) s'affichaient en anglais, sur /fr comme sur /pt. Ils sont traduits par leur code.
//  - Suppression d'un brouillon (ConfirmDraftDeleteDialog) : « esta fatura », « este orçamento », sans espace avant
//    le point d'interrogation en portugais ; la question disait « este fatura em rascunho ? » jusqu'au 18/12/2026.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const langue = vi.hoisted(() => ({ valeur: 'pt' as 'pt' | 'fr' }))

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: () => '' }),
  useLocale: () => langue.valeur,
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import DocumentCancelModal from '@/components/DocumentCancelModal'
import ConfirmDraftDeleteDialog from '@/components/ConfirmDraftDeleteDialog'
import { MESSAGES_REFUS_DOCUMENTS } from '@/lib/documents/messages-refus'
import { toast } from 'sonner'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Saisit un motif et confirme l'annulation. */
function soumettre(l: 'pt' | 'fr') {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Erreur de client' } })
  fireEvent.click(screen.getByRole('button', { name: l === 'pt' ? 'Confirmar anulação' : 'Confirmer l\'annulation' }))
}

describe('DocumentCancelModal — annulation d\'un document émis', () => {
  it.each([
    ['pt', 'devis', 'orçamento DEV-2026-012 anulado', 'DEV-2026-012'],
    ['pt', 'facture', 'fatura FT-2026-043 anulada', 'FT-2026-043'],
    ['fr', 'devis', 'devis DEV-2026-012 annulé', 'DEV-2026-012'],
    ['fr', 'facture', 'facture FACT-2026-043 annulée', 'FACT-2026-043'],
  ] as const)('%s, %s : message de succès « %s »', async (l, docType, attendu, numero) => {
    langue.valeur = l
    render(<DocumentCancelModal open docType={docType} docNumber={numero} onCancelled={vi.fn()} onClose={vi.fn()} />)
    soumettre(l)

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith(attendu)
  })

  it('pt : exemple de motif sans mot français', () => {
    langue.valeur = 'pt'
    render(<DocumentCancelModal open docType="devis" docNumber="DEV-2026-012" onCancelled={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ex: erro de cliente, anulação por aditamento...')
  })
})

describe('DocumentCancelModal — refus du serveur dans la langue de l\'écran', () => {
  it.each([
    ['pt', 404, 'document_non_enregistre'],
    ['fr', 404, 'document_non_enregistre'],
    ['pt', 409, 'document_deja_annule'],
    ['pt', 409, 'annulation_statut_refuse'],
    ['pt', 500, 'annulation_impossible'],
  ] as const)('%s, %i %s : refus traduit, rien n\'est marqué annulé', async (l, status, code) => {
    langue.valeur = l
    // Le serveur répond le code et le texte français (app/api/document-cancel/route.ts).
    fetchMock.mockResolvedValueOnce({ ok: false, status, json: async () => ({ error: MESSAGES_REFUS_DOCUMENTS[code].fr, code }) })
    const onCancelled = vi.fn()
    const onClose = vi.fn()
    render(<DocumentCancelModal open docType="facture" docNumber="FACT-2026-043" onCancelled={onCancelled} onClose={onClose} />)
    soumettre(l)

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS[code][l])
    expect(onCancelled).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each(['pt', 'fr'] as const)('%s, 429 sans code (limite de débit) : message traduit, et non l\'anglais du serveur', async (l) => {
    langue.valeur = l
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'Too many requests. Please wait before retrying.' }) })
    render(<DocumentCancelModal open docType="devis" docNumber="DEV-2026-012" onCancelled={vi.fn()} onClose={vi.fn()} />)
    soumettre(l)

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(toast.error).toHaveBeenCalledWith(MESSAGES_REFUS_DOCUMENTS.trop_de_requetes[l])
  })
})

describe('ConfirmDraftDeleteDialog — suppression d\'un brouillon', () => {
  it.each([
    ['pt', 'facture', 'Tem a certeza de que pretende eliminar esta fatura em rascunho?'],
    ['pt', 'devis', 'Tem a certeza de que pretende eliminar este orçamento em rascunho?'],
    ['fr', 'facture', 'Êtes-vous sûr de vouloir supprimer cette facture en brouillon ?'],
    ['fr', 'devis', 'Êtes-vous sûr de vouloir supprimer ce devis en brouillon ?'],
  ] as const)('%s, %s : « %s »', (l, docType, attendu) => {
    langue.valeur = l
    render(<ConfirmDraftDeleteDialog open docType={docType} label="BR-2026-001" onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText(attendu)).toBeInTheDocument()
  })
})
