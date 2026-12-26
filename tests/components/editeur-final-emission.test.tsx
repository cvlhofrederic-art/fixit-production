/**
 * « Valider et enregistrer » dans l'éditeur du design final : un numéro officiel ne se rend pas. Un seul numéro et un seul
 * document à deux clics, si l'écran est quitté avant la réponse, si un autre onglet a déjà émis le document, ou si le serveur
 * échoue.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'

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
import { SANS_NUMERO } from '../helpers/devis-envois'
import { arreterLesMinuteurs, attendre, cliquer, faire, ouvrir } from '../helpers/editeur-final'
import { BROUILLON, preparerLeReleve, SOCIETE } from '../helpers/factures-envois'
import { lire } from '../helpers/stockage-documents'

/** Demandes de numéro, dans l'ordre ; `repondre` : une par une, à la main. */
const serveur = { demandes: 0, repondre: [] as Array<(statut?: number) => void>, aLaMain: false }
// Les deux longueurs du libellé : la feuille n'en montre qu'une.
const VALIDER = 'Valider et enregistrerValider'

beforeEach(() => {
  preparerLeReleve()
  arreterLesMinuteurs()
  vi.clearAllMocks()
  ecran.locale = 'fr'
  Object.assign(serveur, { demandes: 0, repondre: [], aLaMain: false })
  vi.stubGlobal('fetch', vi.fn((adresse: unknown) => {
    if (!String(adresse).includes('/api/doc-number')) return Promise.resolve(Response.json({}))
    serveur.demandes += 1
    const numero = `NUM-${serveur.demandes}`
    const reponse = (statut = 200) => new Response(JSON.stringify(statut === 200 ? { number: numero } : { error: 'panne' }), { status: statut })
    if (!serveur.aLaMain) return Promise.resolve(reponse())
    return new Promise<Response>((resoudre) => { serveur.repondre.push((statut) => resoudre(reponse(statut))) })
  }))
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState({}, '') })

const numeros = () => lire('documents').map(({ docNumber }) => docNumber)
const repondre = (statut?: number) => act(async () => { serveur.repondre.shift()?.(statut); await vi.advanceTimersByTimeAsync(0) })
const pret = { ...SANS_NUMERO, clientType: 'particulier' }

describe('validation', () => {
  it.each([['devis', pret], ['facture', BROUILLON]] as const)('%s : un numéro, un document émis, plus de brouillon, retour à la liste', async (genre, ouvert) => {
    const { page } = ouvrir({ genre, ouvert })
    await cliquer(VALIDER)
    expect(serveur.demandes).toBe(1)
    expect(numeros()).toEqual(['NUM-1'])
    expect(lire('drafts')).toEqual([])
    expect(page.fermetures).toBe(1)
    expect(page.liste.map(({ docNumber, status }) => [docNumber, status])).toEqual([['NUM-1', 'envoye']])
    // Le brouillon qui attendait ne revient pas après coup.
    await attendre(5000)
    expect(lire('drafts')).toEqual([])
  })

  it('double clic, ou Entrée tenue : une seule demande', async () => {
    serveur.aLaMain = true
    ouvrir({ ouvert: pret })
    const bouton = screen.getByRole('button', { name: VALIDER })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton); fireEvent.click(bouton, { detail: 2 }) })
    expect(fireEvent.keyDown(bouton, { key: 'Enter', repeat: true })).toBe(false)
    expect(bouton).toHaveAttribute('aria-disabled', 'true')
    await repondre()
    expect(serveur.demandes).toBe(1)
    expect(numeros()).toEqual(['NUM-1'])
  })

  it('écran quitté avant la réponse : le document est émis, et l’écran ouvert depuis reste ouvert', async () => {
    serveur.aLaMain = true
    const { page } = ouvrir({ ouvert: pret })
    await cliquer(VALIDER)
    await cliquer('Retour à la liste')
    expect(page.fermetures).toBe(1)
    await repondre()
    expect(numeros()).toEqual(['NUM-1'])
    expect(page.fermetures).toBe(1)
    expect(page.ouvert).toBe(pret)
  })

  it('émis entre-temps dans un autre onglet : aucun second numéro, et la liste le montre', async () => {
    const { page } = ouvrir({ ouvert: pret })
    localStorage.setItem(`fixit_documents_${SOCIETE.id}`, JSON.stringify([{ ...pret, docNumber: 'NUM-AUTRE', status: 'envoye' }]))
    localStorage.setItem(`fixit_drafts_${SOCIETE.id}`, '[]')
    await cliquer(VALIDER)
    expect(serveur.demandes).toBe(0)
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('NUM-AUTRE'))
    expect(page.fermetures).toBe(1)
    expect(page.liste.map(({ docNumber }) => docNumber)).toEqual(['NUM-AUTRE'])
  })

  it('le serveur ne répond pas : rien n’est émis, l’éditeur reste ouvert, et un nouvel essai aboutit', async () => {
    serveur.aLaMain = true
    const { page } = ouvrir({ ouvert: pret })
    await cliquer(VALIDER)
    await repondre(500)
    // Le logiciel redemande de lui-même : chaque demande échoue.
    for (let essai = 0; essai < 5 && page.fermetures === 0; essai += 1) { await attendre(3000); await repondre(500) }
    expect(numeros()).toEqual([])
    expect(toast.error).toHaveBeenCalled()
    expect(page.fermetures).toBe(0)
    serveur.aLaMain = false
    await cliquer(VALIDER)
    expect(numeros()).toHaveLength(1)
    expect(page.fermetures).toBe(1)
  })

  it('sans client ou sans ligne chiffrée : arrêté avant toute demande de numéro', async () => {
    ouvrir()
    await cliquer(VALIDER)
    expect(toast.error).toHaveBeenLastCalledWith('Renseignez le nom du client')
    await faire((ed) => ed.setClientFirstName('Léa'))
    await cliquer(VALIDER)
    expect(toast.error).toHaveBeenLastCalledWith('Ajoutez au moins une prestation ou un matériau chiffré')
    expect(serveur.demandes).toBe(0)
  })

  it('titre vide, SIRET absent, phases incomplètes : dit après coup, sans empêcher', async () => {
    ouvrir({ ouvert: { ...pret, docTitle: '', clientType: 'professionnel', acomptesEnabled: true, acomptes: [{ id: 'a', ordre: 1, label: 'Acompte', pourcentage: 40, declencheur: 'À la signature' }] } })
    await cliquer(VALIDER)
    expect(numeros()).toEqual(['NUM-1'])
    expect(toast.warning).toHaveBeenCalledWith("Document émis, mais l'objet est vide, le SIRET du client manque ou est incomplet, les phases ne font pas 100 %.")
  })

  it('en portugais', async () => {
    ecran.locale = 'pt'
    ouvrir({ ouvert: { ...pret, docTitle: '', acomptesEnabled: false }, fiche: { ...SOCIETE, language: 'pt', country: 'PT' } })
    await cliquer('Validar e guardarValidar')
    expect(numeros()).toEqual(['NUM-1'])
    expect(toast.warning).toHaveBeenCalledWith('Documento emitido, mas o objeto está vazio.')
  })
})
