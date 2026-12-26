// tests/hooks/usePrestationsBtp.test.ts
//
// Catalogue de prestations d'une société BTP (hooks/dashboard/usePrestationsBtp.ts), partagé par l'écran actuel et par le
// design final. Ce que l'écran actuel montre a ses essais (tests/components/prestations-btp-*.test.tsx) : ici, ce qu'il
// n'affiche pas et que l'écran final lit, l'état du chargement, le catalogue entier et le résultat de chaque action.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
import { ecrituresServices, viderTableServices } from '../helpers/table-services-simulee'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/supabase', async () => (await import('../helpers/table-services-simulee')).clientServices())
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-test' }))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import { usePrestationsBtp, type PrestationsBtp } from '@/hooks/dashboard/usePrestationsBtp'
import { exempleAncienTelQuEnregistre } from '@/lib/btp/catalogue-exemple-ancien'

const FICHE = { id: 'fiche-hook-prestations', company_name: 'BATIR TEST SAS', category: 'Électricien' } as unknown as Artisan
const CLE = `fixit_prestations_btp_v5_${FICHE.id}`
const PRISE = { id: 1, name: 'Prise', type: 'prest', lot: 'electricite', unit: 'u', price: { min: 40, max: 40 }, supabase_id: 'svc-prise' }
/** Rangée dans un lot que la fiche ne propose plus : aucun onglet ne la montre. */
const TUILES = { ...PRISE, id: 2, name: 'Tuiles', lot: 'couverture', supabase_id: 'svc-tuiles' }
const CABLE = { id: 3, name: 'Câble', type: 'mat', lot: 'electricite', unit: 'ml', price: { min: 2, max: 2 }, priceAchat: { min: 1, max: 1 } }

const poserCatalogue = (catalogue: readonly object[]) => localStorage.setItem(CLE, JSON.stringify(catalogue))
const noms = (p: PrestationsBtp) => p.items.map((i) => i.name)

/** Monte le hook ; `faire` lance une action sur son dernier état et rend ce qu'elle rend. */
function monter(options: { avecLotsRemplis?: boolean; relireAvantEcriture?: boolean } = {}) {
  const { result } = renderHook(() => usePrestationsBtp({ artisan: FICHE, isPt: false, ...options }))
  function faire<T>(action: (p: PrestationsBtp) => T): T {
    let rendu!: T
    act(() => { rendu = action(result.current) })
    return rendu
  }
  return { result, faire }
}

formulaireIsoleParTest()
beforeEach(() => {
  viderTableServices()
  vi.clearAllMocks()
})

describe('usePrestationsBtp', () => {
  it('catalogue entier, au-delà du lot ouvert et des lots proposés', () => {
    poserCatalogue([PRISE, TUILES, CABLE])
    const { result } = monter()
    expect(result.current.etat).toBe('charge')
    expect(result.current.lots.map((l) => l.key)).toEqual(['electricite'])
    expect(result.current.visibles.map((i) => i.name)).toEqual(['Prise'])
    expect(noms(result.current)).toEqual(['Prise', 'Tuiles', 'Câble'])
  })

  it('élément enregistré : le résultat le dit, et la saisie fermée garde sa catégorie et son lot pour que l’écran s’y place', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter()
    faire((p) => p.ouvrirAjout())
    faire((p) => p.saisie.changerType('mat'))
    faire((p) => p.saisie.modifierChamps({ name: 'Gaine', lot: 'electricite' }))
    expect(faire((p) => p.enregistrer())).toEqual({ ok: true })
    expect(result.current.saisie).toMatchObject({ ouverte: false, champs: { type: 'mat', lot: 'electricite' } })
    expect(noms(result.current)).toEqual(['Prise', 'Gaine'])
    expect(faire((p) => p.supprimer(2))).toEqual({ ok: true })
    expect(noms(result.current)).toEqual(['Prise'])
  })

  it('nom vide : rien n’est fait, la fenêtre reste ouverte, sans message', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter()
    faire((p) => p.ouvrirAjout())
    faire((p) => p.saisie.modifierChamps({ name: '  ' }))
    expect(faire((p) => p.enregistrer())).toEqual({ ok: false, raison: 'nom' })
    expect(result.current.saisie.ouverte).toBe(true)
    expect(noms(result.current)).toEqual(['Prise'])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('catalogue illisible au serveur : l’échec se lit, une action est refusée et relance la lecture', async () => {
    const { result, faire } = monter()
    expect(result.current.etat).toBe('chargement')
    await waitFor(() => expect(result.current.etat).toBe('echec'))
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ entries: { [CLE]: [PRISE] } }), { status: 200 }))
    expect(faire((p) => p.supprimer(1))).toEqual({ ok: false, raison: 'refus' })
    expect(result.current.etat).toBe('chargement')
    await waitFor(() => expect(result.current.etat).toBe('charge'))
    expect(noms(result.current)).toEqual(['Prise'])
    expect(ecrituresServices()).toEqual([])
  })

  it('navigateur qui refuse d’écrire : la liste change, le résultat dit qu’elle n’est pas gardée', async () => {
    const [exemple] = exempleAncienTelQuEnregistre('module')
    poserCatalogue([PRISE, CABLE, exemple])
    const { result, faire } = monter()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('refusé', 'SecurityError') })
    const nonGarde = { ok: false, raison: 'stockage' }
    faire((p) => p.ouvrirModification(p.items[0]))
    faire((p) => p.saisie.modifierChamps({ name: 'Prise double' }))
    expect(faire((p) => p.enregistrer())).toEqual(nonGarde)
    expect(faire((p) => p.supprimer(CABLE.id))).toEqual(nonGarde)
    expect(noms(result.current)).toEqual(['Prise double', exemple.name])
    expect(await act(async () => result.current.exemple.retirer())).toEqual(nonGarde)
  })

  it('retrait de l’exemple : la suite est appelée une fois le catalogue enregistré, avant la fiche publique ; plus rien ensuite', async () => {
    const exemples = exempleAncienTelQuEnregistre('module').slice(0, 2).map((e) => ({ ...e, supabase_id: `svc-ex-${e.id}` }))
    poserCatalogue([...exemples, { ...CABLE, id: 50 }])
    const { result, faire } = monter()
    faire((p) => p.exemple.demander())
    expect(result.current.exemple).toMatchObject({ nombre: 2, aConfirmer: true })
    const suite = vi.fn(() => {
      expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual([{ ...CABLE, id: 50 }])
      expect(ecrituresServices()).toEqual([])
    })
    expect(await act(async () => result.current.exemple.retirer(suite))).toEqual({ ok: true })
    expect(suite).toHaveBeenCalledOnce()
    expect(ecrituresServices().map((d) => d.filtres)).toEqual(exemples.map((e) => [['id', e.supabase_id]]))
    expect(result.current.exemple).toMatchObject({ nombre: 0, aConfirmer: false })
    expect(await act(async () => result.current.exemple.retirer(suite))).toEqual({ ok: false, raison: 'refus' })
    expect(suite).toHaveBeenCalledOnce()
  })
})

describe('réglages de l’écran final', () => {
  const final = { avecLotsRemplis: true, relireAvantEcriture: true }

  it('avecLotsRemplis : le lot d’une prestation hors des métiers de la société est proposé', () => {
    poserCatalogue([PRISE, TUILES])
    const { result, faire } = monter(final)
    expect(result.current.lots.map((l) => l.key)).toEqual(['couverture', 'electricite'])
    faire((p) => p.changerLot('couverture'))
    expect(result.current.visibles.map((i) => i.name)).toEqual(['Tuiles'])
    // Son dernier élément parti, le lot n'est plus proposé : la liste revient au premier.
    faire((p) => p.supprimer(TUILES.id))
    expect(result.current.lotActif).toBe('electricite')
  })

  it('relireAvantEcriture : ce qu’un autre onglet a rangé reste, et la liste le montre', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter(final)
    poserCatalogue([PRISE, CABLE])
    faire((p) => p.ouvrirModification(p.items[0]))
    faire((p) => p.saisie.modifierChamps({ name: 'Prise double' }))
    expect(faire((p) => p.enregistrer())).toEqual({ ok: true })
    expect(noms(result.current)).toEqual(['Prise double', 'Câble'])
    expect(JSON.parse(localStorage.getItem(CLE)!)).toHaveLength(2)
  })

  it('relireAvantEcriture : un élément remplacé ailleurs n’est ni modifié ni supprimé, la liste relue le montre', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter(final)
    faire((p) => p.ouvrirModification(p.items[0]))
    const autre = [{ ...CABLE, id: PRISE.id }]
    poserCatalogue(autre)
    expect(faire((p) => p.supprimer(PRISE.id))).toEqual({ ok: false, raison: 'refus' })
    expect(noms(result.current)).toEqual(['Câble'])
    expect(toast.error).toHaveBeenLastCalledWith('Cet élément n\'est plus dans le catalogue : rien n\'a été supprimé.')
    expect(faire((p) => p.enregistrer())).toEqual({ ok: false, raison: 'refus' })
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('Annulez, puis rouvrez-le'))
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual(autre)
    expect(ecrituresServices()).toEqual([])
  })

  it('relireAvantEcriture : ce que le navigateur refuse ne change ni la liste, ni la fenêtre, ni la fiche publique', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter(final)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('refusé', 'SecurityError') })
    const nonGarde = { ok: false, raison: 'stockage' }
    faire((p) => p.ouvrirModification(p.items[0]))
    faire((p) => p.saisie.modifierChamps({ name: 'Prise double' }))
    expect(faire((p) => p.enregistrer())).toEqual(nonGarde)
    expect(faire((p) => p.supprimer(PRISE.id))).toEqual(nonGarde)
    expect(result.current.saisie.ouverte).toBe(true)
    expect(noms(result.current)).toEqual(['Prise'])
    expect(ecrituresServices()).toEqual([])
  })

  it('relire : relance la lecture après un échec', async () => {
    const { result, faire } = monter(final)
    await waitFor(() => expect(result.current.etat).toBe('echec'))
    poserCatalogue([PRISE])
    faire((p) => p.relire())
    expect(result.current.etat).toBe('charge')
    expect(noms(result.current)).toEqual(['Prise'])
  })

  it('remplir : remet une saisie laissée en cours, l’origine reste celle de l’ouverture', () => {
    poserCatalogue([PRISE])
    const { result, faire } = monter(final)
    faire((p) => p.ouvrirModification(p.items[0]))
    const { origine } = result.current.saisie
    faire((p) => p.saisie.remplir({ ...origine, champs: { ...origine.champs, name: 'Prise double' }, fourchetteVente: true }))
    expect(result.current.saisie).toMatchObject({ ouverte: true, champs: { name: 'Prise double' }, fourchetteVente: true, origine: { champs: { name: 'Prise' }, fourchetteVente: false } })
  })
})
