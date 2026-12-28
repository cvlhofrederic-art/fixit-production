// Liste des factures partagée par l'artisan et la société BTP (components/dashboard/FacturesSection.tsx) : ce que chaque
// action envoie et change, relevé avant de sortir sa logique dans hooks/dashboard/useFactures.ts (26/12/2026).
// Un bouton mal rebranché créerait une vraie facture, avec un vrai numéro : les corps envoyés sont comparés en entier.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const role = vi.hoisted(() => ({ valeur: 'pro_societe' as 'pro_societe' | 'artisan' }))
const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))

vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/factures-envois')).supabaseReleve())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/pdf/telechargement-groupe', async () => (await import('../helpers/factures-envois')).archiveRelevee())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
vi.mock('@/lib/hooks/useOrgRoleContext', async () => (await import('../helpers/simulations-listes-documents')).contexteRole(role))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import FacturesSection from '@/components/dashboard/FacturesSection'
import {
  ACOMPTE, ANCIENNE, AUJOURDHUI, BROUILLON, DOCUMENTS, EMISE, envois, languesDeSynchro, NUMEROTEE, NUMERO_TIRE, pageFactice, PAYEE, preparerLeReleve, reponses, SOCIETE, type Doc,
} from '../helpers/factures-envois'

type Props = Parameters<typeof FacturesSection>[0]

function ouvrir(quel: typeof role.valeur, documents: Doc[] = DOCUMENTS, fiche: Doc = SOCIETE) {
  role.valeur = quel
  const page = pageFactice(quel, documents)
  render(<FacturesSection {...({
    artisan: fiche, services: [], bookings: [], savedDocuments: documents, setSavedDocuments: page.setSavedDocuments,
    showFactureForm: false, setShowFactureForm: vi.fn(), convertingDevis: null, setConvertingDevis: vi.fn(), openFactureForm: page.openFactureForm,
  } as unknown as Props)} />)
  return page
}
const ligneDe = (texte: string) => within(screen.getByText(texte).closest('tr') as HTMLElement)
const cliquer = (ligne: string, bouton: string) => fireEvent.click(ligneDe(ligne).getByText(bouton))
const parDocument = (docs: Doc[], doc: Doc) => docs.find(({ id }) => id === doc.id)
const jeton = { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' }

beforeEach(() => { preparerLeReleve(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const LES_DEUX = ['pro_societe', 'artisan'] as const

describe('payer et dater', () => {
  it.each(LES_DEUX)('%s : jour du paiement envoyé avec l’identifiant de la facture ; liste et navigateur à jour', async (quel) => {
    const page = ouvrir(quel)
    cliquer('AC-2026-001', 'Marquer payée')
    fireEvent.click(screen.getByText('Enregistrer le paiement'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['requête', 'POST', '/api/pro/documents/etat', { action: 'marquer_payee', docType: 'facture', id: ACOMPTE.id, datePaiement: AUJOURDHUI }, jeton]])
    const payee = { ...ACOMPTE, status: 'paid', paidAt: AUJOURDHUI }
    expect(page.liste).toEqual(DOCUMENTS.map((doc) => (doc === ACOMPTE ? payee : doc)))
    expect(parDocument(page.stockage().documents, ACOMPTE)).toEqual(payee)
  })

  it.each(LES_DEUX)('%s : date d’une facture payée corrigée par le même envoi', async (quel) => {
    ouvrir(quel)
    cliquer('FACT-2026-002', 'Date du paiement')
    fireEvent.change(screen.getByLabelText('Date du paiement FACT-2026-002'), { target: { value: '2026-06-04' } })
    fireEvent.click(screen.getByText('Enregistrer le paiement'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['requête', 'POST', '/api/pro/documents/etat', { action: 'marquer_payee', docType: 'facture', id: PAYEE.id, datePaiement: '2026-06-04' }, jeton]])
  })

  it.each(LES_DEUX)('%s : facture sans identifiant de base payée par son numéro', async (quel) => {
    ouvrir(quel)
    cliquer('FACT-2025-009', 'Marquer payée')
    fireEvent.click(screen.getByLabelText('Facture finale'))
    fireEvent.click(screen.getByText('Enregistrer le paiement'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['base', 'factures', { status: 'paid' }, ['eq', 'numero', ANCIENNE.docNumber]]])
  })
})

describe('émettre un acompte', () => {
  const emettre = async (quel: typeof role.valeur, fiche: Doc = SOCIETE) => {
    const page = ouvrir(quel, DOCUMENTS, fiche)
    cliquer('FACT-2026-001', ecran.locale === 'pt' ? '→ Adiantamento' : '→ Acompte')
    fireEvent.click(screen.getByRole('button', { name: '50 %' }))
    fireEvent.click(screen.getByText(ecran.locale === 'pt' ? 'Emitir o adiantamento' : "Émettre l'acompte"))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    const emis = page.liste[page.liste.length - 1]
    // Le même document part en base, entre dans la liste et reste dans le navigateur.
    expect(envois[envois.length - 1]).toEqual(['synchro', SOCIETE.id, emis])
    expect(languesDeSynchro).toEqual([quel === 'pro_societe' ? ecran.locale : undefined])
    expect(JSON.parse(JSON.stringify(emis))).toEqual(page.stockage().documents.slice(-1)[0])
    return { page, emis }
  }

  it('société : RIB, forme et siège du jour, une ligne par taux, un seul numéro d’acompte tiré', async () => {
    const { emis, page } = await emettre('pro_societe')
    expect(envois.map(([quoi, , adresse, corps]) => [quoi, adresse, quoi === 'requête' && corps])).toEqual([
      ['requête', '/api/artisan-payment-info', null],
      ['requête', '/api/doc-number', { docType: 'acompte', year: 2026 }],
      ['synchro', emis, false],
    ])
    expect(page.liste).toHaveLength(DOCUMENTS.length + 1)
    expect(emis).toEqual({
      ...EMISE, id: expect.stringMatching(/^[0-9a-f-]{36}$/), docNumber: NUMERO_TIRE, status: 'envoye',
      savedAt: expect.any(String), sentAt: expect.any(String), docDate: AUJOURDHUI,
      docTitle: 'Acompte n° 2 sur 3 (50 %) — Réfection du hall', factureSubType: 'acompte', escompteSurPdf: false,
      acomptesEnabled: false, acomptes: [], acompteOrdre: 2, acompteTotal: 3, acomptePourcentage: 50,
      acompteDeFactureId: EMISE.id, parentInvoiceNumber: 'FACT-2026-001',
      companyAddress: '2 avenue Nouvelle', companyStatus: 'SARL', iban: 'IBAN-DU-JOUR', bic: 'BIC-DU-JOUR',
      lines: [
        { id: 1, description: 'Acompte de 50 % sur travaux soumis à la TVA au taux de 20 %', lineDetail: 'Facture n° FACT-2026-001 du 01/06/2026\nBase HT à ce taux : 1 200,00 €', qty: 1, unit: 'f', priceHT: 600, tvaRate: 20, totalHT: 600, source: 'manual' },
        { id: 2, description: 'Acompte de 50 % sur travaux soumis à la TVA au taux de 10 %', lineDetail: 'Facture n° FACT-2026-001 du 01/06/2026\nBase HT à ce taux : 300,00 €', qty: 1, unit: 'f', priceHT: 150, tvaRate: 10, totalHT: 150, source: 'manual' },
      ],
      laborLines: undefined, materialLines: [], fraisLines: [], fraisAnnexes: [], customTables: [], materialLinesEnabled: false, fraisLinesEnabled: false,
      linesName: 'Acompte', discount: '', remiseGlobale: undefined,
      notes: 'Acompte de 50 % (n° 2 sur 3) sur la facture n° FACT-2026-001 du 01/06/2026. Échéance : À la signature.',
    })
  })

  it('artisan : les lignes de sa facture au pourcentage, sans relire son RIB', async () => {
    const { emis } = await emettre('artisan')
    expect(envois.map(([quoi, , adresse]) => [quoi, adresse])).toEqual([['requête', '/api/doc-number'], ['synchro', emis]])
    expect(emis).toMatchObject({
      docNumber: NUMERO_TIRE, status: 'envoye', docTitle: 'Acompte N°2 sur 3 (50%) — Réfection du hall', factureSubType: 'acompte',
      companyAddress: '1 rue Ancienne', iban: 'IBAN-ANCIEN', acompteOrdre: 2, acompteTotal: 3, acomptePourcentage: 50, parentInvoiceNumber: 'FACT-2026-001',
      lines: [{ description: 'Travaux', priceHT: 500, totalHT: 500, tvaRate: 20 }], materialLines: [{ priceHT: 15, totalHT: 150, tvaRate: 10 }],
      customTables: [{ id: 't1', lines: [{ priceHT: 50, totalHT: 100 }] }],
      notes: "Acompte 50% (N°2 sur 3) sur facture FACT-2026-001. Déclencheur : À la signature. TVA exigible à l'encaissement (art. 289 CGI + BOFIP-TVA-DECLA-30-10-20).",
    })
  })

  // La langue donnée à la synchronisation est vérifiée dans emettre().
  it.each(LES_DEUX)('%s, écran portugais : un échec d’enregistrement s’annonce en portugais pour une société seulement', async (quel) => {
    ecran.locale = 'pt'
    await emettre(quel)
  })

  it('société portugaise : document et échéance en portugais, quel que soit l’écran', async () => {
    const { emis } = await emettre('pro_societe', { ...SOCIETE, language: 'pt' })
    expect(emis).toMatchObject({ docTitle: 'Adiantamento n.º 2 de 3 (50 %) — Réfection du hall', linesName: 'Adiantamento' })
    expect(emis.notes).toBe('Adiantamento de 50 % (n.º 2 de 3) por conta da fatura n.º FACT-2026-001 de 01/06/2026. Vencimento: Na adjudicação.')
  })

  it.each(LES_DEUX)('%s : échéance du devis émise d’un clic, avec son pourcentage et son rang', async (quel) => {
    const page = ouvrir(quel)
    cliquer('FACT-2026-001', '→ Acompte')
    fireEvent.click(screen.getByText(/Acompte 2 — 60 %/))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(page.liste.slice(-1)[0]).toMatchObject({ acompteOrdre: 2, acompteTotal: 2, acomptePourcentage: 60, notes: expect.stringContaining('À la livraison') })
  })

  it('société : numéro refusé par le serveur, rien n’est émis et la raison est dite', async () => {
    reponses['/api/doc-number'] = { statut: 409, corps: { error: 'refus' } }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const page = ouvrir('pro_societe')
    cliquer('FACT-2026-001', '→ Acompte')
    fireEvent.click(screen.getByText("Émettre l'acompte"))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(envois.map(([quoi, , adresse]) => [quoi, adresse])).toEqual([['requête', '/api/artisan-payment-info'], ['requête', '/api/doc-number']])
    expect(toast.error).toHaveBeenCalledWith("Aucun numéro n'a pu être obtenu du serveur (connexion ou serveur indisponible) : l'acompte n'est pas émis. Réessayez quand la connexion sera rétablie.", { id: 'tid' })
  })
})

describe('préparer un avoir (société seule)', () => {
  const preparer = (type: 'totale' | 'partielle', fiche: Doc = SOCIETE) => {
    ouvrir('pro_societe', DOCUMENTS, fiche)
    cliquer('FACT-2026-001', '→ Avoir')
    if (type === 'partielle') fireEvent.click(screen.getByLabelText(/Annulation partielle/))
    fireEvent.change(screen.getByPlaceholderText(/erreur de facturation client/), { target: { value: '  Erreur de client  ' } })
    fireEvent.click(screen.getByText("Préparer l'avoir"))
  }

  it('annulation totale : brouillon négatif remis à l’éditeur, rien d’envoyé', () => {
    preparer('totale')
    expect(envois).toEqual([['éditeur', {
      ...EMISE, id: undefined, docNumber: '', status: 'brouillon', savedAt: undefined, sentAt: undefined, docDate: AUJOURDHUI,
      docTitle: 'AVOIR sur facture FACT-2026-001', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001', avoirDeFactureId: EMISE.id,
      avoirMotif: 'Erreur de client', escompteSurPdf: false, acomptesEnabled: false, acomptes: [], companyAddress: '2 avenue Nouvelle',
      notes: "Avoir (note de crédit) émis en annulation totale de la facture FACT-2026-001. Motif : Erreur de client. Conformément à l'art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l'émetteur / déductible par le preneur).",
      lines: [{ ...(EMISE.lines as Doc[])[0], priceHT: -1000, totalHT: -1000 }],
      materialLines: [{ ...(EMISE.materialLines as Doc[])[0], priceHT: -30, totalHT: -300 }],
      customTables: [{ id: 't1', name: 'Lot 1', lines: [{ id: 3, description: 'Pose', qty: 2, unit: 'j', priceHT: -100, tvaRate: 20, totalHT: -200 }] }],
    }]])
  })

  it('annulation partielle, société portugaise : titre et notes en portugais', () => {
    preparer('partielle', { ...SOCIETE, language: 'pt' })
    expect(envois).toHaveLength(1)
    expect(envois[0][1]).toMatchObject({
      docTitle: 'NOTA DE CRÉDITO sobre a fatura FACT-2026-001 (anulação parcial)',
      notes: 'Nota de crédito emitida para anulação parcial da fatura FACT-2026-001. Motivo: Erreur de client.',
    })
  })

  it('l’artisan n’a pas ce bouton', () => {
    ouvrir('artisan')
    expect(screen.queryByText('→ Avoir')).toBeNull()
  })
})

describe('annuler et supprimer', () => {
  it.each(LES_DEUX)('%s : annulation envoyée avec le numéro, le motif et l’identifiant ; la facture devient annulée', async (quel) => {
    const page = ouvrir(quel)
    cliquer('FACT-2026-001', 'Annuler')
    fireEvent.change(screen.getByRole('textbox', { name: '' }), { target: { value: ' Erreur de client ' } })
    fireEvent.click(screen.getByText("Confirmer l'annulation"))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['requête', 'POST', '/api/document-cancel', { docType: 'facture', numero: 'FACT-2026-001', reason: 'Erreur de client', id: EMISE.id }, jeton]])
    expect(parDocument(page.liste, EMISE)).toEqual({ ...EMISE, status: 'annule' })
    expect(parDocument(page.stockage().documents, EMISE)).toMatchObject({ status: 'annule' })
  })

  it.each(LES_DEUX)('%s : brouillon retiré de la liste et du navigateur, marqué supprimé en base', (quel) => {
    const page = ouvrir(quel)
    cliquer('Client Brouillon', 'Suppr.')
    expect(envois).toEqual([])
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Supprimer'))
    expect(envois).toEqual([['base', 'factures', { deleted_at: expect.any(String) }, ['eq', 'id', BROUILLON.id], ['eq', 'status', 'draft']]])
    expect(page.liste).toEqual(DOCUMENTS.filter((doc) => doc !== BROUILLON))
    expect(page.stockage().brouillons).toEqual([NUMEROTEE])
  })

  it('salarié invité : la suppression passe par le serveur', () => {
    ouvrir('pro_societe', DOCUMENTS, { ...SOCIETE, fiche_societe_id: 'fiche-societe' })
    cliquer('Client Brouillon', 'Suppr.')
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Supprimer'))
    return waitFor(() => expect(envois).toEqual([['requête', 'POST', '/api/pro/documents/etat', { action: 'supprimer_brouillon', docType: 'facture', id: BROUILLON.id }, jeton]]))
  })
})

describe('envoyer et télécharger', () => {
  const contexte = (useBtpDesign: boolean) => ({
    artisan: { id: SOCIETE.id, company_name: SOCIETE.company_name, logo_url: 'logo.png', rm: null, rc_pro: null }, locale: 'fr', useBtpDesign,
  })

  it.each(LES_DEUX)('%s : « Marquer envoyée » sur un brouillon numéroté, dans la liste et le navigateur seulement', (quel) => {
    const page = ouvrir(quel)
    cliquer('FACT-2026-003', 'Marquer envoyée')
    const envoyee = { ...NUMEROTEE, status: 'envoye', sentAt: new Date().toISOString() }
    expect(envois).toEqual([])
    expect(page.liste).toEqual(DOCUMENTS.map((doc) => (doc === NUMEROTEE ? envoyee : doc)))
    expect(parDocument(page.stockage().brouillons, NUMEROTEE)).toEqual(envoyee)
  })

  it.each(LES_DEUX)('%s : message préparé pour le client, montant hors taxes', (quel) => {
    ouvrir(quel)
    cliquer('FACT-2026-001', 'Envoyer par email')
    expect(envois).toEqual([['messagerie', "mailto:client@exemple.test?subject=Factures FACT-2026-001 — Bâtiment Exemple&body=Bonjour Client Exemple,\n\nVeuillez trouver ci-joint votre facture N°FACT-2026-001 d'un montant de 1500.00 € HT.\n\nCordialement,\nBâtiment Exemple\n0100000000"]])
  })

  it('société portugaise, écran français : message en portugais', () => {
    ouvrir('pro_societe', DOCUMENTS, { ...SOCIETE, language: 'pt' })
    cliquer('FACT-2026-002', 'Envoyer par email')
    expect(envois).toEqual([['messagerie', 'mailto:client@exemple.test?subject=Faturas FACT-2026-002 — Bâtiment Exemple&body=Olá Client Exemple,\n\nSegue em anexo a sua fatura N.ºFACT-2026-002 no valor de 500.00 € s/ IVA.\n\nCom os melhores cumprimentos,\nBâtiment Exemple\n0100000000']])
  })

  it.each(LES_DEUX)('%s : PDF d’une facture, puis de toutes les factures affichées', async (quel) => {
    ouvrir(quel)
    cliquer('FACT-2026-002', 'Télécharger')
    await waitFor(() => expect(envois).toHaveLength(1))
    fireEvent.click(screen.getByText('Tout télécharger (6)'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([
      ['pdf', 'FACT-2026-002', contexte(quel === 'pro_societe')],
      ['archive', expect.arrayContaining(DOCUMENTS.map(({ docNumber }) => docNumber)), contexte(quel === 'pro_societe'), 'Factures_2026-06-15'],
    ])
  })
})
