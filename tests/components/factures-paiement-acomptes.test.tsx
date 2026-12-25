// tests/components/factures-paiement-acomptes.test.tsx
//
// Fenêtre « Payée » de la liste des factures d'une société BTP, demande de Frédéric du 01/12/2026 : « Quand je mets
// Payé sur la facture, un petit onglet doit s'ouvrir avec si c'est les acomptes ou la facture finale. Si c'est les
// acomptes, chaque acompte payé apparaît en vert à la date du jour (que je peux modifier si jamais j'ai oublié de noter
// le jour même). »
//
// Ce test monte la liste avec les vrais dictionnaires (locales/*.json) et vérifie : les deux onglets ; les acomptes
// de la facture (émis sur elle ou sur son devis), verts une fois cochés ou déjà payés, avec leur jour (aujourd'hui par
// défaut, modifiable, jamais dans le futur) ; la facture finale avec son jour ; l'écriture par le serveur avec le jour
// et la copie du navigateur (fixit_documents_*) ; le badge « Payée le … » ; le même écran en portugais ; la même
// fenêtre pour l'artisan (étendue à sa demande le 02/12/2026). Données fictives.

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
const role = vi.hoisted(() => ({ valeur: 'pro_societe' as 'pro_societe' | 'artisan' }))
const societe = vi.hoisted(() => ({ changerEtat: vi.fn() }))

vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return {
    ...reel,
    useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }),
    useLocale: () => ecran.locale,
  }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
vi.mock('@/lib/hooks/useOrgRoleContext', async () => (await import('../helpers/simulations-listes-documents')).contexteRole(role))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DocumentCancelModal', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/ConfirmDraftDeleteDialog', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/documents/societe-client', () => ({ changerEtatDocumentSociete: societe.changerEtat }))

import { toast } from 'sonner'
import FacturesSection from '@/components/dashboard/FacturesSection'
import { misesAJourBase } from '../helpers/simulations-listes-documents'
import { formaterDatePaiement } from '@/lib/documents/date-paiement'

type Props = Parameters<typeof FacturesSection>[0]
type Doc = Record<string, unknown>

const SOCIETE_FR = {
  id: 'soc-fr', user_id: 'u-fr', company_name: 'BÂTIMENT EXEMPLE', email: 'contact@example.com', phone: '', bio: '',
  language: 'fr',
} as unknown as Props['artisan']
const SOCIETE_PT = { ...SOCIETE_FR, id: 'soc-pt', company_name: 'CONSTRUÇÕES EXEMPLO, LDA', language: 'pt' } as unknown as Props['artisan']

const ligneHT = (montant: number) => [{ id: 1, description: 'Travaux', qty: 1, priceHT: montant, tvaRate: 20, totalHT: montant }]

// Facture totale issue du devis DEV-2026-005, et ses acomptes : un émis sur la facture (« → Acompte »), un émis sur le
// devis et déjà payé le 20/11, un annulé ; plus l'acompte d'une autre facture.
const FACTURE = {
  id: '6f1c2a40-8d2e-4b7a-9c11-000000000010', docNumber: 'FACT-2026-010', docType: 'facture', status: 'pending',
  clientName: 'Client Exemple', tvaEnabled: true, sourceDevisNumber: 'DEV-2026-005', lines: ligneHT(3000),
}
const acompte = (n: string, suffixe: string, champs: Doc) => ({
  id: `6f1c2a40-8d2e-4b7a-9c11-0000000000${suffixe}`, docNumber: n, docType: 'facture', factureSubType: 'acompte',
  status: 'pending', clientName: 'Client Exemple', tvaEnabled: true, lines: ligneHT(900), ...champs,
})
const AC_SUR_FACTURE = acompte('AC-2026-011', '11', { parentInvoiceNumber: 'FACT-2026-010', acompteOrdre: 1 })
const AC_SUR_DEVIS_PAYE = acompte('AC-2026-012', '12', { parentInvoiceNumber: 'DEV-2026-005', acompteOrdre: 2, status: 'paid', paidAt: '2026-11-20' })
const AC_ANNULE = acompte('AC-2026-013', '13', { parentInvoiceNumber: 'FACT-2026-010', status: 'cancelled' })
const AC_AUTRE_FACTURE = acompte('AC-2026-099', '99', { parentInvoiceNumber: 'FACT-2026-001' })
const DOCUMENTS = [FACTURE, AC_SUR_FACTURE, AC_SUR_DEVIS_PAYE, AC_ANNULE, AC_AUTRE_FACTURE]

// Horloge figée au 1er décembre 2026, 10 h, heure du poste (beforeEach) : un passage de minuit pendant la suite ne
// change rien aux jours attendus.
const MAINTENANT = new Date(2026, 11, 1, 10, 0)
const AUJOURDHUI = '2026-12-01'
const HIER = '2026-11-30'
const DEMAIN = '2026-12-02'

let setSavedDocuments: ReturnType<typeof vi.fn>

let documentsAffiches: Doc[] = DOCUMENTS

async function liste(artisan: Props['artisan'], documents: Doc[] = DOCUMENTS) {
  documentsAffiches = documents
  setSavedDocuments = vi.fn()
  localStorage.setItem(`fixit_documents_${(artisan as { id: string }).id}`, JSON.stringify(documents))
  render(<FacturesSection {...({
    artisan, services: [], bookings: [],
    savedDocuments: documents as unknown as Props['savedDocuments'],
    setSavedDocuments,
    showFactureForm: false, setShowFactureForm: vi.fn(),
    convertingDevis: null, setConvertingDevis: vi.fn(), openFactureForm: vi.fn(),
  } as unknown as Props)} />)
  await waitFor(() => expect(screen.getByText('FACT-2026-010')).toBeInTheDocument())
}
const ligneDe = (numero: string) => screen.getByText(numero).closest('tr') as HTMLElement
const ligneAcompte = (fenetre: HTMLElement, numero: string) =>
  fenetre.querySelector(`[data-paiement-acompte="${numero}"]`) as HTMLElement | null

/** Liste après les mises à jour passées à setSavedDocuments (fonction appliquée à la liste de départ). */
function listeApres(): Doc[] {
  let docs: Doc[] = documentsAffiches
  for (const [maj] of setSavedDocuments.mock.calls) docs = typeof maj === 'function' ? maj(docs) : maj
  return docs
}
const docApres = (numero: string) => listeApres().find(d => d.docNumber === numero) as Doc

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  localStorage.clear()
  vi.clearAllMocks()
  misesAJourBase.length = 0
  ecran.locale = 'fr'
  role.valeur = 'pro_societe'
  societe.changerEtat.mockResolvedValue({ ok: true, valeur: true })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('« Marquer payée » d’une facture BTP : acomptes ou facture finale', () => {
  it('ouvre la fenêtre : deux onglets, les acomptes de la facture, celui déjà payé en vert avec son jour', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))

    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('Paiement de FACT-2026-010')).toBeInTheDocument()
    expect(within(fenetre).getByText('Que règle ce paiement ?')).toBeInTheDocument()
    expect(within(fenetre).getByLabelText('Acomptes')).toBeChecked()
    expect(within(fenetre).getByLabelText('Facture finale')).not.toBeChecked()
    // Acomptes émis sur la facture et sur son devis ; ni l'annulé, ni celui d'une autre facture.
    expect([...fenetre.querySelectorAll('[data-paiement-acompte]')].map(e => e.getAttribute('data-paiement-acompte')))
      .toEqual(['AC-2026-011', 'AC-2026-012'])
    const nonPaye = ligneAcompte(fenetre, 'AC-2026-011') as HTMLElement
    expect(nonPaye.dataset.vert).toBe('non')
    expect(within(nonPaye).getByText(/Acompte 1/)).toBeInTheDocument()
    expect(within(nonPaye).queryByLabelText(/Date du paiement/)).toBeNull()
    const paye = ligneAcompte(fenetre, 'AC-2026-012') as HTMLElement
    expect(paye.dataset.vert).toBe('oui')
    expect(within(paye).getByRole('checkbox')).toBeChecked()
    expect(within(paye).getByRole('checkbox')).toBeDisabled()
    expect(within(paye).getByText('Payé le')).toBeInTheDocument()
    expect(within(paye).getByLabelText('Date du paiement AC-2026-012')).toHaveValue('2026-11-20')
    // Rien de coché : rien à enregistrer.
    expect(within(fenetre).getByText('Enregistrer le paiement')).toBeDisabled()
  })

  it('acompte coché : vert à la date du jour, jour modifiable, écrit par le serveur et dans le navigateur', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    const ligne = ligneAcompte(fenetre, 'AC-2026-011') as HTMLElement

    fireEvent.click(within(ligne).getByRole('checkbox'))
    expect(ligne.dataset.vert).toBe('oui')
    const champ = within(ligne).getByLabelText('Date du paiement AC-2026-011')
    expect(champ).toHaveValue(AUJOURDHUI)
    expect(champ).toHaveAttribute('max', AUJOURDHUI)
    // Oublié de le noter le jour même : on remet la veille.
    fireEvent.change(champ, { target: { value: HIER } })
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`AC-2026-011 : paiement du ${formaterDatePaiement(HIER)} enregistré`))
    expect(societe.changerEtat).toHaveBeenCalledTimes(1)
    expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', AC_SUR_FACTURE.id, { datePaiement: HIER })
    expect(docApres('AC-2026-011')).toMatchObject({ status: 'paid', paidAt: HIER })
    expect(docApres('FACT-2026-010').status).toBe('pending')
    const enLocal = JSON.parse(localStorage.getItem('fixit_documents_soc-fr') || '[]') as Doc[]
    expect(enLocal.find(d => d.docNumber === 'AC-2026-011')).toMatchObject({ status: 'paid', paidAt: HIER })
    expect(enLocal).toHaveLength(DOCUMENTS.length)
    expect(screen.queryByRole('dialog')).toBeNull()
    // Aucune écriture depuis le navigateur : le serveur seul (titulaire compris).
    expect(misesAJourBase).toEqual([])
  })

  it('jour d’un acompte déjà payé corrigé ; un jour futur bloque l’enregistrement', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    const champ = within(ligneAcompte(fenetre, 'AC-2026-012') as HTMLElement).getByLabelText('Date du paiement AC-2026-012')

    fireEvent.change(champ, { target: { value: DEMAIN } })
    expect(within(fenetre).getByText('Enregistrer le paiement')).toBeDisabled()
    expect(within(fenetre).getByText("Date invalide : choisissez aujourd'hui ou un jour passé.")).toBeInTheDocument()

    fireEvent.change(champ, { target: { value: '2026-11-19' } })
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', AC_SUR_DEVIS_PAYE.id, { datePaiement: '2026-11-19' }))
    expect(docApres('AC-2026-012')).toMatchObject({ status: 'paid', paidAt: '2026-11-19' })
  })

  it('deux acomptes cochés : deux écritures, un seul message', async () => {
    const second = acompte('AC-2026-014', '14', { parentInvoiceNumber: 'FACT-2026-010', acompteOrdre: 3 })
    DOCUMENTS.push(second)
    try {
      await liste(SOCIETE_FR)
      fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
      const fenetre = screen.getByRole('dialog')
      fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-011') as HTMLElement).getByRole('checkbox'))
      fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-014') as HTMLElement).getByRole('checkbox'))
      fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 paiements enregistrés : AC-2026-011, AC-2026-014'))
      expect(societe.changerEtat).toHaveBeenCalledTimes(2)
      expect(docApres('AC-2026-014')).toMatchObject({ status: 'paid', paidAt: AUJOURDHUI })
    } finally {
      DOCUMENTS.pop()
    }
  })

  it('facture finale : la facture elle-même, payée à la date du jour', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')

    fireEvent.click(within(fenetre).getByLabelText('Facture finale'))
    expect(fenetre.querySelector('[data-paiement-acompte]')).toBeNull()
    expect(within(fenetre).getByLabelText('Date du paiement FACT-2026-010')).toHaveValue(AUJOURDHUI)
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', FACTURE.id, { datePaiement: AUJOURDHUI }))
    expect(docApres('FACT-2026-010')).toMatchObject({ status: 'paid', paidAt: AUJOURDHUI })
    expect(docApres('AC-2026-011').status).toBe('pending')
  })

  it('refus du serveur : message traduit, fenêtre ouverte, rien de changé dans la liste', async () => {
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'texte du serveur', code: 'facture_non_payable' })
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('AC-2026-011')).getByText('Marquer payée'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Ce document est annulé, remboursé ou encore en brouillon : il ne peut pas être marqué payé.'))
    expect(toast.success).not.toHaveBeenCalled()
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('fermeture : clic sur le fond ou Échap ; un clic dans le cadre ne ferme pas', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    fireEvent.click(screen.getByText('Que règle ce paiement ?'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText('Facture finale'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(societe.changerEtat).not.toHaveBeenCalled()
  })

  it('acompte : la fenêtre ne demande que le jour', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('AC-2026-011')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')

    expect(within(fenetre).getByText('Paiement de AC-2026-011')).toBeInTheDocument()
    expect(within(fenetre).queryByText('Que règle ce paiement ?')).toBeNull()
    expect(within(fenetre).getByLabelText('Date du paiement AC-2026-011')).toHaveValue(AUJOURDHUI)
  })

  it('liste : badge vert « Payée le » avec le jour enregistré', async () => {
    await liste(SOCIETE_FR)
    const badge = within(ligneDe('AC-2026-012')).getByText('Payée le 20/11/2026')
    expect(badge).toHaveClass('v5-badge-green')
  })
})

describe('même écran en portugais (/pt)', () => {
  it('janela, separadores, adiantamentos e emblema em português, sem francês', async () => {
    ecran.locale = 'pt'
    await liste(SOCIETE_PT)
    expect(within(ligneDe('AC-2026-012')).getByText('Paga em 20/11/2026')).toBeInTheDocument()
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marcar como paga'))
    const janela = screen.getByRole('dialog')

    expect(within(janela).getByText('Pagamento de FACT-2026-010')).toBeInTheDocument()
    expect(within(janela).getByText('O que liquida este pagamento?')).toBeInTheDocument()
    expect(within(janela).getByLabelText('Adiantamentos')).toBeChecked()
    expect(within(janela).getByText('Fatura final')).toBeInTheDocument()
    expect(within(janela).getByText('Assinale os adiantamentos recebidos:')).toBeInTheDocument()
    fireEvent.click(within(ligneAcompte(janela, 'AC-2026-011') as HTMLElement).getByRole('checkbox'))
    expect(within(janela).getAllByText('Pago em')).toHaveLength(2)
    const texto = janela.textContent ?? ''
    expect(texto).not.toContain('proDash.')
    expect(texto).not.toMatch(/(?<![\p{L}])(Acompte|acompte|Facture|facture|Payé|Payée|Enregistrer|Annuler|Date du)(?![\p{L}])/u)
    expect(texto).not.toMatch(/[—–]/)

    fireEvent.click(within(janela).getByText('Registar o pagamento'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`AC-2026-011: pagamento de ${formaterDatePaiement(AUJOURDHUI)} registado`))
  })

  it('recusa do servidor em português', async () => {
    ecran.locale = 'pt'
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'texte du serveur', code: 'date_paiement_invalide' })
    await liste(SOCIETE_PT)
    fireEvent.click(within(ligneDe('AC-2026-011')).getByText('Marcar como paga'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Registar o pagamento'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Data de pagamento inválida: escolha hoje ou um dia anterior.'))
  })

  it('falha sem código conhecido: mensagem portuguesa do ecrã, nunca o texto francês do servidor', async () => {
    ecran.locale = 'pt'
    societe.changerEtat.mockResolvedValue({ ok: false, message: "L'enregistrement a échoué." })
    await liste(SOCIETE_PT)
    fireEvent.click(within(ligneDe('AC-2026-011')).getByText('Marcar como paga'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Registar o pagamento'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O pagamento de AC-2026-011 não foi registado. Tente novamente.'))
  })
})

describe('refus du serveur : le vrai motif, jamais un « réessayez » qui ne changerait rien', () => {
  const ouvrirEtEnregistrer = async (artisan: Props['artisan']) => {
    await liste(artisan)
    fireEvent.click(within(ligneDe('AC-2026-011')).getByText('Marquer payée'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Enregistrer le paiement'))
  }

  it('rôle en lecture seule : motif traduit par son code', async () => {
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'texte du serveur', code: 'aucun_droit_modification' })
    await ouvrirEtEnregistrer(SOCIETE_FR)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de modifier ce document."))
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })

  it('refus sans code sur un écran français : le texte du serveur', async () => {
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'Ce document n’a pas d’identifiant stable : rouvrez-le depuis la liste avant de le modifier.' })
    await ouvrirEtEnregistrer(SOCIETE_FR)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Ce document n’a pas d’identifiant stable : rouvrez-le depuis la liste avant de le modifier.'))
  })

  it('titulaire, facture absente de la base (restée dans le navigateur) : payée ici, comme avant', async () => {
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'Document introuvable dans votre entreprise.', code: 'document_introuvable' })
    await ouvrirEtEnregistrer(SOCIETE_FR)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`AC-2026-011 : paiement du ${formaterDatePaiement(AUJOURDHUI)} enregistré`))
    expect(toast.error).not.toHaveBeenCalled()
    expect(docApres('AC-2026-011')).toMatchObject({ status: 'paid', paidAt: AUJOURDHUI })
  })

  it('salarié invité, même refus : le motif, rien de changé (ses documents viennent tous de la base)', async () => {
    societe.changerEtat.mockResolvedValue({ ok: false, message: 'Document introuvable dans votre entreprise.', code: 'document_introuvable' })
    await ouvrirEtEnregistrer({ ...SOCIETE_FR, fiche_societe_id: 'fiche-de-la-societe' } as unknown as Props['artisan'])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Document introuvable dans votre entreprise.'))
    expect(setSavedDocuments).not.toHaveBeenCalled()
  })
})

describe('artisan : même fenêtre (étendue à sa demande, 02/12/2026)', () => {
  it('acomptes et facture finale, jour du paiement, écriture par le serveur ; badge « Payée le … »', async () => {
    role.valeur = 'artisan'
    await liste(SOCIETE_FR)
    expect(within(ligneDe('AC-2026-012')).getByText('Payée le 20/11/2026')).toBeInTheDocument()
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))

    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText('Acomptes')).toBeChecked()
    expect([...fenetre.querySelectorAll('[data-paiement-acompte]')].map(e => e.getAttribute('data-paiement-acompte')))
      .toEqual(['AC-2026-011', 'AC-2026-012'])
    const ligne = ligneAcompte(fenetre, 'AC-2026-011') as HTMLElement
    fireEvent.click(within(ligne).getByRole('checkbox'))
    fireEvent.change(within(ligne).getByLabelText('Date du paiement AC-2026-011'), { target: { value: HIER } })
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`AC-2026-011 : paiement du ${formaterDatePaiement(HIER)} enregistré`))
    expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', AC_SUR_FACTURE.id, { datePaiement: HIER })
    expect(docApres('AC-2026-011')).toMatchObject({ status: 'paid', paidAt: HIER })
    // Plus d'UPDATE « statut seul » depuis le navigateur : le jour part avec le statut.
    expect(misesAJourBase).toEqual([])
  })

  it('facture finale d’un artisan : la facture et son jour', async () => {
    role.valeur = 'artisan'
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('Facture finale'))
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', FACTURE.id, { datePaiement: AUJOURDHUI }))
    expect(docApres('FACT-2026-010')).toMatchObject({ status: 'paid', paidAt: AUJOURDHUI })
  })
})

describe('suites du 02/12/2026 (« fais au mieux méthode pro »)', () => {
  // Facture avec deux acomptes émis sur elle (« → Acompte ») : 30 % payé le 20/11, 70 % à payer.
  const AC30 = acompte('AC-2026-021', '21', { parentInvoiceNumber: 'FACT-2026-010', acomptePourcentage: 30, status: 'paid', paidAt: '2026-11-20' })
  const AC70 = acompte('AC-2026-022', '22', { parentInvoiceNumber: 'FACT-2026-010', acomptePourcentage: 70 })
  const DOCS_SOLDE: Doc[] = [FACTURE, AC30, AC70]

  // Depuis #933 (03/12/2026), une facture et ses acomptes « → Acompte » ne comptent qu'une fois dans les chiffres : la
  // facture soldée par ses acomptes se marque payée sans fausser l'encaissé. La fenêtre le propose (case cochée).
  const PROPOSITION_SOLDE = 'Les acomptes couvrent toute la facture FACT-2026-010 : la marquer payée elle aussi, le 01/12/2026 (jour du dernier acompte).'

  it('les acomptes couvrent 100 % : la fenêtre propose de marquer aussi la facture payée, au jour du dernier acompte', async () => {
    await liste(SOCIETE_FR, DOCS_SOLDE)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    expect(fenetre.querySelector('[data-paiement-solde]')).toBeNull()

    fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-022') as HTMLElement).getByRole('checkbox'))
    // Jour du dernier acompte : celui coché à l'instant (horloge figée au 01/12/2026), après le 20/11.
    const proposition = fenetre.querySelector('[data-paiement-solde="oui"]') as HTMLElement
    expect(proposition.textContent).toBe(PROPOSITION_SOLDE)
    expect(within(proposition).getByRole('checkbox')).toBeChecked()
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 paiements enregistrés : AC-2026-022, FACT-2026-010'))
    // L'acompte d'abord, la facture ensuite (échec sur l'acompte : cas suivant).
    expect(societe.changerEtat.mock.calls.map(c => [c[2], c[3]])).toEqual([
      [AC70.id, { datePaiement: AUJOURDHUI }],
      [FACTURE.id, { datePaiement: AUJOURDHUI }],
    ])
    expect(docApres('FACT-2026-010')).toMatchObject({ status: 'paid', paidAt: AUJOURDHUI })
  })

  it('échec sur l’acompte : la facture n’est pas marquée payée, la fenêtre reste ouverte', async () => {
    societe.changerEtat.mockResolvedValueOnce({ ok: false, message: 'refus', code: 'paiement_non_enregistre' })
    await liste(SOCIETE_FR, DOCS_SOLDE)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-022') as HTMLElement).getByRole('checkbox'))
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Le paiement n'a pas été enregistré. Réessayez."))
    expect(societe.changerEtat).toHaveBeenCalledTimes(1)
    expect(setSavedDocuments).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('acompte coché puis onglet Facture finale : ni information ni jour tirés d’une case que cet onglet n’enregistre pas', async () => {
    await liste(SOCIETE_FR, DOCS_SOLDE)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    const ligne = ligneAcompte(fenetre, 'AC-2026-022') as HTMLElement
    fireEvent.click(within(ligne).getByRole('checkbox'))
    fireEvent.change(within(ligne).getByLabelText('Date du paiement AC-2026-022'), { target: { value: '2026-11-25' } })
    fireEvent.click(within(fenetre).getByLabelText('Facture finale'))

    expect(fenetre.querySelector('[data-paiement-solde]')).toBeNull()
    expect(within(fenetre).getByLabelText('Date du paiement FACT-2026-010')).toHaveValue(AUJOURDHUI)
  })

  it('case décochée : seul l’acompte est enregistré', async () => {
    await liste(SOCIETE_FR, DOCS_SOLDE)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-022') as HTMLElement).getByRole('checkbox'))
    fireEvent.click(within(fenetre.querySelector('[data-paiement-solde="oui"]') as HTMLElement).getByRole('checkbox'))
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledTimes(1))
    expect(societe.changerEtat.mock.calls[0][2]).toBe(AC70.id)
    expect(docApres('FACT-2026-010').status).toBe('pending')
  })

  it('acomptes déjà tous payés : onglet Facture finale au jour du dernier acompte, pas à la date du jour', async () => {
    await liste(SOCIETE_FR, [FACTURE, AC30, { ...AC70, status: 'paid', paidAt: '2026-11-28' }])
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText('Facture finale')).toBeChecked()
    expect(within(fenetre).getByLabelText('Date du paiement FACT-2026-010')).toHaveValue('2026-11-28')
    expect((fenetre.querySelector('[data-paiement-solde="info"]') as HTMLElement).textContent)
      .toBe('Ses acomptes couvrent toute la facture et sont payés : le jour du dernier (28/11/2026) est proposé.')
    // Aide accordée au jour prérempli (pas « date du jour par défaut »).
    expect(within(fenetre).getByText('Modifiable si la facture a été réglée un autre jour.')).toBeInTheDocument()
    expect(within(fenetre).queryByText(/Date du jour par défaut/)).toBeNull()
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', FACTURE.id, { datePaiement: '2026-11-28' }))
  })

  it('acomptes émis sur le devis : aucune proposition de solde (ils se déduisent d’une facture de solde)', async () => {
    const SUR_DEVIS = { ...AC70, parentInvoiceNumber: 'DEV-2026-005', acomptePourcentage: 100 }
    await liste(SOCIETE_FR, [FACTURE, SUR_DEVIS])
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    fireEvent.click(within(ligneAcompte(fenetre, 'AC-2026-022') as HTMLElement).getByRole('checkbox'))
    expect(fenetre.querySelector('[data-paiement-solde]')).toBeNull()
  })

  it('document payé : bouton « Date du paiement », date seule préremplie, enregistrée seulement si elle change', async () => {
    await liste(SOCIETE_FR)
    const ligne = ligneDe('AC-2026-012')
    expect(within(ligne).queryByText('Marquer payée')).toBeNull()
    // Défaut corrigé : « Marquer envoyée » faisait repasser « envoyée » une facture payée.
    expect(within(ligne).queryByText('Marquer envoyée')).toBeNull()
    fireEvent.click(within(ligne).getByText('Date du paiement'))

    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).queryByText('Que règle ce paiement ?')).toBeNull()
    const champ = within(fenetre).getByLabelText('Date du paiement AC-2026-012')
    expect(champ).toHaveValue('2026-11-20')
    expect(within(fenetre).getByText('Enregistrer le paiement')).toBeDisabled()
    fireEvent.change(champ, { target: { value: '2026-11-19' } })
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))

    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', AC_SUR_DEVIS_PAYE.id, { datePaiement: '2026-11-19' }))
    expect(docApres('AC-2026-012')).toMatchObject({ status: 'paid', paidAt: '2026-11-19' })
  })

  it('facture payée avant le 01/12 (sans date) : champ vide, rien d’inventé ; le jour choisi est enregistré', async () => {
    await liste(SOCIETE_FR, [{ ...FACTURE, status: 'paid' }])
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Date du paiement'))
    const fenetre = screen.getByRole('dialog')
    const champ = within(fenetre).getByLabelText('Date du paiement FACT-2026-010')
    expect(champ).toHaveValue('')
    expect(within(fenetre).getByText('Enregistrer le paiement')).toBeDisabled()
    expect(within(fenetre).getByText("Ce paiement n'a pas de date enregistrée : indiquez le jour où il a été reçu.")).toBeInTheDocument()
    fireEvent.change(champ, { target: { value: '2026-09-15' } })
    fireEvent.click(within(fenetre).getByText('Enregistrer le paiement'))
    await waitFor(() => expect(societe.changerEtat).toHaveBeenCalledWith('marquer_payee', 'facture', FACTURE.id, { datePaiement: '2026-09-15' }))
  })

  it('facture non payée qui garde un ancien jour de paiement : ignoré, date du jour et bouton actif', async () => {
    await liste(SOCIETE_FR, [{ ...FACTURE, paidAt: '2026-11-20' }])
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText('Date du paiement FACT-2026-010')).toHaveValue(AUJOURDHUI)
    expect(within(fenetre).getByText('Enregistrer le paiement')).toBeEnabled()
  })

  it('facture en retard : « Marquer payée » reste proposé', async () => {
    await liste(SOCIETE_FR, [{ ...FACTURE, status: 'overdue' }])
    expect(within(ligneDe('FACT-2026-010')).getByText('Marquer payée')).toBeInTheDocument()
    expect(within(ligneDe('FACT-2026-010')).queryByText('Marquer envoyée')).toBeNull()
  })

  it('aucun acompte facturé : la fenêtre rappelle qu’un acompte encaissé se facture d’abord', async () => {
    await liste(SOCIETE_FR, [FACTURE])
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    const fenetre = screen.getByRole('dialog')
    fireEvent.click(within(fenetre).getByLabelText('Acomptes'))
    expect(within(fenetre).getByText("Aucun acompte facturé sur cette facture. Un acompte encaissé se facture d'abord : bouton « → Acompte » de la liste.")).toBeInTheDocument()
  })

  it('Échap ferme la fenêtre même si le focus est resté sur le bouton de la liste (constaté sur le banc)', async () => {
    await liste(SOCIETE_FR)
    const bouton = within(ligneDe('FACT-2026-010')).getByText('Marquer payée')
    bouton.focus()
    fireEvent.click(bouton)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(bouton, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('un autre document ouvert sans fermer la fenêtre : elle repart de zéro (date enregistrée, pas celle du précédent)', async () => {
    await liste(SOCIETE_FR)
    fireEvent.click(within(ligneDe('FACT-2026-010')).getByText('Marquer payée'))
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('Facture finale'))
    expect(within(screen.getByRole('dialog')).getByLabelText('Date du paiement FACT-2026-010')).toHaveValue(AUJOURDHUI)
    fireEvent.click(within(ligneDe('AC-2026-012')).getByText('Date du paiement'))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('Paiement de AC-2026-012')).toBeInTheDocument()
    expect(within(fenetre).getByLabelText('Date du paiement AC-2026-012')).toHaveValue('2026-11-20')
  })

  it('e-mail d’une facture payée : le message part, le statut ne recule pas', async () => {
    const ouvrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    await liste(SOCIETE_FR, [FACTURE, { ...AC_SUR_DEVIS_PAYE, clientEmail: 'client@example.com' }])
    fireEvent.click(within(ligneDe('AC-2026-012')).getByText('Envoyer par email'))
    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(setSavedDocuments).not.toHaveBeenCalled()
    ouvrir.mockRestore()
  })
})
