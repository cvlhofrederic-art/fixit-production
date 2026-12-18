// tests/components/fenetres-annulation-suppression-textes.test.tsx
//
// Textes des deux fenêtres des listes Devis et Factures (société et artisan), en portugais et en français.
//  - Annulation d'un document émis (DocumentCancelModal) : message de succès accordé au document. « Orçamento » est
//    masculin (« anulado »), « fatura » féminin (« anulada ») ; jusqu'au 18/12/2026, le message disait « anulada »
//    pour les deux, et l'exemple de motif portugais contenait le mot français « avenant ».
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
import { toast } from 'sonner'

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DocumentCancelModal — annulation d\'un document émis', () => {
  it.each([
    ['pt', 'devis', 'orçamento DEV-2026-012 anulado', 'DEV-2026-012'],
    ['pt', 'facture', 'fatura FT-2026-043 anulada', 'FT-2026-043'],
    ['fr', 'devis', 'devis DEV-2026-012 annulé', 'DEV-2026-012'],
    ['fr', 'facture', 'facture FACT-2026-043 annulée', 'FACT-2026-043'],
  ] as const)('%s, %s : message de succès « %s »', async (l, docType, attendu, numero) => {
    langue.valeur = l
    render(<DocumentCancelModal open docType={docType} docNumber={numero} onCancelled={vi.fn()} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Erreur de client' } })
    fireEvent.click(screen.getByRole('button', { name: l === 'pt' ? 'Confirmar anulação' : 'Confirmer l\'annulation' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith(attendu)
  })

  it('pt : exemple de motif sans mot français', () => {
    langue.valeur = 'pt'
    render(<DocumentCancelModal open docType="devis" docNumber="DEV-2026-012" onCancelled={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ex: erro de cliente, anulação por aditamento...')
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
