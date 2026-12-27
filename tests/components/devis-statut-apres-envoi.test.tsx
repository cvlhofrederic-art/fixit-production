// tests/components/devis-statut-apres-envoi.test.tsx — un devis accepté, signé, refusé, expiré ou annulé ne repasse
// pas « envoyé » depuis la liste des devis (components/dashboard/DevisSection.tsx, 19/12/2026).
//
// « Email » (mise en page V5, artisan et BTP), « 📧 » et « ✅ Marquer envoyé » (ancienne mise en page) le ramenaient à
// « envoyé » dans le navigateur : un devis refusé retrouvait « Accepté / Refusé » et « Annuler » jusqu'au rechargement.
// Mêmes gardes que la liste des factures (STATUTS_APRES_ENVOI, FacturesSection) : l'e-mail part, le statut ne recule
// pas. Un devis encore brouillon ou déjà envoyé garde le comportement d'avant.
// Ancienne mise en page, même jour : badge, compteurs et « ✅ » tiennent pour envoyé un devis relu de la base (« sent »),
// signé, accepté ou refusé (estDevisEnvoye) ; il était dit « Non envoyé ». Mêmes libellés qu'avant. Données fictives.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'

const role = vi.hoisted(() => ({ valeur: 'artisan' as string, isV5: true }))

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-listes-documents')).supabaseListes())
vi.mock('@/components/dashboard/useThemeVars', async () => (await import('../helpers/simulations-listes-documents')).themeVarsNeutres())
// Rôle relu à chaque rendu. Ancienne mise en page (isV5 faux) : rôles autres qu'artisan et BTP (conciergerie…).
vi.mock('@/lib/hooks/useOrgRoleContext', () => ({
  useOrgRoleContext: () => ({ orgRole: role.valeur, isV5: role.isV5, useBtpDesign: role.valeur === 'pro_societe' }),
}))
vi.mock('@/components/DevisFactureForm', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/components/DevisFactureFormBTP', async () => (await import('../helpers/simulations-listes-documents')).composantVide())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/simulations-listes-documents')).telechargementPdfMuet())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())

import DevisSection from '@/components/dashboard/DevisSection'
import { statutsApres } from '../helpers/simulations-listes-documents'

const ARTISAN = { id: 'art-statut-envoi', user_id: 'u-1', company_name: 'BATIR TEST SAS', email: 'contact@batir.test', phone: '', bio: '' }
const CLE_DOCS = `fixit_documents_${ARTISAN.id}`
const ligne = [{ id: 1, description: 'Travaux', qty: 1, priceHT: 1000, tvaRate: 20, totalHT: 1000 }]
const devis = (status: string) => ({
  id: '6f1c2a34-0000-4000-8000-0000000000d1', docNumber: 'DEV-2026-007', docType: 'devis', status,
  clientName: 'Client A', clientEmail: 'client-a@example.com', sentAt: '2026-12-01T09:00:00.000Z', lines: ligne,
})

/**
 * Statuts postérieurs à l'envoi, tels que le navigateur (FR) et la base (EN) les écrivent. Un devis annulé n'est pas
 * dans la liste active (devisDocs) : aucun bouton ne l'atteint.
 */
const APRES_ENVOI = ['accepte', 'accepted', 'signe', 'signed', 'refuse', 'rejected', 'expire', 'expired']

type ProprietesDevis = Parameters<typeof DevisSection>[0]
function liste(doc: ReturnType<typeof devis>, autres: Array<ReturnType<typeof devis>> = []) {
  const docs = [doc, ...autres]
  localStorage.setItem(CLE_DOCS, JSON.stringify(docs))
  const setSavedDocuments = vi.fn()
  render(<DevisSection {...({
    artisan: ARTISAN, services: [], bookings: [], savedDocuments: docs, setSavedDocuments,
    convertingDevis: null, setConvertingDevis: vi.fn(),
    showDevisForm: false, setShowDevisForm: vi.fn(), openDevisForm: vi.fn(), convertDevisToFacture: vi.fn(),
  } as unknown as ProprietesDevis)} />)
  return { setSavedDocuments, ligne: screen.getByText('Client A').closest('tr') as HTMLElement }
}
const statutsDuNavigateur = (): Array<{ status: string; sentAt?: string }> => JSON.parse(localStorage.getItem(CLE_DOCS) || '[]')

let ouvrir: ReturnType<typeof vi.fn>
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  role.valeur = 'artisan'
  role.isV5 = true
  ouvrir = vi.fn()
  vi.stubGlobal('open', ouvrir)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('mise en page V5 — « Email »', () => {
  for (const orgRole of ['artisan', 'pro_societe']) {
    it.each(APRES_ENVOI)(`${orgRole} : devis « %s » — l’e-mail part, le statut ne recule pas`, (statut) => {
      role.valeur = orgRole
      const doc = devis(statut)
      const { setSavedDocuments, ligne: tr } = liste(doc)

      fireEvent.click(within(tr).getByText('Email'))

      expect(ouvrir).toHaveBeenCalledTimes(1)
      expect(String(ouvrir.mock.calls[0][0])).toMatch(/^mailto:client-a%40example\.com\?/)
      expect(statutsApres(setSavedDocuments, [doc])).toEqual([statut])
      expect(statutsDuNavigateur()).toEqual([doc])
    })
  }

  it('devis envoyé : « Email » le garde envoyé (comportement d’avant)', () => {
    const doc = devis('envoye')
    const { setSavedDocuments, ligne: tr } = liste(doc)

    fireEvent.click(within(tr).getByText('Email'))

    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(statutsApres(setSavedDocuments, [doc])).toEqual(['envoye'])
  })

  it('artisan, brouillon numéroté : « Email » le passe envoyé (comportement d’avant)', () => {
    const doc = devis('brouillon')
    const { setSavedDocuments, ligne: tr } = liste(doc)

    fireEvent.click(within(tr).getByText('Email'))

    expect(statutsApres(setSavedDocuments, [doc])).toEqual(['envoye'])
    expect(statutsDuNavigateur().map(d => d.status)).toEqual(['envoye'])
  })
})

describe('ancienne mise en page — « 📧 », « ✅ Marquer envoyé », badge et compteurs', () => {
  beforeEach(() => {
    role.valeur = 'pro_conciergerie'
    role.isV5 = false
  })

  it.each(APRES_ENVOI)('devis « %s » : pas de « ✅ », et « 📧 » laisse le statut', (statut) => {
    const doc = devis(statut)
    const { setSavedDocuments, ligne: tr } = liste(doc)

    expect(within(tr).queryByTitle('proDash.devis.marquerEnvoye')).toBeNull()
    fireEvent.click(within(tr).getByTitle('proDash.devis.envoyerEmail'))

    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(statutsApres(setSavedDocuments, [doc])).toEqual([statut])
    expect(statutsDuNavigateur()).toEqual([doc])
  })

  it('brouillon : « ✅ » le passe envoyé (comportement d’avant)', () => {
    const doc = devis('brouillon')
    const { setSavedDocuments, ligne: tr } = liste(doc)

    fireEvent.click(within(tr).getByTitle('proDash.devis.marquerEnvoye'))

    expect(statutsApres(setSavedDocuments, [doc])).toEqual(['envoye'])
    expect(statutsDuNavigateur().map(d => d.status)).toEqual(['envoye'])
  })

  // « envoye » : témoin, déjà juste avant le 19/12/2026 ; « sent » : devis relu de la base.
  it.each(['envoye', 'sent', ...APRES_ENVOI])('devis « %s » : badge « Envoyé », pas de « ✅ »', (statut) => {
    const { ligne: tr } = liste(devis(statut))

    expect(within(tr).getByText('proDash.devis.envoye')).toBeTruthy()
    expect(within(tr).queryByText('proDash.devis.nonEnvoye')).toBeNull()
    expect(within(tr).queryByTitle('proDash.devis.marquerEnvoye')).toBeNull()
  })

  it.each(['brouillon', 'draft'])('devis « %s » : badge « Non envoyé » (comportement d’avant)', (statut) => {
    const { ligne: tr } = liste(devis(statut))

    expect(within(tr).getByText('proDash.devis.nonEnvoye')).toBeTruthy()
    expect(within(tr).getByTitle('proDash.devis.marquerEnvoye')).toBeTruthy()
  })

  it('compteurs : un devis relu de la base, signé ou envoyé compte parmi les envoyés, le brouillon parmi les autres', () => {
    const autre = (status: string, n: number) => ({
      ...devis(status), id: `6f1c2a34-0000-4000-8000-0000000000e${n}`, docNumber: `DEV-2026-01${n}`, clientName: `Client ${n}`,
    })
    liste(devis('brouillon'), [autre('sent', 2), autre('signe', 3), autre('envoye', 4)])

    const compteur = (cle: string) => screen.getByText(cle).parentElement?.querySelector('.v22-stat-val')?.textContent
    expect(compteur('proDash.devis.totalDevis')).toBe('4')
    expect(compteur('proDash.devis.envoyes')).toBe('3')
    expect(compteur('proDash.devis.nonEnvoyes')).toBe('1')
  })
})
