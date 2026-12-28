/** Factures et devis émis d'une société BTP, pour les essais du design final : au montant voulu, hors taxes. */
import type { FacturePainel } from '@/lib/btp/painel'

type Champs = Record<string, unknown>

const document = (docType: string, docNumber: string, montant: number, plus: Champs): FacturePainel => ({
  docNumber, docType, status: 'envoye', docDate: '2026-12-01', clientName: 'Cliente A',
  lines: [{ description: 'Trabalhos', qty: 1, priceHT: montant, totalHT: montant }], ...plus,
} as FacturePainel)

export const facture = (docNumber: string, montant: number, plus: Champs = {}): FacturePainel => document('facture', docNumber, montant, plus)
export const devis = (docNumber: string, montant: number, plus: Champs = {}): FacturePainel => document('devis', docNumber, montant, plus)
export const acompte = (docNumber: string, montant: number, parent: string, plus: Champs = {}): FacturePainel =>
  facture(docNumber, montant, { factureSubType: 'acompte', parentInvoiceNumber: parent, ...plus })
export const avoir = (docNumber: string, montant: number, parent: string, plus: Champs = {}): FacturePainel =>
  facture(docNumber, -montant, { factureSubType: 'avoir', parentInvoiceNumber: parent, ...plus })
