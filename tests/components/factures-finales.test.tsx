/**
 * Écran Factures du design final d'une société BTP (components/dashboard/final/factures), monté avec ses vrais calculs et le
 * hook qu'il partage avec l'écran actuel. Chaque action envoie exactement ce qu'envoie l'écran actuel : les deux lisent le
 * même relevé (tests/helpers/factures-envois.ts, factures-actions.test.tsx).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/factures-envois')).supabaseReleve())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/pdf/telechargement-groupe', async () => (await import('../helpers/factures-envois')).archiveRelevee())
vi.mock('@/lib/hooks/use-btp-data', () => ({ signalerChargementImpossible: vi.fn() }))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import { facturationDuPainel, type FacturePainel } from '@/lib/btp/painel'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'
import { euros } from '@/components/dashboard/final/commun/formats'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import {
  ACOMPTE, ANCIENNE, AUJOURDHUI, BROUILLON, DOCUMENTS, EMISE, envois, NUMEROTEE, NUMERO_TIRE, PAYEE, preparerLeReleve, reponses, SOCIETE, type Doc,
} from '../helpers/factures-envois'
import {
  boite, cliquer, fenetre, jeton, ligneDe, ouvrir, parDocument, rienNePart, saisir, seule, valider, validerEncore, type Ouverture,
} from '../helpers/factures-finales'

beforeEach(() => { preparerLeReleve(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('ce que montre l’écran', () => {
  it('en français : brouillons d’abord, puis chaque facture avec son type, son montant TTC et son état', () => {
    ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Factures' })).toBeInTheDocument()
    expect(lignesDuTableau().map((cellules) => cellules.slice(1, 6))).toEqual([
      ['FACT-2026-00301/06/2026', 'Client Exemple', 'Facture', '300 €', 'Brouillon'],
      ['Brouillon01/06/2026', 'Client Brouillon', 'Facture', '144 €', 'Brouillon'],
      ['FACT-2026-00201/06/2026', 'Client Exemple', 'Facture', '600 €', 'Payée05/06/2026'],
      ['FACT-2026-00101/06/2026', 'Client ExempleRéfection du hall', 'Facture', '1 770 €', 'ÉmiseÉmise le 01/060/1 acompte payé'],
      ['AC-2026-00101/06/2026', 'Client Exemple', 'Acompten° 1 sur 2', '720 €', 'ÉmiseÉmise le 01/06de FACT-2026-001'],
      ['FACT-2025-00901/06/2025', 'Client Exemple', 'Facture', '96 €', 'En retardÉmise le 01/06'],
    ])
  })

  it('en portugais, tout est en portugais', () => {
    ecran.locale = 'pt'
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Faturas' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((titre) => propre(titre.textContent))).toEqual(['', 'N.º', 'Cliente', 'Tipo', 'Montante c/ IVA', 'Estado', 'Ações'])
    const francais = paroles(container).map((texte) => texte.replaceAll(String(BROUILLON.clientName), '')).filter((texte) => /facture|acompte|avoir|brouillon|payée|émise|télécharg|sélection|aucun/i.test(texte))
    expect(francais).toEqual([])
  })

  it('facture remboursée, situation numérotée, avoir et sa facture, date d’émission', () => {
    ouvrir({ documents: [
      { ...EMISE, id: 'a', docNumber: 'F-1', status: 'refunded' }, { ...EMISE, id: 'b', docNumber: 'F-2', factureSubType: 'situation', situationNumber: 3, sentAt: '2026-06-12T08:00:00Z' },
      { ...EMISE, id: 'c', docNumber: 'AV-1', factureSubType: 'avoir', parentInvoiceNumber: 'F-9' },
    ] })
    const textes = lignesDuTableau().map((cellules) => [cellules[3], cellules[5]])
    expect(textes).toEqual(expect.arrayContaining([['Facture', 'Remboursée'], ['Situation n° 3', 'ÉmiseÉmise le 01/06'], ['Avoirréf. F-9', 'ÉmiseÉmise le 01/06']]))
  })

  it('émise sans numéro en base : un trait, jamais « Brouillon » à côté d’« Émise »', () => {
    ouvrir({ documents: [{ ...EMISE, docNumber: '' }] })
    expect(lignesDuTableau()[0].slice(1, 6)).toEqual(['—01/06/2026', 'Client ExempleRéfection du hall', 'Facture', '1 770 €', 'ÉmiseÉmise le 01/06'])
  })

  it('un clic sur « Nouvelle facture » ouvre l’éditeur vide', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle facture' }))
    expect(envois).toEqual([['éditeur', null]])
  })

  it('liste vide', () => {
    const { container } = ouvrir({ documents: [] })
    expect(screen.getByText('Aucune facture trouvée')).toBeInTheDocument()
    expect(indicateurs(container)).toEqual(['Facturé 0 € HT, toutes les factures', 'Encaissé 0 € rien de facturé', 'À encaisser 0 € 0 facture ouverte', 'En retard 0 aucune facture échue'])
    expect(screen.getByRole('button', { name: 'Tout télécharger' })).toBeDisabled()
  })
})

describe('indicateurs', () => {
  it('ceux du tableau de bord, quels que soient la recherche et les filtres', () => {
    const { container } = ouvrir()
    const { facture, encaisse, reste, ouvertes, taux } = facturationDuPainel(DOCUMENTS as FacturePainel[])
    const attendus = [
      `Facturé ${euros(facture)} HT, toutes les factures`, `Encaissé ${euros(encaisse)} ${String(taux).replace('.', ',')}% du facturé`,
      `À encaisser ${euros(reste)} ${ouvertes.length} factures ouvertes`, 'En retard 1 80 €',
    ].map(propre)
    expect(indicateurs(container)).toEqual(attendus)
    fireEvent.click(screen.getByRole('button', { name: 'Avoirs 0' }))
    fireEvent.change(screen.getByLabelText('Rechercher une facture'), { target: { value: 'introuvable' } })
    expect(screen.getByText('Aucune facture trouvée')).toBeInTheDocument()
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('bulles : la plus ancienne échéance d’abord, avec son délai en toutes lettres', () => {
    const echeance = (n: number, paymentDelay: string) => ({ ...ANCIENNE, id: `e${n}`, docNumber: `F-${n}`, clientName: `Client ${n}`, docDate: '2026-06-01', paymentDelay })
    const documents = [echeance(1, '2026-06-22'), echeance(2, '2026-06-14'), echeance(3, 'À convenir'), echeance(4, '2026-06-23'), echeance(5, '2026-06-15'), echeance(6, '2026-06-12')]
    const { container } = ouvrir({ documents })
    poserLesMiniGraphiques()
    const [, , aEncaisser, enRetard] = container.querySelectorAll('.kpi')
    expect(bulles(aEncaisser)).toEqual([['c-r', 'Client 6 · 80 €'], ['c-r', 'Client 2 · 80 €'], ['c-a', 'Client 5 · 80 €'], ['c-a', 'Client 1 · 80 €'], ['c-y', 'Client 4 · 80 €'], ['c-y', 'Client 3 · 80 €']])
    expect(bulles(enRetard)).toEqual([
      ['c-r', 'F-6 · échue depuis 3 jours'], ['c-r', 'F-2 · échue depuis 1 jour'], ['c-a', "F-5 · échéance aujourd'hui"],
      ['c-a', 'F-1 · échéance dans 7 jours'], ['c-g', 'F-4 · échéance dans 8 jours'], ['c-g', 'F-3'],
    ])
  })

  it('une facture et son acompte en retard ne se doivent qu’une fois', () => {
    const { container } = ouvrir({ documents: [{ ...EMISE, paymentDelay: '2026-06-10' }, { ...ACOMPTE, paymentDelay: '2026-06-10' }] })
    expect(indicateurs(container)[3]).toBe('En retard 2 1 500 €')
  })

  it('deux acomptes en retard, plus que ce qu’il reste de leur facture après un avoir : ce reste seulement', () => {
    const facture = { ...ANCIENNE, id: 'f', docNumber: 'F-1', docDate: '2026-06-01', paymentDelay: '2026-12-01', totalHT: undefined, lines: [{ id: 1, qty: 1, priceHT: 1000, totalHT: 1000 }] }
    const piece = (docNumber: string, totalHT: number, factureSubType: string) =>
      ({ ...facture, id: docNumber, docNumber, factureSubType, parentInvoiceNumber: 'F-1', paymentDelay: '2026-06-10', lines: [{ id: 1, qty: 1, priceHT: totalHT, totalHT }] })
    const { container } = ouvrir({ documents: [facture, piece('AV-1', -400, 'avoir'), piece('AC-1', 500, 'acompte'), piece('AC-2', 500, 'acompte')] })
    expect(indicateurs(container).slice(2)).toEqual(['À encaisser 600 € 1 facture ouverte', 'En retard 2 600 €'])
  })
})

describe('recherche, filtres et sélection', () => {
  const numeros = () => lignesDuTableau().map((cellules) => cellules[1]?.replace(/\d\d\/\d\d\/\d{4}.*/, ''))

  it('les nombres d’une rangée suivent la recherche et l’autre rangée', () => {
    ouvrir()
    expect(screen.getByRole('button', { name: 'Tous 6' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Payées 1' }))
    expect(numeros()).toEqual(['FACT-2026-002'])
    expect(screen.getByRole('button', { name: 'Acomptes 0' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Émises 3' }))
    expect(numeros()).toEqual(['FACT-2026-001', 'AC-2026-001', 'FACT-2025-009'])
    fireEvent.click(screen.getByRole('button', { name: 'Factures 2' }))
    fireEvent.change(screen.getByLabelText('Rechercher une facture'), { target: { value: 'réfection' } })
    expect(numeros()).toEqual(['FACT-2026-001'])
    expect(screen.getByRole('button', { name: 'Toutes 1' })).toBeInTheDocument()
  })

  it('avoirs à part des factures ; une facture remboursée compte avec les payées', () => {
    const avoir = { ...EMISE, id: 'av', docNumber: 'AV-1', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001' }
    ouvrir({ documents: [EMISE, avoir, { ...PAYEE, status: 'refunded' }, { ...PAYEE, id: 'p', docNumber: 'F-P' }] })
    const nombres = ['Factures 3', 'Avoirs 1', 'Émises 2', 'Payées 2'].map((name) => screen.queryByRole('button', { name }) !== null)
    expect(nombres).toEqual([true, true, true, true])
  })

  it('une ligne trouvée par ce qu’elle ne montre pas dit où', () => {
    ouvrir()
    fireEvent.change(screen.getByLabelText('Rechercher une facture'), { target: { value: 'carrelage' } })
    expect(lignesDuTableau()).toHaveLength(1)
    expect(lignesDuTableau()[0][1]).toMatch(/· trouvé dans /)
  })

  it('sélection gardée quand le filtre change, téléchargée seule, puis vidée', async () => {
    ouvrir()
    fireEvent.click(screen.getByLabelText('Sélectionner FACT-2026-002'))
    fireEvent.click(screen.getByLabelText('Sélectionner AC-2026-001'))
    fireEvent.click(screen.getByRole('button', { name: 'Payées 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger la sélection (2)' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0].slice(0, 2)).toEqual(['archive', ['AC-2026-001', 'FACT-2026-002']])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tout télécharger' })).toBeEnabled())
    expect(screen.getByLabelText('Sélectionner FACT-2026-002')).not.toBeChecked()
  })

  it('téléchargement incomplet : la sélection reste, pour recommencer', async () => {
    reponses.archive = { statut: 500, corps: null }
    ouvrir()
    fireEvent.click(screen.getByLabelText('Sélectionner FACT-2026-002'))
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger la sélection (1)' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Télécharger la sélection (1)' })).toBeEnabled())
  })

  it('« Tout sélectionner » prend les lignes affichées, « Désélectionner » les rend', () => {
    ouvrir()
    fireEvent.click(screen.getByLabelText('Tout sélectionner'))
    expect(screen.getByRole('button', { name: 'Télécharger la sélection (6)' })).toBeInTheDocument()
    expect(screen.getAllByRole('row').filter((ligne) => ligne.classList.contains('sel'))).toHaveLength(6)
    fireEvent.click(screen.getByLabelText('Sélectionner FACT-2026-001'))
    expect(screen.getByLabelText('Tout sélectionner')).toBePartiallyChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Désélectionner' }))
    expect(screen.getByLabelText('Tout sélectionner')).not.toBeChecked()
  })

  it('« Tout télécharger » : les factures affichées seulement, au modèle de la société', async () => {
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Payées 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois).toEqual([['archive', ['FACT-2026-002'], expect.objectContaining({ useBtpDesign: true }), 'Factures_2026-06-15']])
  })
})

describe('boutons d’une ligne', () => {
  const boutons = (ligne: string) => ligneDe(ligne).getAllByRole('button').map((bouton) => `${bouton.title}${(bouton as HTMLButtonElement).disabled ? ' (grisé)' : ''}`)

  it('selon l’état : un brouillon se supprime, une facture émise s’annule et ne se modifie pas', () => {
    ouvrir()
    expect(boutons('Client Brouillon')).toEqual(['Envoyer par e-mail (grisé)', 'Télécharger', 'Supprimer'])
    expect(boutons('FACT-2026-003')).toEqual(['Marquer comme envoyée', 'Envoyer par e-mail', 'Télécharger', 'Supprimer'])
    expect(boutons('FACT-2026-001')).toEqual(['Envoyer par e-mail', 'Télécharger', 'Marquer comme payée', 'Annuler', 'Acompte', 'Avoir'])
    expect(boutons('AC-2026-001')).toEqual(['Envoyer par e-mail', 'Télécharger', 'Marquer comme payée', 'Annuler', 'Avoir'])
    expect(boutons('FACT-2026-002')).toEqual(['Envoyer par e-mail', 'Télécharger', 'Date du paiement', 'Annuler', 'Avoir'])
  })

  it('un seul avoir par facture : le bouton dit lequel existe', () => {
    const avoir = { ...EMISE, id: 'av', docNumber: 'AV-7', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001' }
    ouvrir({ documents: [EMISE, PAYEE, avoir, { ...avoir, id: 'br', docNumber: '', status: 'brouillon', parentInvoiceNumber: 'FACT-2026-002' }] })
    expect(boutons('FACT-2026-001')).toContain("L'avoir AV-7 existe déjà (grisé)")
    expect(boutons('FACT-2026-002')).toContain('Un avoir existe déjà en brouillon (grisé)')
    expect(boutons('AV-7')).toEqual(['Envoyer par e-mail', 'Télécharger', 'Annuler'])
  })

  it('pas d’acompte sur une facture à zéro ni sur une situation', () => {
    ouvrir({ documents: [{ ...ANCIENNE, docNumber: 'F-0', lines: [] }, { ...ANCIENNE, id: 's', docNumber: 'F-S', factureSubType: 'situation' }] })
    expect(boutons('F-0')).not.toContain('Acompte')
    expect(boutons('F-S')).not.toContain('Acompte')
  })

  it('facture de solde créée d’un devis : dite « Solde », elle se paie aussi par acompte', () => {
    ouvrir({ documents: [{ ...EMISE, factureSubType: 'standard', docTitle: 'Facture de solde — Réfection du hall' }] })
    expect(lignesDuTableau()[0].slice(2, 4)).toEqual(['Client ExempleRéfection du hall', 'Solde'])
    expect(boutons('FACT-2026-001')).toContain('Acompte')
  })

  it('émise sans numéro : ni acompte ni avoir, ils n’auraient rien à citer', () => {
    ouvrir({ documents: [{ ...EMISE, docNumber: '' }] })
    expect(boutons('Réfection du hall')).toEqual(['Envoyer par e-mail (grisé)', 'Télécharger', 'Marquer comme payée', 'Annuler'])
  })

  it('la ligne d’un brouillon ouvre l’éditeur, celle d’une facture émise aussi, où elle se lit', () => {
    ouvrir()
    fireEvent.click(screen.getByText('Client Brouillon'))
    expect(envois).toEqual([['éditeur', BROUILLON]])
    fireEvent.click(screen.getByText('Réfection du hall'))
    expect(envois).toEqual([['éditeur', BROUILLON], ['éditeur', EMISE]])
  })

  it('second clic d’un double clic : il n’ouvre rien', () => {
    ouvrir()
    fireEvent.click(screen.getByText('Client Brouillon'), { detail: 2 })
    expect(envois).toEqual([])
  })

  it('télécharger : le PDF de la société', async () => {
    ouvrir()
    cliquer('FACT-2026-002', 'Télécharger')
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois).toEqual([['pdf', 'FACT-2026-002', {
      artisan: { id: SOCIETE.id, company_name: SOCIETE.company_name, logo_url: 'logo.png', rm: null, rc_pro: null }, locale: 'fr', useBtpDesign: true,
    }]])
  })

  it('« Marquer comme envoyée » : la liste et le navigateur seulement', () => {
    const { page } = ouvrir()
    cliquer('FACT-2026-003', 'Marquer comme envoyée')
    expect(envois).toEqual([])
    expect(parDocument(page.liste, NUMEROTEE)).toEqual({ ...NUMEROTEE, status: 'envoye', sentAt: new Date().toISOString() })
  })

  it('e-mail : le message du logiciel, dans la langue de la société', () => {
    ouvrir({ fiche: { ...SOCIETE, language: 'pt' } })
    cliquer('FACT-2026-002', 'Envoyer par e-mail')
    expect(envois).toEqual([['messagerie', 'mailto:client@exemple.test?subject=Faturas FACT-2026-002 — Bâtiment Exemple&body=Olá Client Exemple,\n\nSegue em anexo a sua fatura N.ºFACT-2026-002 no valor de 500.00 € s/ IVA.\n\nCom os melhores cumprimentos,\nBâtiment Exemple\n0100000000']])
  })
})

describe('payer et dater', () => {
  const paiement = (doc: Doc, datePaiement: string) => ['requête', 'POST', '/api/pro/documents/etat', { action: 'marquer_payee', docType: 'facture', id: doc.id, datePaiement }, jeton]

  it('un acompte : le jour du poste, un seul envoi malgré le double clic', async () => {
    const { page } = ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    expect(fenetre().getByLabelText(/Payée le/)).toHaveValue(AUJOURDHUI)
    valider('Enregistrer'); valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE, AUJOURDHUI)])
    expect(parDocument(page.liste, ACOMPTE)).toEqual({ ...ACOMPTE, status: 'paid', paidAt: AUJOURDHUI })
  })

  it('date d’une facture payée : corrigée par le même envoi, inchangée elle n’envoie rien', async () => {
    ouvrir()
    cliquer('FACT-2026-002', 'Date du paiement')
    expect(fenetre().getByText("La date ne peut pas être postérieure à aujourd'hui.")).toBeInTheDocument()
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([])
    cliquer('FACT-2026-002', 'Date du paiement')
    saisir(/Payée le/, '2026-06-04')
    valider('Enregistrer')
    await waitFor(() => expect(envois).toEqual([paiement(PAYEE, '2026-06-04')]))
  })

  it('payée sans jour connu : champ vide, le logiciel le dit et n’enregistre pas une date inventée', () => {
    ouvrir(seule({ ...PAYEE, paidAt: undefined }))
    cliquer('FACT-2026-002', 'Date du paiement')
    expect(fenetre().getByLabelText(/Payée le/)).toHaveValue('')
    expect(fenetre().getByText(/pas été enregistrée|inconnue|indiquez/i)).toBeInTheDocument()
    valider('Enregistrer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Indiquez une date de paiement qui ne soit pas dans le futur.')
    expect(envois).toEqual([])
  })

  it('jour futur refusé, dit au clic', async () => {
    ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    saisir(/Payée le/, '2026-06-16')
    expect(fenetre().queryByRole('alert')).toBeNull()
    valider('Enregistrer')
    expect(fenetre().getByLabelText(/Payée le/)).toHaveAttribute('aria-invalid', 'true')
    await rienNePart()
  })

  it('par acomptes : ceux qui sont cochés, un par un, chacun avec son jour', async () => {
    ouvrir()
    cliquer('FACT-2026-001', 'Marquer comme payée')
    valider('Enregistrer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Cochez au moins un acompte payé.')
    fireEvent.click(fenetre().getByRole('checkbox', { name: /AC-2026-001/ }))
    saisir('Date du paiement de AC-2026-001', '')
    await validerEncore('Enregistrer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Indiquez une date de paiement valide pour AC-2026-001 (jamais dans le futur).')
    // L'autre onglet ne garde pas le refus de celui-ci.
    fireEvent.click(fenetre().getByRole('tab', { name: 'Facture finale' }))
    saisir(/Facture finale payée le/, '')
    expect(fenetre().queryByRole('alert')).toBeNull()
    fireEvent.click(fenetre().getByRole('tab', { name: 'Acomptes' }))
    saisir('Date du paiement de AC-2026-001', '2026-06-10')
    await validerEncore('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE, '2026-06-10')])
  })

  it('acomptes qui soldent la facture : elle passe payée le même jour', async () => {
    const solde = { ...ACOMPTE, acomptePourcentage: 100, lines: EMISE.lines, materialLines: EMISE.materialLines, customTables: EMISE.customTables }
    ouvrir({ documents: [EMISE, solde] })
    cliquer('FACT-2026-001', 'Marquer comme payée')
    fireEvent.click(fenetre().getByRole('checkbox', { name: /AC-2026-001/ }))
    const aussi = fenetre().getByRole('checkbox', { name: /La marquer aussi payée, le jour du dernier acompte \(15\/06\)/ })
    expect(aussi).toBeChecked()
    fireEvent.click(aussi)
    expect(aussi).not.toBeChecked()
    fireEvent.click(aussi)
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE, AUJOURDHUI), paiement(EMISE, AUJOURDHUI)])
  })

  it('case décochée : seul l’acompte est payé', async () => {
    const solde = { ...ACOMPTE, acomptePourcentage: 100, lines: EMISE.lines, materialLines: EMISE.materialLines, customTables: EMISE.customTables }
    ouvrir({ documents: [EMISE, solde] })
    cliquer('FACT-2026-001', 'Marquer comme payée')
    fireEvent.click(fenetre().getByRole('checkbox', { name: /AC-2026-001/ }))
    fireEvent.click(fenetre().getByRole('checkbox', { name: /La marquer aussi payée/ }))
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE, AUJOURDHUI)])
  })

  it('un acompte déjà payé ne se décoche pas ; la facture finale se paie seule', async () => {
    ouvrir({ documents: [EMISE, { ...ACOMPTE, status: 'paid', paidAt: '2026-06-03' }] })
    cliquer('FACT-2026-001', 'Marquer comme payée')
    expect(fenetre().getByRole('tab', { name: 'Facture finale' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(fenetre().getByRole('tab', { name: 'Acomptes' }))
    expect(fenetre().getByRole('checkbox', { name: /AC-2026-001/ })).toBeDisabled()
    fireEvent.click(fenetre().getByRole('tab', { name: 'Facture finale' }))
    valider('Enregistrer')
    await waitFor(() => expect(envois).toEqual([paiement(EMISE, AUJOURDHUI)]))
  })

  it('refus du serveur : la fenêtre reste ouverte avec sa saisie, la facture n’est pas payée', async () => {
    reponses['/api/pro/documents/etat'] = { statut: 409, corps: { error: 'facture_non_payable' } }
    const { page } = ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    saisir(/Payée le/, '2026-06-11')
    valider('Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(fenetre().getByRole('button', { name: 'Enregistrer' })).toBeEnabled())
    expect(fenetre().getByLabelText(/Payée le/)).toHaveValue('2026-06-11')
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })
})

describe('émettre un acompte', () => {
  const ouvrirAcompte = (ouverture?: Ouverture) => {
    const { page } = ouvrir(ouverture)
    cliquer('FACT-2026-001', 'Acompte')
    return page
  }
  const recapitulatif = () => [...screen.getByRole('dialog').querySelectorAll('.ft-rec > div')].map((e) => propre([...e.children].map((x) => x.textContent).join(' ')))

  it('récapitulatif hors taxes, après ce qui est déjà émis', () => {
    ouvrirAcompte()
    expect(recapitulatif()).toEqual(['Base facturée 1 500 € HT', 'Acomptes déjà émis (1) 600 € HT', 'Cet acompte 450 € HT', 'Solde restant 450 € HT'])
    expect(fenetre().queryByRole('status')).toBeNull()
    fireEvent.click(fenetre().getByRole('button', { name: '50 %' }))
    saisir(/Pourcentage/, '70')
    expect(recapitulatif()[3]).toBe('Solde restant -150 € HT')
    expect(fenetre().getByRole('status')).toHaveTextContent('Cet acompte dépasse le solde restant.')
  })

  it('émis une seule fois malgré le double clic : un numéro, un document, le même que l’écran actuel', async () => {
    const page = ouvrirAcompte()
    fireEvent.click(fenetre().getByRole('button', { name: '50 %' }))
    fireEvent.change(fenetre().getByLabelText(/Échéance/), { target: { value: '#autre' } })
    saisir(/Échéance à préciser/, ' À la signature ')
    valider("Émettre l'acompte"); valider("Émettre l'acompte")
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois.map(([quoi, , adresse, corps]) => [quoi, quoi === 'requête' && adresse, quoi === 'requête' && corps])).toEqual([
      ['requête', '/api/artisan-payment-info', null], ['requête', '/api/doc-number', { docType: 'acompte', year: 2026 }], ['synchro', false, false],
    ])
    expect(page.liste).toHaveLength(DOCUMENTS.length + 1)
    expect(page.liste[page.liste.length - 1]).toMatchObject({
      docNumber: NUMERO_TIRE, status: 'envoye', docTitle: 'Acompte n° 2 sur 2 (50 %) — Réfection du hall', factureSubType: 'acompte', acompteOrdre: 2, acompteTotal: 2,
      acomptePourcentage: 50, acompteDeFactureId: EMISE.id, parentInvoiceNumber: 'FACT-2026-001', companyAddress: '2 avenue Nouvelle', iban: 'IBAN-DU-JOUR',
      notes: 'Acompte de 50 % (n° 2 sur 2) sur la facture n° FACT-2026-001 du 01/06/2026. Échéance : À la signature.',
    })
  })

  it('une étape du devis remplit la fenêtre, même déjà émise ; rien ne part avant le bouton', async () => {
    const page = ouvrirAcompte()
    expect(fenetre().getByText('Échéancier de paiement du devis DEV-2026-001')).toBeInTheDocument()
    // La phrase du devis est libre : plus longue que la fenêtre, elle passe à la ligne.
    expect(fenetre().getByText('À la livraison', { selector: 'button span' })).toHaveStyle({ whiteSpace: 'normal' })
    saisir(/Sur \(total\)/, '9')
    fireEvent.click(fenetre().getByRole('button', { name: /40 %.*À la signature.*déjà émis/ }))
    expect(fenetre().getByLabelText(/N° de l'acompte/)).toHaveValue(1)
    fireEvent.click(fenetre().getByRole('button', { name: /60 %.*À la livraison/ }))
    expect(fenetre().getByLabelText(/Pourcentage/)).toHaveValue(60)
    expect(fenetre().getByLabelText(/Sur \(total\)/)).toHaveValue(2)
    expect(envois).toEqual([])
    valider("Émettre l'acompte")
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(page.liste.slice(-1)[0]).toMatchObject({ acompteOrdre: 2, acompteTotal: 2, acomptePourcentage: 60, notes: expect.stringContaining('À la livraison') })
  })

  it('société portugaise, écran français : échéance et document en portugais', async () => {
    const page = ouvrirAcompte({ fiche: { ...SOCIETE, language: 'pt' } })
    expect(within(fenetre().getByLabelText(/Échéance/)).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Na adjudicação', 'A 15 dias', 'A 30 dias', 'Na conclusão', 'No final dos trabalhos', 'Autre…',
    ])
    saisir(/Sur \(total\)/, '4')
    valider("Émettre l'acompte")
    await waitFor(() => expect(page.setSavedDocuments).toHaveBeenCalledTimes(1))
    expect(page.liste.slice(-1)[0]).toMatchObject({ docTitle: 'Adiantamento n.º 2 de 4 (30 %) — Réfection du hall', acompteOrdre: 2, acompteTotal: 4, notes: expect.stringContaining('Vencimento: Na adjudicação.') })
  })

  it.each([
    [/Pourcentage/, '0', 'Le pourcentage doit être compris entre 1 et 100.'], [/Pourcentage/, '101', 'Le pourcentage doit être compris entre 1 et 100.'],
    [/Sur \(total\)/, '1', "Vérifiez le n° de l'acompte et le total."], [/N° de l'acompte/, '1.5', "Vérifiez le n° de l'acompte et le total."],
  ])('%s = « %s » : refusé, dit au clic, rien ne part', async (champ, valeur, phrase) => {
    ouvrirAcompte()
    saisir(champ, valeur)
    valider("Émettre l'acompte")
    expect(fenetre().getByRole('alert')).toHaveTextContent(phrase)
    expect(fenetre().getByLabelText(champ)).toHaveAttribute('aria-invalid', 'true')
    await rienNePart()
  })

  it('un acompte en brouillon garde son rang mais n’est pas « déjà émis » ; un pourcentage refusé ne compte pour rien', () => {
    ouvrirAcompte({ documents: [EMISE, { ...ACOMPTE, status: 'brouillon', docNumber: '' }] })
    expect(fenetre().getByLabelText(/N° de l'acompte/)).toHaveValue(2)
    expect(recapitulatif()[1]).toBe('Acomptes déjà émis 0 € HT')
    saisir(/Pourcentage/, '150')
    expect(recapitulatif()[2]).toBe('Cet acompte 0 € HT')
  })

  it('« Autre » sans texte : refusé', async () => {
    ouvrirAcompte()
    fireEvent.change(fenetre().getByLabelText(/Échéance/), { target: { value: '#autre' } })
    valider("Émettre l'acompte")
    expect(fenetre().getByRole('alert')).toHaveTextContent("Indiquez l'échéance de l'acompte.")
    await rienNePart()
  })

  it('numéro refusé : rien n’est émis, la fenêtre garde la saisie', async () => {
    reponses['/api/doc-number'] = { statut: 409, corps: { error: 'refus' } }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const page = ouvrirAcompte()
    saisir(/Pourcentage/, '25')
    valider("Émettre l'acompte")
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(fenetre().getByRole('button', { name: "Émettre l'acompte" })).toBeEnabled())
    expect(fenetre().getByLabelText(/Pourcentage/)).toHaveValue(25)
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })
})

describe('préparer un avoir', () => {
  it('total : le brouillon négatif du logiciel remis à l’éditeur, rien d’envoyé', async () => {
    ouvrir()
    cliquer('FACT-2026-001', 'Avoir')
    valider("Préparer l'avoir")
    expect(fenetre().getByRole('alert')).toHaveTextContent("Indiquez le motif de l'annulation (5 caractères minimum).")
    saisir(/Motif de l'annulation/, '  Erreur de client  ')
    await validerEncore("Préparer l'avoir")
    expect(boite()).toBeNull()
    expect(envois).toHaveLength(1)
    expect(envois[0]).toEqual(['éditeur', expect.objectContaining({
      id: undefined, docNumber: '', status: 'brouillon', docTitle: 'AVOIR sur facture FACT-2026-001', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001',
      avoirMotif: 'Erreur de client', lines: [expect.objectContaining({ priceHT: -1000, totalHT: -1000 })],
    })])
  })

  it('partiel, aussi sur une facture payée', () => {
    ouvrir()
    cliquer('FACT-2026-002', 'Avoir')
    fireEvent.click(fenetre().getByRole('radio', { name: /Annulation partielle/ }))
    saisir(/Motif de l'annulation/, 'Erreur de client')
    valider("Préparer l'avoir")
    expect(envois).toEqual([['éditeur', expect.objectContaining({ docTitle: 'AVOIR sur facture FACT-2026-002 (annulation partielle)' })]])
  })
})

describe('annuler et supprimer', () => {
  const annuler = (motif: string) => {
    cliquer('FACT-2026-001', 'Annuler')
    saisir(/Motif/, motif)
    valider('Annuler')
  }

  it('annulation : numéro, motif et identifiant ; un seul envoi malgré le double clic', async () => {
    const { page } = ouvrir()
    annuler(' Erreur de client ')
    fireEvent.click(fenetre().getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([['requête', 'POST', '/api/document-cancel', { docType: 'facture', numero: 'FACT-2026-001', reason: 'Erreur de client', id: EMISE.id }, jeton]])
    expect(parDocument(page.liste, EMISE)).toEqual({ ...EMISE, status: 'annule' })
    expect(toast.success).toHaveBeenCalledWith('Facture FACT-2026-001 annulée')
  })

  it('motif trop court : dit au clic, rien ne part', async () => {
    ouvrir()
    annuler('   abc  ')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Le motif doit comporter entre 5 et 500 caractères.')
    await rienNePart()
  })

  it.each([
    ['refus', () => { reponses['/api/document-cancel'] = { statut: 409, corps: { error: 'Déjà annulée' } } }, 'Déjà annulée'],
    ['réseau coupé', () => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.stubGlobal('fetch', async () => { throw new TypeError('coupé') }) }, 'Erreur réseau'],
  ])('%s : la fenêtre reste ouverte avec le motif et la raison', async (_, preparer, raison) => {
    preparer()
    const { page } = ouvrir()
    annuler('Erreur de client')
    expect(await fenetre().findByRole('alert')).toHaveTextContent(raison)
    expect(fenetre().getByLabelText(/Motif/)).toHaveValue('Erreur de client')
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it('deux factures au même numéro : l’annulation est refusée avant toute fenêtre', () => {
    ouvrir({ documents: [EMISE, { ...EMISE, id: PAYEE.id, clientName: 'Autre client' }] })
    cliquer('Autre client', 'Annuler')
    expect(boite()).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('brouillon : supprimé après confirmation, en base et dans le navigateur', async () => {
    const { page } = ouvrir()
    cliquer('Client Brouillon', 'Supprimer')
    expect(fenetre().getByText('Supprimer le brouillon « Client Brouillon » ? Cette action est irréversible.')).toBeInTheDocument()
    expect(envois).toEqual([])
    valider('Supprimer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([['base', 'factures', { deleted_at: expect.any(String) }, ['eq', 'id', BROUILLON.id], ['eq', 'status', 'draft']]])
    expect(page.liste).toEqual(DOCUMENTS.filter((doc) => doc !== BROUILLON))
  })
})

describe('droits, lecture et documents abîmés', () => {
  it('lecture seule : télécharger, ou ouvrir l’éditeur en lecture, rien d’autre, même sur un brouillon', () => {
    ouvrir({ plus: { droits: ferme({ modules: ['factures'] }) } })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nouvelle facture' })).toBeNull()
    const actions = screen.getAllByRole('row').slice(1).flatMap((ligne) => within(ligne).getAllByRole('button').map((bouton) => bouton.title))
    expect(new Set(actions)).toEqual(new Set(['Télécharger']))
    fireEvent.click(screen.getByText('Client Brouillon'))
    expect(envois).toEqual([['éditeur', BROUILLON]])
  })

  it('écran fermé à ce compte : aucun chiffre, aucune ligne', () => {
    const { container } = ouvrir({ plus: { droits: ferme({ ecrans: ['factures'], modules: ['factures'] }) } })
    expect(indicateurs(container)[0]).toBe("Facturé — Pas d'accès")
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('base en échec sans copie : « Non chargé », jamais un faux zéro', () => {
    const { container } = ouvrir({ documents: [], plus: { lectureDocuments: 'en échec' } })
    expect(indicateurs(container)[2]).toBe('À encaisser — Non chargé')
    expect(screen.queryByText('Aucune facture trouvée')).toBeNull()
  })

  it('base en échec avec la copie du navigateur : la liste s’ouvre dessus', () => {
    ouvrir({ plus: { lectureDocuments: 'en échec' } })
    expect(lignesDuTableau()).toHaveLength(DOCUMENTS.length)
  })

  it('base en échec, brouillons seuls dans la copie : ils se voient', () => {
    ouvrir({ documents: [BROUILLON], plus: { lectureDocuments: 'en échec' } })
    expect(lignesDuTableau()).toHaveLength(1)
  })

  it('lecture en cours : rien n’est affirmé', () => {
    const { container } = ouvrir({ plus: { lectureDocuments: 'en cours' } })
    expect(indicateurs(container)).toEqual([])
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('lignes vides ou abîmées : les autres se lisent, et une action les laisse telles quelles', () => {
    const abimee = { ...PAYEE, id: 'x', docNumber: 12, clientName: null, docTitle: { fr: 'x' }, lines: 'abîmé' }
    const { page } = ouvrir({ documents: [null, abimee, NUMEROTEE] })
    expect(lignesDuTableau()).toHaveLength(2)
    cliquer('FACT-2026-003', 'Marquer comme envoyée')
    expect(page.liste).toEqual([abimee, { ...NUMEROTEE, status: 'envoye', sentAt: expect.any(String) }])
    expect(envois).toEqual([])
  })

  it('facture partie pendant qu’une fenêtre est ouverte : la fenêtre se ferme', () => {
    const { montrer } = ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => montrer(DOCUMENTS.filter((doc) => doc !== ACOMPTE)))
    expect(boite()).toBeNull()
  })
})

describe('société InvoiceXpress (faturas certifiées)', () => {
  const fiche = { ...SOCIETE, id: VITFIX_SOCIETE_PROFIL_ID }

  it('aucun « Acompte » sur une facture : elle porte déjà tout le montant', () => {
    ouvrir()
    expect(ligneDe('FACT-2026-001').queryByTitle('Acompte')).toBeInTheDocument()
    cleanup()
    ouvrir({ fiche })
    expect(ligneDe('FACT-2026-001').queryByTitle('Acompte')).toBeNull()
  })

  it('supprimer un brouillon à l’émission non confirmée : l’avertissement', () => {
    ouvrir({ fiche, documents: [{ ...BROUILLON, emissaoInvoiceXpressPendente: 'origine' }] })
    cliquer('Client Brouillon', 'Supprimer')
    expect(fenetre().getByRole('alert')).toHaveTextContent('peut être émise deux fois')
  })
})
