// Liste des devis partagée par l'artisan et la société BTP (components/dashboard/DevisSection.tsx) : ce que chaque
// action envoie et change, relevé avant de sortir sa logique dans hooks/dashboard/useDevis.ts (26/12/2026).
// Un bouton mal rebranché créerait une vraie facture ou rendrait un devis refusé pour de bon : les corps envoyés sont
// comparés en entier. Facturer, côté société : aussi dans devis-section-facturer-choix.test.tsx.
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
import DevisSection from '@/components/dashboard/DevisSection'
import {
  ACCEPTE, AUJOURDHUI, DEVIS, ENVOYE, envois, languesDeSynchro, NUMERO_TIRE, NUMEROTE, pageDesDevis, preparerLeReleve, REFUSE, reponses, SANS_NUMERO, SOCIETE, type Doc,
} from '../helpers/devis-envois'

type Props = Parameters<typeof DevisSection>[0]

function ouvrir(quel: typeof role.valeur, documents: Doc[] = DEVIS, fiche: Doc = SOCIETE) {
  role.valeur = quel
  const page = pageDesDevis(quel, documents)
  const setShowDevisForm = vi.fn()
  render(<DevisSection {...({
    artisan: fiche, services: [], bookings: [], savedDocuments: documents, setSavedDocuments: page.setSavedDocuments,
    showDevisForm: false, setShowDevisForm, convertingDevis: null, setConvertingDevis: page.setConvertingDevis,
    openDevisForm: page.openDevisForm, convertDevisToFacture: page.convertDevisToFacture,
  } as unknown as Props)} />)
  return Object.assign(page, { setShowDevisForm })
}
const ligneDe = (texte: string) => within(screen.getByText(texte).closest('tr') as HTMLElement)
const cliquer = (ligne: string, bouton: string) => fireEvent.click(ligneDe(ligne).getByText(bouton))
const parDocument = (docs: Doc[], doc: Doc) => docs.find(({ id }) => id === doc.id)
const jeton = { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' }
const avec = (doc: Doc, champs: Doc) => DEVIS.map((d) => (d === doc ? { ...d, ...champs } : d))

beforeEach(() => { preparerLeReleve(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const LES_DEUX = ['pro_societe', 'artisan'] as const

describe('accepter et refuser', () => {
  it.each(LES_DEUX)('%s : « Accepté » part avec le seul numéro ; la liste et le navigateur suivent', async (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', '✓ Accepté')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Accepté : DEV-2026-001'))
    expect(envois).toEqual([['requête', 'POST', '/api/devis-status', { numero: 'DEV-2026-001', newStatus: 'accepted' }, jeton]])
    expect(page.liste).toEqual(avec(ENVOYE, { status: 'accepte' }))
    expect(parDocument(page.stockage().documents, ENVOYE)).toEqual({ ...ENVOYE, status: 'accepte' })
  })

  it.each([
    ['pro_societe', '  Trop cher pour lui  ', 'Trop cher pour lui'], ['artisan', '  Trop cher pour lui  ', 'Trop cher pour lui'],
    ['pro_societe', 'Prix', undefined], ['artisan', 'Prix', undefined], ['pro_societe', null, undefined],
  ] as const)('%s : « Refusé », raison « %s » envoyée « %s »', async (quel, saisie, envoyee) => {
    vi.stubGlobal('prompt', () => saisie)
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', '✗ Refusé')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Refusé : DEV-2026-001'))
    expect(envois).toEqual([['requête', 'POST', '/api/devis-status', { numero: 'DEV-2026-001', newStatus: 'rejected', ...(envoyee && { reason: envoyee }) }, jeton]])
    expect(page.liste).toEqual(avec(ENVOYE, { status: 'refuse' }))
  })

  it.each(LES_DEUX)('%s : refus du serveur dit, rien ne change', async (quel) => {
    reponses['/api/devis-status'] = { statut: 409, corps: { error: 'Transition refusée' } }
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', '✓ Accepté')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Transition refusée'))
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(parDocument(page.stockage().documents, ENVOYE)).toEqual(ENVOYE)
  })

  it('société : numéro porté par deux devis, rien ne part ; artisan : la règle ne s’applique pas', async () => {
    const double = { ...ACCEPTE, docNumber: ENVOYE.docNumber }
    ouvrir('pro_societe', [ENVOYE, double])
    fireEvent.click(screen.getByText('✓ Accepté'))
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Deux devis portent le numéro DEV-2026-001'))
    expect(envois).toEqual([])
    cleanup()
    ouvrir('artisan', [ENVOYE, double])
    fireEvent.click(screen.getByText('✓ Accepté'))
    await waitFor(() => expect(envois).toHaveLength(1))
  })

  it('proposés sur un devis envoyé seulement', () => {
    ouvrir('pro_societe')
    expect(screen.getAllByText('✓ Accepté')).toHaveLength(1)
    expect(screen.getAllByText('✗ Refusé')).toHaveLength(1)
  })
})

describe('facturer', () => {
  it('société : facture totale émise d’un clic, avec le RIB, la forme et le siège du jour', async () => {
    const page = ouvrir('pro_societe')
    cliquer('DEV-2026-001', 'Facturer')
    fireEvent.click(screen.getByRole('button', { name: /^Facture totale/ }))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    const emise = page.liste[page.liste.length - 1]
    expect(envois.map(([quoi, , adresse, corps]) => [quoi, adresse, quoi === 'requête' && corps])).toEqual([
      ['requête', '/api/artisan-payment-info', null],
      ['requête', '/api/doc-number', { docType: 'facture', year: 2026 }],
      ['synchro', emise, false],
    ])
    expect(emise).toMatchObject({
      docType: 'facture', docNumber: NUMERO_TIRE, status: 'envoye', docDate: AUJOURDHUI, sourceDevisNumber: 'DEV-2026-001', prestationDate: AUJOURDHUI,
      companyAddress: '2 avenue Nouvelle', companyStatus: 'SARL', iban: 'IBAN-DU-JOUR', bic: 'BIC-DU-JOUR', lines: ENVOYE.lines, materialLines: ENVOYE.materialLines,
    })
    expect(JSON.parse(JSON.stringify(emise))).toEqual(page.stockage().documents.slice(-1)[0])
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining(`Facture ${NUMERO_TIRE} émise`), { id: 'tid' })
  })

  it('société : une émission à la fois, la facture totale attend l’acompte qui part', async () => {
    const page = ouvrir('pro_societe')
    cliquer('DEV-2026-001', 'Facturer')
    fireEvent.click(screen.getByRole('button', { name: /^Facture d'acompte/ }))
    fireEvent.click(screen.getByText(/Acompte 1 — 40 %/))
    cliquer('DEV-2026-001', 'Facturer')
    fireEvent.click(screen.getByRole('button', { name: /^Facture totale/ }))
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/déjà en cours d'émission/))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(envois.filter(([, , adresse]) => adresse === '/api/doc-number').map(([, , , corps]) => corps)).toEqual([{ docType: 'acompte', year: 2026 }])
  })

  it('société, écran portugais : un échec d’enregistrement s’annonce en portugais', async () => {
    ecran.locale = 'pt'
    const page = ouvrir('pro_societe')
    cliquer('DEV-2026-001', 'Faturar')
    fireEvent.click(screen.getByRole('button', { name: /^Fatura total/ }))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(languesDeSynchro).toEqual(['pt'])
  })

  it('artisan : le devis part au formulaire de facture, rien n’est émis', () => {
    ouvrir('artisan')
    cliquer('DEV-2026-001', 'Facturer')
    fireEvent.click(screen.getByRole('button', { name: /^Facture totale/ }))
    expect(envois).toEqual([['conversion', ENVOYE]])
  })

  it.each(LES_DEUX)('%s : échéance du devis émise d’un clic, reliée au devis', async (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', 'Facturer')
    fireEvent.click(screen.getByRole('button', { name: /^Facture d'acompte/ }))
    fireEvent.click(screen.getByText(/Acompte 1 — 40 %/))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    const emis = page.liste[page.liste.length - 1]
    expect(envois[envois.length - 1]).toEqual(['synchro', SOCIETE.id, emis])
    expect(languesDeSynchro).toEqual([quel === 'pro_societe' ? 'fr' : undefined])
    expect(envois.filter(([, , adresse]) => adresse === '/api/doc-number').map(([, , , corps]) => corps)).toEqual([{ docType: 'acompte', year: 2026 }])
    expect(emis).toMatchObject({
      docNumber: NUMERO_TIRE, status: 'envoye', factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-001', acompteOrdre: 1, acompteTotal: 2, acomptePourcentage: 40,
      ...(quel === 'pro_societe'
        ? { companyAddress: '2 avenue Nouvelle', iban: 'IBAN-DU-JOUR', lines: [{ priceHT: 400, tvaRate: 20 }, { priceHT: 200, tvaRate: 10 }] }
        : { companyAddress: '1 rue Ancienne', iban: 'IBAN-ANCIEN', lines: [{ priceHT: 400, tvaRate: 20 }], materialLines: [{ priceHT: 20, tvaRate: 10 }] }),
    })
  })
})

describe('ouvrir et dupliquer', () => {
  it.each(LES_DEUX)('%s : « Ouvrir » remet le devis à l’éditeur', (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', 'Ouvrir')
    expect(envois).toEqual([['éditeur', ENVOYE]])
    expect(page.setShowDevisForm).toHaveBeenCalledWith(true)
  })

  it.each(LES_DEUX)('%s : la copie part à l’éditeur sans numéro, statut ni date d’envoi ; elle garde la date du devis', (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', 'Dupliquer')
    const { id: _id, docNumber: _numero, status: _statut, sentAt: _envoi, ...reste } = ENVOYE
    expect(envois).toEqual([['éditeur', {
      ...reste, id: expect.stringMatching(/^[0-9a-f-]{36}$/), isDuplicate: true, ...(quel === 'pro_societe' && { companyAddress: '2 avenue Nouvelle' }),
    }]])
    expect((envois[0][1] as Doc).id).not.toBe(ENVOYE.id)
    expect(page.setShowDevisForm).toHaveBeenCalledWith(true)
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })
})

describe('annuler et supprimer', () => {
  it.each(LES_DEUX)('%s : annulation envoyée avec le numéro, le motif et l’identifiant ; le devis devient annulé', async (quel) => {
    const page = ouvrir(quel)
    fireEvent.click(ligneDe('DEV-2026-002').getByRole('button', { name: 'Annuler' }))
    fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox'), { target: { value: ' Client parti ' } })
    fireEvent.click(screen.getByText("Confirmer l'annulation"))
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['requête', 'POST', '/api/document-cancel', { docType: 'devis', numero: 'DEV-2026-002', reason: 'Client parti', id: ACCEPTE.id }, jeton]])
    expect(page.liste).toEqual(avec(ACCEPTE, { status: 'annule' }))
    expect(parDocument(page.stockage().documents, ACCEPTE)).toMatchObject({ status: 'annule' })
  })

  it.each(LES_DEUX)('%s : brouillon retiré de la liste et du navigateur, marqué supprimé en base', (quel) => {
    const page = ouvrir(quel)
    fireEvent.click(ligneDe('Client Brouillon').getByRole('button', { name: 'Supprimer' }))
    expect(envois).toEqual([])
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Supprimer'))
    expect(envois).toEqual([['base', 'devis', { deleted_at: expect.any(String) }, ['eq', 'id', SANS_NUMERO.id], ['eq', 'status', 'draft']]])
    expect(page.liste).toEqual(DEVIS.filter((doc) => doc !== SANS_NUMERO))
    expect(page.stockage().brouillons).toEqual([NUMEROTE])
  })

  it('salarié invité : la suppression passe par le serveur', async () => {
    ouvrir('pro_societe', DEVIS, { ...SOCIETE, fiche_societe_id: 'fiche-societe' })
    fireEvent.click(ligneDe('Client Brouillon').getByRole('button', { name: 'Supprimer' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Supprimer'))
    await waitFor(() => expect(envois).toEqual([['requête', 'POST', '/api/pro/documents/etat', { action: 'supprimer_brouillon', docType: 'devis', id: SANS_NUMERO.id }, jeton]]))
  })

  it('société : numéro porté par deux devis, l’annulation est bloquée ; refusé : aucun des deux boutons', () => {
    ouvrir('pro_societe', [ACCEPTE, { ...ENVOYE, docNumber: ACCEPTE.docNumber }, REFUSE])
    fireEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0])
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("l'annulation est bloquée"))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ligneDe('DEV-2026-003').queryByRole('button', { name: /Annuler|Supprimer/ })).toBeNull()
  })
})

describe('envoyer et télécharger', () => {
  const contexte = (useBtpDesign: boolean) => ({
    artisan: { id: SOCIETE.id, company_name: SOCIETE.company_name, logo_url: 'logo.png', rm: null, rc_pro: null }, locale: 'fr', useBtpDesign,
  })
  const MESSAGE = (numero: string, montant: string) => `mailto:client@exemple.test?subject=Devis ${numero} — Bâtiment Exemple&body=Bonjour Client Exemple,\n\nVeuillez trouver ci-joint votre devis N° ${numero} d'un montant de ${montant} € Montant HT.\n\nCordialement,\nBâtiment Exemple\n0100000000`

  it.each(LES_DEUX)('%s : message préparé, envoi noté dans la liste et le navigateur seulement', (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-001', 'Email')
    const envoye = { status: 'envoye', sentAt: new Date().toISOString() }
    expect(envois.map(([quoi]) => quoi)).toEqual(['messagerie'])
    expect(envois[0][1]).toBe(MESSAGE('DEV-2026-001', '1500.00'))
    expect(page.liste).toEqual(avec(ENVOYE, envoye))
    expect(parDocument(page.stockage().documents, ENVOYE)).toEqual({ ...ENVOYE, ...envoye })
  })

  it.each(LES_DEUX)('%s : devis accepté, le message s’ouvre et le statut ne recule pas', (quel) => {
    const page = ouvrir(quel)
    cliquer('DEV-2026-002', 'Email')
    expect(envois.map(([quoi]) => quoi)).toEqual(['messagerie'])
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it('société portugaise, écran français : message en portugais', () => {
    ouvrir('pro_societe', DEVIS, { ...SOCIETE, language: 'pt' })
    cliquer('DEV-2026-002', 'Email')
    expect(String(envois[0][1])).toContain('subject=Orçamentos DEV-2026-002')
    expect(String(envois[0][1])).toContain('800.00 € Valor s/ IVA')
  })

  it.each(LES_DEUX)('%s : PDF d’un devis, de deux devis cochés, puis de toute la liste', async (quel) => {
    ouvrir(quel)
    cliquer('DEV-2026-002', 'Télécharger')
    await waitFor(() => expect(envois).toHaveLength(1))
    fireEvent.click(ligneDe('DEV-2026-002').getByRole('checkbox'))
    fireEvent.click(ligneDe('DEV-2026-003').getByRole('checkbox'))
    fireEvent.click(screen.getByText(/^Télécharger la sélection/))
    await waitFor(() => expect(envois).toHaveLength(2))
    fireEvent.click(await screen.findByText('Tout télécharger (5)'))
    await waitFor(() => expect(envois).toHaveLength(3))
    expect(envois).toEqual([
      ['pdf', 'DEV-2026-002', contexte(quel === 'pro_societe')],
      ['archive', ['DEV-2026-002', 'DEV-2026-003'], contexte(quel === 'pro_societe'), 'Devis_2026-06-15'],
      ['archive', expect.arrayContaining(DEVIS.map(({ docNumber }) => docNumber)), contexte(quel === 'pro_societe'), 'Devis_2026-06-15'],
    ])
  })
})
