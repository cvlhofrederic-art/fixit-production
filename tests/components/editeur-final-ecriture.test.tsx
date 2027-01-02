/**
 * Ce que l'éditeur du design final écrit, et ce qu'il n'écrit pas : brouillon neuf émis dans un autre onglet, devis envoyé
 * dont la réponse arrive pendant qu'on le corrige, stockage plein, document ouvert puis refermé, saisie pendant la
 * validation, écran quitté par le menu. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/components/dashboard/final/editeur/sections/Sections', async () => ({ Sections: (await import('../helpers/sonde-editeur')).SectionsDeSonde }))

import { toast } from 'sonner'
import { quitterLEcran } from '@/components/dashboard/final/commun/sortieGardee'
import { ENVOYE, SANS_NUMERO } from '../helpers/devis-envois'
import { arreterLesMinuteurs, attendre, cadre, cliquer, faire, ouvrir } from '../helpers/editeur-final'
import { BROUILLON, EMISE as FACTURE_EMISE, envois, preparerLeReleve, SOCIETE, type Doc } from '../helpers/factures-envois'
import { lire } from '../helpers/stockage-documents'

const VALIDER = /^Valider et enregistrer/
const pret = { ...SANS_NUMERO, clientType: 'particulier' }
const numero = { demandes: 0, repondre: (_reponse: Response) => {} }

beforeEach(() => {
  preparerLeReleve()
  arreterLesMinuteurs()
  vi.clearAllMocks()
  ecran.locale = 'fr'
  numero.demandes = 0
  vi.stubGlobal('fetch', vi.fn((adresse: unknown) => {
    if (!String(adresse).includes('/api/doc-number')) return Promise.resolve(Response.json({}))
    numero.demandes += 1
    return new Promise<Response>((resoudre) => { numero.repondre = resoudre })
  }))
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState({}, '') })

/** Ce qu'une autre fenêtre du même navigateur vient d'écrire. */
const autreFenetre = (doc: Doc) => {
  localStorage.setItem(`fixit_documents_${SOCIETE.id}`, JSON.stringify([doc]))
  localStorage.setItem(`fixit_drafts_${SOCIETE.id}`, '[]')
}
const synchros = () => envois.filter(([genre]) => genre !== 'requête').length

it('document neuf : un ancien devis envoyé, sans identifiant lui non plus, n’est pas le sien', async () => {
  const { id: _id, ...ancien } = ENVOYE
  ouvrir({ documents: [ancien] })
  await faire((ed) => ed.setDocTitle('Nouveau'))
  expect(cadre().lecture).toBe(false)
  expect(cadre().ed.docTitle).toBe('Nouveau')
  expect(toast.warning).not.toHaveBeenCalled()
})

describe('document neuf, émis dans une autre fenêtre', () => {
  const ecrireUnBrouillon = async () => {
    await faire((ed) => { ed.setClientFirstName('Léa'); ed.setDocTitle('Premier objet') })
    await attendre(1600)
    const [brouillon] = lire('drafts')
    return { ...brouillon, docNumber: 'NUM-AUTRE', status: 'envoye', docTitle: 'Objet envoyé' }
  }

  it('la saisie suivante ne réécrit pas de brouillon, et la version émise se lit', async () => {
    ouvrir()
    autreFenetre(await ecrireUnBrouillon())
    const avant = synchros()
    await faire((ed) => ed.setDocTitle('Tapé trop tard'))
    await attendre(1600)
    expect(lire('drafts')).toEqual([])
    expect(synchros()).toBe(avant)
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('NUM-AUTRE'), expect.anything())
    expect(cadre().lecture).toBe(true)
    expect(cadre().ed.docTitle).toBe('Objet envoyé')
  })

  it('la liste reçoit la version émise : elle se lit tout de suite, sans attendre une frappe', async () => {
    const { page } = ouvrir()
    const emis = await ecrireUnBrouillon()
    autreFenetre(emis)
    await act(async () => { page.recevoir([emis]) })
    expect(cadre().lecture).toBe(true)
    expect(cadre().ed.docTitle).toBe('Objet envoyé')
  })

  it('« Valider » ne demande aucun numéro et ouvre la version émise', async () => {
    ouvrir()
    autreFenetre(await ecrireUnBrouillon())
    await cliquer(VALIDER)
    expect(numero.demandes).toBe(0)
    expect(cadre().ed.docNumber).toBe('NUM-AUTRE')
    expect(cadre().lecture).toBe(true)
  })

  it('devis devenu facture dans l’éditeur : une facture émise ne se lit pas comme un devis, l’éditeur se ferme', async () => {
    const { page } = ouvrir({ ouvert: pret })
    await faire((ed) => ed.changerDeType('facture'))
    await attendre(1600)
    const facture = lire('drafts').find(({ docType }) => docType === 'facture')!
    autreFenetre({ ...facture, docNumber: 'NUM-FACTURE', status: 'envoye' })
    await faire((ed) => ed.setDocTitle('Tapé trop tard'))
    await attendre(1600)
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('NUM-FACTURE'), expect.anything())
    expect(page.fermetures).toBe(1)
  })
})

describe('devis envoyé qu’on corrige', () => {
  const modifier = async () => {
    const vue = ouvrir({ ouvert: ENVOYE })
    await cliquer('Modifier')
    await faire((ed) => ed.setDocTitle('Objet corrigé'))
    return vue
  }

  it.each([['accepte'], ['refuse'], ['annule']])('« %s » dans une autre fenêtre : cet état n’est pas écrasé', async (status) => {
    for (const bouton of [/^Enregistrer/, VALIDER]) {
      const { page } = await modifier()
      autreFenetre({ ...ENVOYE, status })
      const avant = synchros()
      await cliquer(bouton)
      expect(lire('documents').map((doc) => [doc.status, doc.docTitle])).toEqual([[status, ENVOYE.docTitle]])
      expect(synchros()).toBe(avant)
      expect(page.fermetures).toBe(0)
      expect(cadre().lecture).toBe(true)
      expect(cadre().ed.docTitle).toBe(ENVOYE.docTitle ?? '')
      expect(toast.warning).toHaveBeenLastCalledWith(expect.stringContaining('ne peut plus être modifié'), expect.anything())
      cleanup()
    }
  })

  it('« Modifier » part de la dernière version de la liste, pas de celle de l’ouverture', async () => {
    const { page } = ouvrir({ ouvert: ENVOYE, documents: [{ ...ENVOYE, docTitle: 'Objet corrigé ailleurs' }] })
    await cliquer('Modifier')
    expect(cadre().lecture).toBe(false)
    expect(cadre().ed.docTitle).toBe('Objet corrigé ailleurs')
    // Rien n'a changé depuis : quitter ne demande rien.
    await cliquer('Retour à la liste')
    expect(page.fermetures).toBe(1)
  })

  it('quitté par le menu : la question d’abord, puis l’écran demandé', async () => {
    const { page } = await modifier()
    // Une suite qui change elle-même d'écran (« Nouvelle facture » depuis un chantier) : la question ne revient pas.
    const ecranDemande = vi.fn()
    const suite = vi.fn(() => quitterLEcran(ecranDemande))
    act(() => quitterLEcran(suite))
    expect(suite).not.toHaveBeenCalled()
    await cliquer('Annuler')
    expect(cadre().ed.docTitle).toBe('Objet corrigé')
    act(() => quitterLEcran(suite))
    await cliquer('Quitter sans enregistrer')
    expect(suite).toHaveBeenCalledTimes(1)
    expect(ecranDemande).toHaveBeenCalledTimes(1)
    expect(page.fermetures).toBe(0)
  })

  it('un autre document ouvert à la place de celui-ci : ses changements se gardent aussi', async () => {
    const autre = { ...ENVOYE, id: 'autre-devis', docNumber: 'DEV-2026-077', docTitle: 'Second devis' }
    const { page } = await modifier()
    act(() => quitterLEcran(() => page.rouvrir(autre)))
    await cliquer('Quitter sans enregistrer')
    expect(cadre().ed.docTitle).toBe('Second devis')
    await cliquer('Modifier')
    await faire((ed) => ed.setDocTitle('Second devis corrigé'))
    const suite = vi.fn()
    act(() => quitterLEcran(suite))
    expect(suite).not.toHaveBeenCalled()
    await cliquer('Quitter sans enregistrer')
    expect(suite).toHaveBeenCalledTimes(1)
  })

  it('sans changement, ou une fois l’éditeur fermé, le menu passe tout de suite', async () => {
    const suite = vi.fn()
    const vue = ouvrir({ ouvert: ENVOYE })
    act(() => quitterLEcran(suite))
    expect(suite).toHaveBeenCalledTimes(1)
    vue.unmount()
    act(() => quitterLEcran(suite))
    expect(suite).toHaveBeenCalledTimes(2)
  })
})

describe('brouillon automatique', () => {
  it('texte remis comme à l’ouverture après un enregistrement, puis éditeur quitté aussitôt : c’est lui qui reste', async () => {
    ouvrir({ ouvert: { ...pret, docTitle: 'À l’ouverture' } })
    const titres = () => lire('drafts').map(({ docTitle }) => docTitle)
    await faire((ed) => ed.setDocTitle('Essai'))
    await attendre(1600)
    expect(titres()).toEqual(['Essai'])
    await faire((ed) => ed.setDocTitle('À l’ouverture'))
    await cliquer('Retour à la liste')
    expect(titres()).toEqual(['À l’ouverture'])
  })

  it.each([['brouillon', pret], ['duplicata', { ...pret, isDuplicate: true }]])('%s ouvert puis refermé aussitôt : rien ne s’écrit', async (_nom, ouvert) => {
    ouvrir({ ouvert, documents: [] })
    await cliquer('Retour à la liste')
    await attendre(3000)
    expect(lire('drafts')).toEqual([])
    expect(synchros()).toBe(0)
  })

  it.each([['document neuf', null], ['devis passé en facture', pret]] as const)('premier brouillon, %s : l’éditeur ne recommence pas, le champ en cours reste', async (_cas, ouvert) => {
    const { container } = ouvrir({ ouvert })
    const page = container.querySelector('.oc-ed')
    await faire((ed) => { ed.setClientFirstName('Léa'); ed.setDocTitle('En cours de frappe'); if (ouvert) ed.changerDeType('facture') })
    await attendre(1600)
    expect(lire('drafts').some(({ docTitle }) => docTitle === 'En cours de frappe')).toBe(true)
    expect(page).toBeInTheDocument()
  })

  it('changé puis refermé aussitôt : la saisie est gardée', async () => {
    ouvrir({ ouvert: pret })
    await faire((ed) => ed.setDocTitle('Dernier mot'))
    await cliquer('Retour à la liste')
    expect(lire('drafts').map(({ docTitle }) => docTitle)).toEqual(['Dernier mot'])
  })

  it('stockage du navigateur plein : l’écran le dit, et n’annonce aucun enregistrement', async () => {
    ouvrir()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    await faire((ed) => ed.setClientFirstName('Léa'))
    await attendre(1600)
    expect(toast.error).toHaveBeenCalledWith("Impossible d'enregistrer le brouillon", expect.anything())
    expect(screen.queryByText(/Brouillon enregistré à/)).toBeNull()
  })

  it('ancien brouillon « envoyé » sans numéro : rien ne part seul, donc quitter le demande', async () => {
    const { page } = ouvrir({ genre: 'facture', ouvert: { ...BROUILLON, status: 'envoye', docNumber: 'BR-1' } })
    await faire((ed) => ed.setDocTitle('Objet changé'))
    await cliquer('Retour à la liste')
    expect(page.fermetures).toBe(0)
    await cliquer('Quitter sans enregistrer')
    expect(page.fermetures).toBe(1)
  })
})

it.each([[-120, true], [0, false]])('avoir, une ligne à %d : « Lignes » complète ? %s', (priceHT, complete) => {
  const lines = [{ id: 1, description: 'Travaux', qty: 1, unit: 'u', priceHT, tvaRate: 20, totalHT: priceHT }]
  ouvrir({ genre: 'facture', ouvert: { ...BROUILLON, factureSubType: 'avoir', parentInvoiceNumber: 'FACT-1', lines } })
  expect(cadre().etats.lignes).toBe(complete)
})

it('pendant la validation, le document ne se remplit plus ; le numéro refusé, il se remplit de nouveau', async () => {
  ouvrir({ ouvert: pret })
  const page = () => screen.getByLabelText('Objet').closest('.oc-ed')!
  expect(page()).not.toHaveAttribute('inert')
  await cliquer(VALIDER)
  expect(page()).toHaveAttribute('inert')
  await act(async () => { numero.repondre(new Response(JSON.stringify({ number: 'NUM-1' }), { status: 200 })); await vi.advanceTimersByTimeAsync(0) })
  expect(lire('documents').map(({ docNumber }) => docNumber)).toEqual(['NUM-1'])
})

it.each([['semaines', 'fr', 3, '3 semaines'], ['mois', 'pt', 1, '1 mês'], ['calendaires', 'pt', 5, '5 dias de calendário'], ['ouvres', 'fr', 1, '1 jour ouvré']] as const)(
  'aperçu, délai en « %s », société « %s » : l’unité que le PDF imprime', (executionDelayType, langue, executionDelayDays, attendu) => {
    const { container } = ouvrir({ ouvert: { ...pret, executionDelayDays, executionDelayType }, fiche: { ...SOCIETE, language: langue, country: langue.toUpperCase() } })
    expect(container.querySelector('.oc-pmen small')?.textContent).toMatch(new RegExp(`: ${attendu}$`))
  })

describe('e-mail d’un ancien document : son état ne recule pas', () => {
  it.each([['devis', { ...ENVOYE, status: 'accepté' }], ['devis', { ...ENVOYE, status: 'refusé' }], ['facture', { ...FACTURE_EMISE, status: 'payé' }]] as const)('%s', async (genre, ouvert) => {
    ouvrir({ genre, ouvert })
    await cliquer('Envoyer par e-mail')
    expect(envois.map(([quoi]) => quoi)).toContain('messagerie')
    expect(lire('documents').map(({ status }) => status)).toEqual([ouvert.status])
  })

  it('devis envoyé : la date d’envoi se note, une fois', async () => {
    ouvrir({ ouvert: ENVOYE })
    await cliquer('Envoyer par e-mail')
    expect(lire('documents')).toEqual([expect.objectContaining({ status: 'envoye', sentAt: new Date().toISOString() })])
    expect(envois.filter(([quoi]) => quoi === 'messagerie')).toHaveLength(1)
  })
})
