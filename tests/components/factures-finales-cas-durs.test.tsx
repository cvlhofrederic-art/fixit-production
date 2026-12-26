/**
 * Écran Factures du design final quand les choses se passent mal : double clic, Entrée tenue, serveur qui refuse ou se
 * tait, navigateur qui n'enregistre plus, documents en double ou abîmés, compte invité. Rien ne doit partir deux fois ni
 * s'afficher fait sans l'être. Les gestes ordinaires sont dans factures-finales.test.tsx. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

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
import FacturesFinal from '@/components/dashboard/final/factures/FacturesFinal'
import { ferme, propre } from '../helpers/ecran-final'
import {
  ACOMPTE, ANCIENNE, AUJOURDHUI, BROUILLON, DOCUMENTS, EMISE, envois, NUMEROTEE, PAYEE, preparerLeReleve, reponses, SOCIETE, type Doc,
} from '../helpers/factures-envois'
import {
  attendre, boite, cliquer, fenetre, jeton, ligneDe, ouvrir, parDocument, repondre, retenue, rienNePart, saisir, seule, valider, validerEncore,
} from '../helpers/factures-finales'

const PORTUGAISE = { ...SOCIETE, language: 'pt' }
const INVITE = { ...SOCIETE, fiche_societe_id: 'fiche-societe' }
const paiement = (doc: Doc, datePaiement = AUJOURDHUI) => ['requête', 'POST', '/api/pro/documents/etat', { action: 'marquer_payee', docType: 'facture', id: doc.id, datePaiement }, jeton]

beforeEach(() => { preparerLeReleve(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('double clic et touche tenue', () => {
  it('« Marquer comme envoyée » laisse sa place à « E-mail » : le second clic n’ouvre aucun message', () => {
    ouvrir({ suivre: true })
    fireEvent.click(ligneDe('FACT-2026-003').getAllByRole('button')[0], { detail: 1 })
    const suivant = ligneDe('FACT-2026-003').getAllByRole('button')[0]
    expect(suivant).toHaveAttribute('title', 'Envoyer par e-mail')
    fireEvent.click(suivant, { detail: 2 })
    expect(envois).toEqual([])
  })

  it('e-mail : un seul message par double clic, et par touche Entrée tenue', () => {
    ouvrir()
    const bouton = ligneDe('FACT-2026-001').getByTitle('Envoyer par e-mail')
    fireEvent.click(bouton, { detail: 1 })
    fireEvent.click(bouton, { detail: 2 })
    expect(envois).toHaveLength(1)
    // Faux : le navigateur ne rejoue pas le clic. L'appui lui-même passe.
    expect(fireEvent.keyDown(bouton, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(bouton, { key: 'Enter' })).toBe(true)
  })

  it('avoir : un double clic n’ouvre qu’un éditeur, et un avoir en brouillon ferme le bouton', () => {
    const { montrer } = ouvrir()
    cliquer('FACT-2026-001', 'Avoir')
    saisir(/Motif/, 'Erreur de client')
    const bouton = fenetre().getByRole('button', { name: "Préparer l'avoir" })
    fireEvent.click(bouton); fireEvent.click(bouton)
    expect(envois.map(([quoi]) => quoi)).toEqual(['éditeur'])
    montrer([...DOCUMENTS, { ...EMISE, id: 'avoir', docNumber: '', status: 'brouillon', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001' }])
    expect(ligneDe('FACT-2026-001').getByTitle('Un avoir existe déjà en brouillon')).toBeDisabled()
  })
})

describe('pendant l’envoi', () => {
  it('la fenêtre ne se ferme ni par Échap, ni par le voile, ni par la croix : aucune autre facture ne s’ouvre dessus', async () => {
    const { reponse, lacher } = retenue()
    repondre(reponse)
    ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(envois).toHaveLength(1))
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(document.querySelector('.dlg-wrap') as HTMLElement)
    expect(fenetre().getByRole('button', { name: 'Fermer' })).toBeDisabled()
    valider('Enregistrer')
    fireEvent.submit(document.querySelector('form.dlg') as HTMLElement)
    expect(boite()).toBeInTheDocument()
    await lacher()
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE)])
  })

  it('facture retirée de la liste avant la réponse : elle ne ferme pas la fenêtre ouverte entre-temps sur une autre', async () => {
    const { reponse, lacher } = retenue()
    repondre(reponse)
    const { montrer } = ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(envois).toHaveLength(1))
    act(() => montrer(DOCUMENTS.filter((doc) => doc !== ACOMPTE)))
    cliquer('FACT-2026-002', 'Date du paiement')
    saisir(/Payée le/, '2026-06-02')
    await lacher()
    await attendre()
    expect(fenetre().getByLabelText(/Payée le/)).toHaveValue('2026-06-02')
  })
})

describe('le serveur refuse ou ne répond pas', () => {
  const second = { ...ACOMPTE, id: PAYEE.id, docNumber: 'AC-2026-002', acompteOrdre: 2 }
  const cocher = (numero: string) => fireEvent.click(fenetre().getByRole('checkbox', { name: new RegExp(numero) }))

  it('paiements à la suite : arrêt au premier échec, ce qui a réussi reste payé et ne repart pas', async () => {
    repondre({ statut: 200, corps: {} }, { statut: 500, corps: { error: 'panne' } })
    const { page } = ouvrir({ documents: [EMISE, ACOMPTE, second], suivre: true })
    cliquer('FACT-2026-001', 'Marquer comme payée')
    cocher('AC-2026-001'); cocher('AC-2026-002')
    valider('Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(page.liste.map(({ docNumber, status }) => [docNumber, status])).toEqual([['FACT-2026-001', 'pending'], ['AC-2026-001', 'paid'], ['AC-2026-002', 'pending']])
    await validerEncore('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([paiement(ACOMPTE), paiement(second), paiement(second)])
  })

  it.each([
    ['403', () => repondre({ statut: 403, corps: { error: 'Refusé', code: 'role_insuffisant' } })],
    ['réseau coupé', () => repondre(async () => { throw new TypeError('coupé') })],
    ['réponse illisible', () => repondre(async () => new Response('<html>', { status: 502 }))],
  ])('paiement, %s : rien n’est affiché payé, la saisie reste', async (_, preparer) => {
    preparer()
    const { page } = ouvrir()
    cliquer('AC-2026-001', 'Marquer comme payée')
    saisir(/Payée le/, '2026-06-11')
    valider('Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(fenetre().getByLabelText(/Payée le/)).toHaveValue('2026-06-11')
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(page.stockage().documents).toContainEqual(ACOMPTE)
  })

  it('refus de la suppression chez un salarié invité : le brouillon revient, avec un message', async () => {
    reponses['/api/pro/documents/etat'] = { statut: 409, corps: { error: 'émis', code: 'brouillon_deja_emis' } }
    const { page } = ouvrir({ fiche: INVITE, suivre: true })
    cliquer('Client Brouillon', 'Supprimer')
    valider('Supprimer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(envois).toEqual([['requête', 'POST', '/api/pro/documents/etat', { action: 'supprimer_brouillon', docType: 'facture', id: BROUILLON.id }, jeton]])
    expect(parDocument(page.liste, BROUILLON)).toEqual(BROUILLON)
    expect(parDocument(page.stockage().brouillons, BROUILLON)).toEqual(BROUILLON)
  })
})

describe('compte invité et documents en double', () => {
  it('salarié invité : payer et annuler partent comme pour le gérant', async () => {
    ouvrir({ fiche: INVITE })
    cliquer('AC-2026-001', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    cliquer('FACT-2026-001', 'Annuler')
    saisir(/Motif/, 'Erreur de client')
    valider('Annuler')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([
      paiement(ACOMPTE), ['requête', 'POST', '/api/document-cancel', { docType: 'facture', numero: 'FACT-2026-001', reason: 'Erreur de client', id: EMISE.id }, jeton],
    ])
  })

  it('sans identifiant de base : par son numéro chez le gérant, refusé et dit chez un invité', async () => {
    ouvrir({ fiche: INVITE })
    cliquer('FACT-2025-009', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith("Impossible d'enregistrer « payée » pour FACT-2025-009 : rouvrez-le depuis la liste."))
    expect(boite()).toBeInTheDocument()
    expect(envois).toEqual([])
    cleanup()
    const { page } = ouvrir()
    cliquer('FACT-2025-009', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois).toEqual([['base', 'factures', { status: 'paid' }, ['eq', 'numero', 'FACT-2025-009']]])
    expect(parDocument(page.liste, ANCIENNE)).toEqual({ ...ANCIENNE, status: 'paid', paidAt: AUJOURDHUI })
  })

  it('deux factures au même numéro : payer, noter l’envoi et supprimer ne touchent que la bonne', async () => {
    const jumelle = { ...NUMEROTEE, id: BROUILLON.id, clientName: 'Autre client' }
    const payees = { ...ACOMPTE, id: PAYEE.id, clientName: 'Client jumeau' }
    const { page } = ouvrir({ documents: [NUMEROTEE, jumelle, ACOMPTE, payees], suivre: true })
    cliquer('Client jumeau', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    cliquer('Autre client', 'Marquer comme envoyée')
    expect(page.liste.map(({ status }) => status)).toEqual(['brouillon', 'envoye', 'pending', 'paid'])
    expect(envois).toEqual([paiement(payees)])
    cliquer('FACT-2026-003', 'Supprimer')
    valider('Supprimer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(page.liste.map(({ id }) => id)).toEqual([jumelle.id, ACOMPTE.id, payees.id])
    expect(page.stockage().brouillons.map(({ id }) => id)).toEqual([jumelle.id])
  })

  it('numéro provisoire « BR-… » sur une facture émise en base : elle s’annule avec un motif, elle ne se supprime pas', () => {
    const provisoire = { ...EMISE, docNumber: 'BR-2026-4', clientName: 'Client provisoire' }
    ouvrir(seule(provisoire))
    cliquer('Client provisoire', 'Annuler')
    expect(fenetre().getByLabelText(/Motif/)).toBeInTheDocument()
    cleanup()
    ouvrir(seule({ ...provisoire, status: 'envoye' }))
    expect(ligneDe('Client provisoire').getByTitle('Supprimer')).toBeInTheDocument()
  })
})

describe('le navigateur n’enregistre pas', () => {
  const PHRASE = {
    fr: "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : rien n'a été modifié.",
    pt: 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): nada foi alterado.',
  } as const
  const cleDes = { documents: `fixit_documents_${SOCIETE.id}`, brouillons: `fixit_drafts_${SOCIETE.id}` }
  const contenu = () => Object.values(cleDes).map((cle) => localStorage.getItem(cle))
  const plein = (seulement?: string) => {
    const ecrire = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, cle: string, valeur: string) {
      // Remettre l'ancienne valeur ne prend pas plus de place : le navigateur l'accepte.
      if ((seulement === undefined || cle === seulement) && valeur !== avant.get(cle)) throw new DOMException('plein', 'QuotaExceededError')
      ecrire.call(this, cle, valeur)
    })
  }
  const avant = new Map<string, string | null>()
  const pannes = {
    'stockage plein': () => plein(),
    'plein pour la seconde écriture': () => plein(cleDes.brouillons),
    'copie illisible': () => { localStorage.setItem(cleDes.brouillons, '{abîmé'); avant.set(cleDes.brouillons, '{abîmé') },
  }
  type Panne = keyof typeof pannes
  const ouvrirEnPanne = (panne: Panne, locale: 'fr' | 'pt' = 'fr') => {
    ecran.locale = locale
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ouverte = ouvrir()
    for (const cle of Object.values(cleDes)) avant.set(cle, localStorage.getItem(cle))
    pannes[panne]()
    const debut = contenu()
    return { ...ouverte, inchange: () => { expect(contenu()).toEqual(debut); expect(ouverte.page.liste).toEqual(DOCUMENTS) } }
  }

  it.each(Object.keys(pannes) as Panne[])('« Marquer comme envoyée », %s : dit, rien n’est affiché envoyé ni à moitié écrit', (panne) => {
    const { inchange } = ouvrirEnPanne(panne)
    cliquer('FACT-2026-003', 'Marquer comme envoyée')
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(PHRASE.fr)
    inchange()
  })

  it('e-mail d’un brouillon numéroté, en portugais : le message s’ouvre, l’envoi non noté est dit', () => {
    const { inchange } = ouvrirEnPanne('stockage plein', 'pt')
    cliquer('FACT-2026-003', 'Enviar por e-mail')
    expect(envois.map(([quoi]) => quoi)).toEqual(['messagerie'])
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(PHRASE.pt)
    inchange()
  })

  it.each(Object.keys(pannes) as Panne[])('suppression d’un brouillon, %s : la fenêtre reste et le dit, rien ne part vers la base', async (panne) => {
    const { inchange } = ouvrirEnPanne(panne)
    cliquer('Client Brouillon', 'Supprimer')
    valider('Supprimer')
    expect(await fenetre().findByRole('alert')).toHaveTextContent(PHRASE.fr)
    await rienNePart()
    inchange()
  })

  it('annulation écrite en base, copie du navigateur non : la facture s’affiche annulée, sans faux message d’échec', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { page } = ouvrirEnPanne('stockage plein')
    cliquer('FACT-2026-001', 'Annuler')
    saisir(/Motif/, 'Erreur de client')
    valider('Annuler')
    await waitFor(() => expect(boite()).toBeNull())
    expect(page.liste).toEqual(DOCUMENTS.map((doc) => (doc === EMISE ? { ...EMISE, status: 'annule' } : doc)))
  })

  it('paiement écrit en base, copie du navigateur non : la facture s’affiche payée', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { page } = ouvrirEnPanne('stockage plein')
    cliquer('AC-2026-001', 'Marquer comme payée')
    valider('Enregistrer')
    await waitFor(() => expect(boite()).toBeNull())
    expect(parDocument(page.liste, ACOMPTE)).toEqual({ ...ACOMPTE, status: 'paid', paidAt: AUJOURDHUI })
  })

  it('acompte sans place pour l’enregistrer : aucun numéro tiré, la saisie reste', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { page } = ouvrirEnPanne('stockage plein')
    cliquer('FACT-2026-001', 'Acompte')
    saisir(/Pourcentage/, '25')
    valider("Émettre l'acompte")
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(envois.map(([, , adresse]) => adresse)).not.toContain('/api/doc-number')
    expect(fenetre().getByLabelText(/Pourcentage/)).toHaveValue(25)
    expect(page.liste).toEqual(DOCUMENTS)
  })
})

describe('e-mail d’un client sans adresse', () => {
  it.each([
    ['fr', undefined, 'Envoyer par e-mail'], ['fr', '  ', 'Envoyer par e-mail'], ['pt', '', 'Enviar por e-mail'], ['pt', { ancien: 'format' }, 'Enviar por e-mail'],
  ] as const)('%s, adresse « %s » : le message s’ouvre sans destinataire, le brouillon numéroté n’est pas « envoyé »', (locale, clientEmail, titre) => {
    ecran.locale = locale
    const { page } = ouvrir(seule({ ...NUMEROTEE, clientEmail }))
    cliquer('FACT-2026-003', titre)
    expect(envois).toEqual([['messagerie', expect.stringMatching(/^mailto:\?subject=/)]])
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
    expect(page.stockage().brouillons[0]).toMatchObject({ status: 'brouillon' })
    expect(page.stockage().brouillons[0]).not.toHaveProperty('sentAt')
  })

  it('avec une adresse : l’envoi se note, comme dans l’écran actuel', () => {
    const { page } = ouvrir()
    cliquer('FACT-2026-003', 'Envoyer par e-mail')
    expect(parDocument(page.liste, NUMEROTEE)).toEqual({ ...NUMEROTEE, status: 'envoye', sentAt: new Date().toISOString() })
  })
})

describe('acompte : ce que la fenêtre annonce est ce qui est émis', () => {
  const recapitulatif = () => [...screen.getByRole('dialog').querySelectorAll('.ft-rec b')].map((montant) => propre(montant.textContent))

  it('pourcentage à trois décimales : même montant que les lignes du document', async () => {
    const { page } = ouvrir(seule({ ...EMISE, materialLines: [], customTables: [], lines: [{ ...(EMISE.lines as Doc[])[0], priceHT: 98765.43, totalHT: 98765.43 }] }))
    cliquer('FACT-2026-001', 'Acompte')
    saisir(/Pourcentage/, '12.345')
    // 12,35 % de 98 765,43, et non 12,345 %.
    expect(recapitulatif()[2]).toBe('12 197,53 € HT')
    valider("Émettre l'acompte")
    await waitFor(() => expect(boite()).toBeNull())
    const emis = page.liste.slice(-1)[0] as Doc & { lines: { totalHT: number }[] }
    expect(emis.lines.map(({ totalHT }) => totalHT)).toEqual([12197.53])
    expect(emis.acomptePourcentage).toBe(12.35)
  })

  it('« Sur (total) » en français, « De (total) » en portugais', () => {
    ouvrir()
    cliquer('FACT-2026-001', 'Acompte')
    expect(fenetre().getByLabelText(/^Sur \(total\)/)).toBeInTheDocument()
    cleanup()
    ecran.locale = 'pt'
    ouvrir({ fiche: PORTUGAISE })
    cliquer('FACT-2026-001', 'Adiantamento')
    expect(fenetre().getByLabelText(/^De \(total\)/)).toBeInTheDocument()
  })

  it('en portugais, les étapes que le devis enregistre en français se lisent en portugais, une fois chacune', async () => {
    ecran.locale = 'pt'
    const { page } = ouvrir({ fiche: PORTUGAISE })
    cliquer('FACT-2026-001', 'Adiantamento')
    expect(within(fenetre().getByLabelText(/Vencimento/)).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Na adjudicação', 'A 15 dias', 'A 30 dias', 'Na conclusão', 'No final dos trabalhos', 'Outro…',
    ])
    expect(document.querySelector('.dlg-b')?.textContent).not.toMatch(/signature|livraison/)
    fireEvent.click(fenetre().getByRole('button', { name: /60 %.*No final dos trabalhos/ }))
    expect(fenetre().getByLabelText(/Vencimento/)).toHaveDisplayValue('No final dos trabalhos')
    valider('Emitir o adiantamento')
    await waitFor(() => expect(boite()).toBeNull())
    expect(page.liste.slice(-1)[0]).toMatchObject({
      acomptePourcentage: 60, notes: 'Adiantamento de 60 % (n.º 2 de 2) por conta da fatura n.º FACT-2026-001 de 01/06/2026. Vencimento: No final dos trabalhos.',
    })
  })

  it('échéancier abîmé : la fenêtre s’ouvre, les étapes lisibles restent', () => {
    ouvrir(seule({ ...EMISE, acomptes: [{ ordre: 1, pourcentage: 40, declencheur: { fr: 'x' }, label: 12 }, { ordre: 2, pourcentage: '60', declencheur: 'À la livraison' }] }))
    cliquer('FACT-2026-001', 'Acompte')
    expect(fenetre().getByRole('button', { name: /40 %.*Acompte 1/ })).toBeInTheDocument()
    expect(fenetre().getByRole('button', { name: /60 %.*À la livraison/ })).toBeInTheDocument()
  })

  it('acompte passé « envoyé » sans numéro : un brouillon, pas un acompte déjà émis', () => {
    ouvrir({ documents: [EMISE, { ...ACOMPTE, status: 'envoye', docNumber: '' }] })
    cliquer('FACT-2026-001', 'Acompte')
    expect(recapitulatif().slice(1)).toEqual(['0 € HT', '450 € HT', '1 050 € HT'])
  })
})

describe('un seul acompte et un seul numéro', () => {
  const EMETTRE = "Émettre l'acompte"
  const numerosTires = () => envois.filter(([, , adresse]) => adresse === '/api/doc-number')
  const emis = () => envois.filter(([quoi]) => quoi === 'synchro').map(([, , doc]) => doc as Doc)

  it('écran quitté puis rouvert pendant l’envoi : le second essai est refusé, le premier acompte arrive dans la liste', async () => {
    const numero = retenue({ number: 'AC-7' })
    repondre({ statut: 200, corps: {} }, numero.reponse)
    const { page, props, unmount } = ouvrir()
    cliquer('FACT-2026-001', 'Acompte')
    valider(EMETTRE)
    await waitFor(() => expect(numerosTires()).toHaveLength(1))
    unmount()
    render(<FacturesFinal {...props} />)
    cliquer('FACT-2026-001', 'Acompte')
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Un document est déjà en cours d'émission. Réessayez dans un instant."))
    expect(boite()).not.toBeNull()
    await numero.lacher()
    await waitFor(() => expect(emis()).toHaveLength(1))
    expect(numerosTires()).toHaveLength(1)
    expect(page.liste.filter(({ docNumber }) => docNumber === 'AC-7')).toHaveLength(1)
  })

  it.each([
    ['fr', 'Acompte', "Émettre l'acompte", 'sur cette facture dans une autre fenêtre (AC-8)'],
    ['pt', 'Adiantamento', 'Emitir o adiantamento', 'sobre esta fatura noutra janela (AC-8)'],
  ] as const)('acompte émis dans un autre onglet, %s : aucun numéro tiré, la liste le reprend et c’est dit', async (locale, acompte, emettre, message) => {
    ecran.locale = locale
    const { page } = ouvrir({ suivre: true })
    localStorage.setItem(`fixit_documents_${SOCIETE.id}`, JSON.stringify([...page.stockage().documents, { ...ACOMPTE, id: 'ailleurs', docNumber: 'AC-8', acompteOrdre: 2 }]))
    cliquer('FACT-2026-001', acompte)
    valider(emettre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(message)))
    expect(envois).toEqual([])
    expect(page.liste.filter(({ docNumber }) => docNumber === 'AC-8')).toHaveLength(1)
  })
})

describe('deux anciennes factures au même numéro, sans identifiant de base', () => {
  const UNE: Doc = { ...ANCIENNE, id: '1700000000001' }
  const DEUX: Doc = { ...ANCIENNE, id: '1700000000002', clientName: 'Autre client', lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'u', priceHT: 200, tvaRate: 20, totalHT: 200 }] }

  it('« Acompte » porte sur la facture cliquée, pas sur la première', async () => {
    ouvrir({ documents: [UNE, DEUX] })
    cliquer('Autre client', 'Acompte')
    valider("Émettre l'acompte")
    await waitFor(() => expect(boite()).toBeNull())
    expect(envois.filter(([quoi]) => quoi === 'synchro').map(([, , doc]) => doc)).toEqual([expect.objectContaining({ clientName: 'Autre client' })])
  })

  it('cocher l’une ne coche pas l’autre', () => {
    ouvrir({ documents: [UNE, DEUX] })
    fireEvent.click(ligneDe('Autre client').getByRole('checkbox'))
    expect(ligneDe('Client Exemple').getByRole('checkbox')).not.toBeChecked()
  })
})

describe('avoir', () => {
  it('préparation en échec : la fenêtre reste ouverte avec le motif et le dit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    ouvrir({ plus: { ouvrirEditeur: () => { throw new Error('document illisible') } } })
    cliquer('FACT-2026-001', 'Avoir')
    saisir(/Motif/, 'Erreur de client')
    valider("Préparer l'avoir")
    expect(await fenetre().findByRole('alert')).toHaveTextContent('Une erreur est survenue. Réessayez.')
    expect(fenetre().getByLabelText(/Motif/)).toHaveValue('Erreur de client')
  })

  it('sur une facture payée : toutes ses lignes en négatif, aucun numéro, aucune requête', () => {
    const payee = { ...EMISE, status: 'paid', paidAt: '2026-06-05' }
    ouvrir(seule(payee))
    cliquer('FACT-2026-001', 'Avoir')
    saisir(/Motif/, 'Erreur de client')
    valider("Préparer l'avoir")
    const [[quoi, avoir]] = envois as [string, Doc & Record<'lines' | 'materialLines' | 'customTables', { totalHT: number; lines: { totalHT: number }[] }[]>][]
    expect(envois).toHaveLength(1)
    expect(quoi).toBe('éditeur')
    expect([avoir.lines[0].totalHT, avoir.materialLines[0].totalHT, avoir.customTables[0].lines[0].totalHT]).toEqual([-1000, -300, -200])
    expect(avoir).toMatchObject({ docNumber: '', status: 'brouillon' })
  })
})

describe('compte en lecture seule', () => {
  it('au clavier non plus, rien ne s’envoie : Entrée sur une ligne ouvre l’éditeur, qui se lit', async () => {
    const { page } = ouvrir({ plus: { droits: ferme({ modules: ['factures'] }) } })
    for (const ligne of screen.getAllByRole('row').slice(1)) {
      fireEvent.keyDown(ligne, { key: 'Enter' })
      fireEvent.keyDown(within(ligne).getByRole('button'), { key: 'Enter' })
    }
    await attendre()
    expect(new Set(envois.map(([quoi]) => quoi))).toEqual(new Set(['éditeur']))
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })
})
