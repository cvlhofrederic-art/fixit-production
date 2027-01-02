// Fatura certifiée ENREGISTRÉE, téléchargée depuis la liste : mêmes données d'InvoiceXpress, gabarit Vitfix de la
// société, totaux recalculés depuis le document (le PDF est refusé s'ils diffèrent de ceux d'InvoiceXpress).
import { describe, it, expect, vi } from 'vitest'
import QRCode from 'qrcode'

vi.mock('@/lib/supabase', () => {
  const chaine: Record<string, unknown> = {}
  chaine.select = () => chaine
  chaine.eq = () => chaine
  chaine.single = async () => ({ data: { paiement_modes: [], categories: null, type_activite: null, logo_url: null }, error: null })
  return { supabase: { from: () => chaine } }
})

import { produireFichierDocument, type SavedDevis } from '@/lib/pdf/download-saved-devis'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'

describe('document enregistré d’une fatura certifiée', () => {
  it('le PDF téléchargé porte l’ATCUD et la mention du programme certifié', async () => {
    // Ni police ni ressource : Helvetica, texte lisible dans le flux du PDF.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    const qrPng = await QRCode.toDataURL('A:999999990*B:123456789*H:ABCD1234-1', { width: 200, margin: 1 })
    const documento = {
      id: 'f1', docType: 'facture', docNumber: 'FT VF/1', docTitle: 'Limpeza de telhado', docDate: '2026-12-29',
      clientName: 'Cliente de Exemplo', clientType: 'particulier', clientSiret: '123456789', tvaEnabled: true,
      lines: [{ id: 1, description: 'Limpeza de telhado', qty: 100, unit: 'm2', priceHT: 12.5, tvaRate: 23, totalHT: 1250 }],
      invoicexpress: { id: 1, numero: 'FT VF/1', atcud: 'ABCD1234-1', hash4: 'J4ay', qrPng, total: 1537.5 },
    } as unknown as SavedDevis

    const { nom, octets } = await produireFichierDocument(documento, {
      locale: 'pt', t: (k: string) => k, artisan: { id: VITFIX_SOCIETE_PROFIL_ID, company_name: 'VITFIX CONSTRUÇÕES' }, useBtpDesign: true,
    })

    const bruto = Buffer.from(octets).toString('latin1')
    expect(nom).toBe('Fatura_FT_VF-1_Cliente_de_Exemplo.pdf')
    expect(bruto).toContain('ATCUD:ABCD1234-1')
    expect(bruto).toContain('J4ay-Processado por programa certificado n.')
    // NIF facultatif d'un particulier : imprimé dans le bloc client.
    expect(bruto).toMatch(/\(123\s?456\s?789\)/)
    // Gabarit Vitfix (« Página 1 de 1 »), pas le modèle par défaut (« Página 1/1 »).
    expect(bruto).toContain('gina 1 de 1')
  })
})
