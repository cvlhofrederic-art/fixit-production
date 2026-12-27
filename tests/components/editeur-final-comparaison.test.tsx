/**
 * L'éditeur du design final envoie et enregistre exactement ce qu'envoie le formulaire actuel (DevisFactureFormBTP) : même
 * corps vers la base, mêmes numéros demandés, même copie dans le navigateur, pour un devis et chaque type de facture, en
 * français et en portugais. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/components/dashboard/final/editeur/sections/Sections', async () => ({ Sections: (await import('../helpers/sonde-editeur')).SectionsDeSonde }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import type { DevisFactureFormProps } from '@/lib/devis-types'
import { arreterLesMinuteurs, attendre, ouvrir } from '../helpers/editeur-final'
import { BROUILLON, envois, preparerLeReleve, SOCIETE, type Doc } from '../helpers/factures-envois'
import { SANS_NUMERO } from '../helpers/devis-envois'
import { lire, stockageDe } from '../helpers/stockage-documents'

beforeEach(() => {
  vi.clearAllMocks()
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState({}, '') })

const ANNULATION = [{ id: 1, description: 'Travaux', qty: 1, unit: 'u', priceHT: -120, tvaRate: 20, totalHT: -120 }]
const DOCUMENTS: Array<[nom: string, genre: 'devis' | 'facture', doc: Doc]> = [
  ['devis', 'devis', { ...SANS_NUMERO, clientType: 'particulier' }],
  ['facture', 'facture', BROUILLON],
  ['facture d’acompte', 'facture', { ...BROUILLON, factureSubType: 'acompte', parentInvoiceNumber: 'FACT-1', acompteOrdre: 1, acompteTotal: 2, acomptePourcentage: 40 }],
  ['facture de situation', 'facture', { ...BROUILLON, factureSubType: 'situation', situationNumber: 2, situationPercent: 50 }],
  ['avoir', 'facture', { ...BROUILLON, factureSubType: 'avoir', parentInvoiceNumber: 'FACT-1', avoirMotif: 'Erreur de quantité', lines: ANNULATION }],
]
const BOUTONS = {
  valider: { fr: /^Valider et enregistrer/, pt: /^Validar e (guardar|gravar)/ },
  brouillon: { fr: /brouillon$/i, pt: /rascunho$/i },
}

/** Monte un écran, attend le brouillon automatique, presse un bouton : ce qui est parti, et ce que garde le navigateur. */
async function relever(monter: () => void, bouton: RegExp) {
  preparerLeReleve()
  arreterLesMinuteurs()
  monter()
  await attendre(1600)
  const presse = screen.getAllByRole('button', { name: bouton }).at(-1)!
  await act(async () => { fireEvent.click(presse) })
  await attendre(2000)
  // Le numéro et la base ; les lectures de l'ouverture (rapports, photos) n'écrivent rien.
  const releve = { partis: envois.filter(([genre, methode]) => genre !== 'requête' || methode !== 'GET').map((envoi) => structuredClone(envoi)), documents: lire('documents'), brouillons: lire('drafts') }
  cleanup()
  return releve
}

describe.each(['fr', 'pt'] as const)('en « %s »', (locale) => {
  const fiche = { ...SOCIETE, language: locale, country: locale.toUpperCase() }
  describe.each(DOCUMENTS)('%s', (_nom, genre, doc) => {
    it.each(['valider', 'brouillon'] as const)('« %s » : le même envoi et la même copie que le formulaire actuel', async (geste) => {
      ecran.locale = locale
      const avant = await relever(() => {
        stockageDe([doc])
        render(<DevisFactureFormBTP {...{ artisan: fiche, services: [], bookings: [], initialDocType: genre, initialData: doc, onBack: vi.fn(), onSave: vi.fn() } as unknown as DevisFactureFormProps} />)
      }, BOUTONS[geste][locale])
      const apres = await relever(() => { ouvrir({ genre, ouvert: doc, fiche }) }, BOUTONS[geste][locale])
      expect(avant.partis.length).toBeGreaterThan(1)
      expect(avant.partis.filter(([, , adresse]) => String(adresse).includes('/api/doc-number'))).toHaveLength(geste === 'valider' ? 1 : 0)
      expect(avant[geste === 'valider' ? 'documents' : 'brouillons']).toHaveLength(1)
      expect(apres).toEqual(avant)
    })
  })
})
