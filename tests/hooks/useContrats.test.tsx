// tests/hooks/useContrats.test.tsx
//
// Contrats (hooks/dashboard/useContrats.ts) : ce que le design final lui demande en plus de l'écran actuel. L'écran
// actuel a ses essais (tests/components/contrats-creation-et-pdf.test.tsx) : contenu enregistré, données du PDF, annonces.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const enregistrerLePdf = vi.hoisted(() => vi.fn())
vi.mock('@/lib/pdf/contrat-generator', () => ({ generateContratPdf: vi.fn(async () => ({ save: enregistrerLePdf })) }))

import { useContrats } from '@/hooks/dashboard/useContrats'
import { LanguageProvider } from '@/lib/i18n/context'
import { generateContratPdf } from '@/lib/pdf/contrat-generator'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

const CLE = 'fixit_contrats_fiche-essai'
const FICHE = { id: 'fiche-essai', user_id: 'compte-essai' }
const contrat = (id: string, type: string, statut: string) => ({
  id, titre: `Contrat ${id}`, client: 'Cliente A', type, dateDebut: '', dateFin: '', montant: '', periodicite: 'Anual',
  statut, description: '', createdAt: '2026-11-01T08:00:00.000Z',
})
const PREMIER = contrat('c-000001', 'Maintenance', 'Actif')

const ranger = (...contrats: unknown[]) => localStorage.setItem(CLE, JSON.stringify(contrats))
const ranges = (): Array<Record<string, unknown>> => JSON.parse(localStorage.getItem(CLE) ?? '[]')
const ouvrir = (relire = true) => renderHook(() => useContrats({ artisan: FICHE, relire }), {
  wrapper: ({ children }) => <LanguageProvider initialLocale="pt">{children}</LanguageProvider>,
}).result
type Contrats = ReturnType<typeof ouvrir>
const saisir = (contrats: Contrats, titre: string) =>
  act(() => contrats.current.setSaisie(saisie => ({ ...saisie, titre })))
const creer = (contrats: Contrats) => act(async () => contrats.current.creer())
const titres = (contrats: ReadonlyArray<{ titre?: unknown }>) => contrats.map(c => c.titre)

beforeEach(() => ranger(PREMIER))
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('liste', () => {
  it('chaque contrat porte la clé de son statut et de son type, quelle que soit la langue où il a été créé', () => {
    ranger(
      contrat('1', 'Subempreitada', 'Ativo'), contrat('2', 'Sous-traitance', 'Expiré'),
      contrat('3', 'Entretien', 'Résilié'),
    )
    expect(ouvrir().current.contrats.map(c => [c.id, c.cleType, c.cleStatut, c.type])).toEqual([
      ['1', 'sousTraitanceFilter', 'actif', 'Subempreitada'], ['2', 'sousTraitanceFilter', 'expireStat', 'Sous-traitance'],
      ['3', undefined, undefined, 'Entretien'],
    ])
  })

  it.each([['remise par le serveur', EVENEMENT_STOCKAGE_RESTAURE], ['écrite par un autre onglet', 'storage']])('liste %s après l’ouverture : relue, la saisie en cours gardée', (_, arrivee) => {
    localStorage.clear()
    const contrats = ouvrir()
    saisir(contrats, 'Lote piscina')
    ranger(contrat('c-000002', 'Seguro', 'Ativo'), PREMIER)
    act(() => { globalThis.dispatchEvent(new Event(arrivee)) })
    expect(titres(contrats.current.contrats)).toEqual(['Contrat c-000002', 'Contrat c-000001'])
    expect(contrats.current.saisie.titre).toBe('Lote piscina')
  })

  it('devenue illisible : celle de l’écran reste', () => {
    const contrats = ouvrir()
    localStorage.setItem(CLE, '{')
    act(() => { globalThis.dispatchEvent(new Event('storage')) })
    expect(titres(contrats.current.contrats)).toEqual(['Contrat c-000001'])
  })
})

describe('création', () => {
  it('rend le contrat enregistré, avec les libellés de la langue de l’écran ; les clés ne sont jamais écrites', async () => {
    const contrats = ouvrir()
    saisir(contrats, 'Lote piscina')
    const cree = await creer(contrats)
    expect(cree).toMatchObject({ titre: 'Lote piscina', type: 'Manutenção', periodicite: 'Anual', statut: 'Ativo' })
    expect(ranges()).toEqual([cree, PREMIER])
    expect(contrats.current.saisie.titre).toBe('')
  })

  it('sans titre ni client : null, rien n’est écrit', async () => {
    const contrats = ouvrir()
    saisir(contrats, '  ')
    expect(await creer(contrats)).toBeNull()
    expect(ranges()).toEqual([PREMIER])
  })

  it('la liste est relue juste avant d’écrire : un contrat arrivé entre-temps est gardé, et s’affiche', async () => {
    const contrats = ouvrir()
    ranger(contrat('c-000002', 'Seguro', 'Ativo'), PREMIER)
    saisir(contrats, 'Lote piscina')
    await creer(contrats)
    expect(titres(ranges())).toEqual(['Lote piscina', 'Contrat c-000002', 'Contrat c-000001'])
    expect(titres(contrats.current.contrats)).toEqual(titres(ranges()))
  })

  it('liste devenue illisible : celle de l’écran sert à sa place', async () => {
    const contrats = ouvrir()
    localStorage.setItem(CLE, '{')
    saisir(contrats, 'Lote piscina')
    await creer(contrats)
    expect(titres(ranges())).toEqual(['Lote piscina', 'Contrat c-000001'])
  })

  it('stockage plein : l’erreur est levée, la saisie gardée, et aucun contrat non enregistré ne s’affiche', () => {
    const contrats = ouvrir()
    saisir(contrats, 'Lote piscina')
    remplirLeStockage()
    act(() => { expect(() => contrats.current.creer()).toThrow('quota') })
    expect(titres(contrats.current.contrats)).toEqual(['Contrat c-000001'])
    expect(contrats.current.saisie.titre).toBe('Lote piscina')
  })
})

describe('PDF', () => {
  it('rend vrai une fois téléchargé, faux en cas d’échec, même si l’écran n’a rien prévu pour l’annoncer', async () => {
    const noter = vi.spyOn(console, 'error').mockImplementation(() => {})
    const contrats = ouvrir()
    const telecharger = () => act(() => contrats.current.telechargerPdf(contrats.current.contrats[0]))
    expect(await telecharger()).toBe(true)
    expect(enregistrerLePdf).toHaveBeenCalledWith('contrat-000001.pdf')

    vi.mocked(generateContratPdf).mockRejectedValueOnce(new Error('police absente'))
    expect(await telecharger()).toBe(false)
    expect(noter).toHaveBeenCalledTimes(1)
    expect(contrats.current.pdfEnCours).toBeNull()
  })
})
