/**
 * Notes de frais (hooks des deux designs) : ce qui arrive dans le désordre. Une photo encore en préparation, un second envoi,
 * un écran quitté pendant l'envoi, une réponse plus ancienne que la dernière. Serveur simulé, données inventées.
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ oublierDepensesBTP: vi.fn(), useBTPData: () => ({ items: [] }) }))
const reduction = vi.hoisted(() => ({ attendre: async () => {} }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => { await reduction.attendre(); return { dataUrl: '', redimensionnee: false } } }))

import { useContas } from '@/hooks/dashboard/useContas'
import { useSaisieConta, type BrouillonConta } from '@/hooks/dashboard/useSaisieConta'
import { dateDuJour, moisDe, moisVoisin } from '@/lib/btp/contas'
import { enJson, enSuspens, installerServeurContas, uneConta } from '../helpers/serveur-contas'

const photo = new File([new Uint8Array(10)], 'ticket.jpg', { type: 'image/jpeg' })
const choix = [photo] as unknown as FileList

beforeEach(() => {
  reduction.attendre = async () => {}
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

/** Une nouvelle dépense de 5 €, dont l'envoi attend. */
async function saisir() {
  let brouillon: BrouillonConta | undefined
  let refuser = () => {}
  const creer = vi.fn((_saisie: unknown, _fichiers: readonly File[]) => new Promise<{ ok: false; code: string }>((r) => { refuser = () => r({ ok: false, code: 'date_future' }) }))
  const garde = { lire: () => brouillon, garder: (b: BrouillonConta) => { brouillon = b }, oublier: () => { brouillon = undefined } }
  const vue = renderHook(() => useSaisieConta({
    isPt: false, pays: 'FR', conta: null, gestion: false, membres: [], chantiers: [], dateParDefaut: '2026-12-04', onEnregistree: () => {}, garde, creer,
  }))
  act(() => { vue.result.current.changer({ valeur: '5' }) })
  return { ...vue, creer, refuser: () => refuser(), brouillon: () => brouillon }
}

it('« Enregistrer » pendant qu’une photo se prépare : la photo part avec la dépense', async () => {
  let finir = () => {}
  reduction.attendre = () => new Promise<void>((r) => { finir = r })
  const { result, creer } = await saisir()
  await act(async () => { result.current.choisir(choix) })
  await act(async () => { void result.current.envoyer() })
  expect(creer).not.toHaveBeenCalled()
  await act(async () => { finir() })
  await waitFor(() => expect(creer).toHaveBeenCalledTimes(1))
  expect(creer.mock.calls[0][1]).toEqual([photo])
})

it('deux envois coup sur coup n’en font qu’un', async () => {
  const { result, creer } = await saisir()
  await act(async () => { void result.current.envoyer(); void result.current.envoyer() })
  expect(creer).toHaveBeenCalledTimes(1)
})

it('écran quitté pendant l’envoi, puis envoi refusé : la saisie et l’aperçu de sa photo sont gardés', async () => {
  const { result, unmount, refuser, brouillon } = await saisir()
  await act(async () => { result.current.choisir(choix) })
  await act(async () => { void result.current.envoyer() })
  expect(brouillon()).toBeUndefined()
  unmount()
  await act(async () => { refuser() })
  expect(brouillon()).toMatchObject({ champs: { valeur: '5' }, photos: [{ fichier: photo }] })
  expect(URL.revokeObjectURL).not.toHaveBeenCalled()
})

it('les totaux de l’année lus avant une suppression n’effacent pas ceux d’après', async () => {
  const conta = uneConta({ valeur: 30 })
  const serveur = installerServeurContas([conta], { gestion: true })
  const premiere = enSuspens()
  let lectures = 0
  serveur.detourner = ({ url }) => {
    if (!url.includes('annee=')) return undefined
    lectures += 1
    return lectures === 1 ? premiere.reponse : undefined
  }
  const { result } = renderHook(() => useContas({ userId: 'fiche', pays: 'FR', isPt: false }))
  await waitFor(() => expect(result.current.donnees).not.toBeNull())
  await act(async () => { await result.current.supprimer(conta) })
  await waitFor(() => expect(result.current.annee.totaux).toEqual(Array(12).fill(0)))
  await act(async () => { premiere.partir(enJson({ disponible: true, totaux: Array(12).fill(30) })) })
  expect(result.current.annee.totaux).toEqual(Array(12).fill(0))
})

describe('une écriture ou une lecture qui finit après un changement de mois', () => {
  const mois = moisDe(dateDuJour())
  const ouvrir = () => renderHook(() => useContas({ userId: 'fiche', pays: 'FR', isPt: false }))
  /** Une dépense de ce mois, dont le remboursement attend sa réponse. */
  const rembourserEnSuspens = async () => {
    const conta = uneConta({ date: `${mois}-01`, payePar: 'employe' })
    const serveur = installerServeurContas([conta], { gestion: true })
    const { result } = ouvrir()
    await waitFor(() => expect(result.current.contas).toHaveLength(1))
    const suspens = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? suspens.reponse : undefined)
    let fini = Promise.resolve(false)
    act(() => { fini = result.current.rembourser(conta, true) })
    const aboutir = () => act(async () => { suspens.partir(enJson({ conta: { ...conta, rembourseLe: `${mois}-01` } })); await fini })
    return { result, serveur, conta, aboutir }
  }

  it('remboursement parti, mois changé avant la réponse : rien ne s’ajoute au mois affiché', async () => {
    const { result, aboutir } = await rembourserEnSuspens()
    act(() => { result.current.changerMois(moisVoisin(mois, -1)) })
    await waitFor(() => expect(result.current.donnees).not.toBeNull())
    await aboutir()
    expect(result.current.contas).toEqual([])
  })

  it('année changée avant la réponse : les totaux affichés restent ceux de l’année choisie', async () => {
    const { result, aboutir } = await rembourserEnSuspens()
    act(() => { result.current.changerMois(`${Number(mois.slice(0, 4)) - 1}-05`) })
    await waitFor(() => expect(result.current.annee.totaux).toEqual(Array(12).fill(0)))
    await aboutir()
    await waitFor(() => expect(result.current.annee).toMatchObject({ totaux: Array(12).fill(0), nonLue: false }))
  })

  it('mois relu pendant qu’une dépense se rembourse : la lecture partie avant n’efface pas le remboursement', async () => {
    const conta = uneConta({ date: `${mois}-01`, payePar: 'employe' })
    const serveur = installerServeurContas([conta], { gestion: true })
    const { result } = ouvrir()
    await waitFor(() => expect(result.current.contas).toHaveLength(1))
    const ancienne = enSuspens()
    let premiere = true
    serveur.detourner = ({ url }) => { if (!url.includes('mois=') || !premiere) return undefined; premiere = false; return ancienne.reponse }
    act(() => { void result.current.relire() })
    await act(async () => { await result.current.rembourser(conta, true) })
    await act(async () => { ancienne.partir(enJson({ disponible: true, gestion: true, contas: [conta] })) })
    await waitFor(() => expect(result.current.contas[0].rembourseLe).not.toBeNull())
  })

  it('lecture en panne, puis autre mois : l’erreur du mois quitté ne reste pas', async () => {
    const serveur = installerServeurContas([], { gestion: true })
    serveur.detourner = ({ url }) => (url.includes('mois=') ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    const { result } = ouvrir()
    await waitFor(() => expect(result.current.erreur).toBe('erreur_serveur'))
    serveur.detourner = ({ url }) => (url.includes('mois=') ? enSuspens().reponse : undefined)
    act(() => { result.current.changerMois(moisVoisin(mois, -1)) })
    expect(result.current.erreur).toBeNull()
  })
})

it('écran quitté pendant une écriture, puis rouvert : le nouveau se relit quand elle aboutit', async () => {
  // Datée du jour : l’écran ouvre sur le mois en cours (une date fixe ne passe plus une fois son mois fini).
  const conta = uneConta({ valeur: 30, date: dateDuJour() })
  const serveur = installerServeurContas([conta], { gestion: true })
  const options = { userId: 'fiche', pays: 'FR', isPt: false } as const
  const quitte = renderHook(() => useContas(options))
  await waitFor(() => expect(quitte.result.current.donnees).not.toBeNull())
  const { supprimer } = quitte.result.current
  quitte.unmount()
  const { result } = renderHook(() => useContas(options))
  await waitFor(() => expect(result.current.contas).toHaveLength(1))
  await act(async () => { await supprimer(conta) })
  await waitFor(() => expect(result.current.contas).toEqual([]))
  expect(serveur.contas).toEqual([])
})

describe('un justificatif joint à une dépense enregistrée', () => {
  /** Sa fiche ouverte, une photo choisie, son envoi en attente. */
  async function joindre() {
    const conta = uneConta({ fichiers: [] })
    const serveur = installerServeurContas([conta])
    const suspens = enSuspens()
    serveur.detourner = ({ methode, url }) => (methode === 'POST' && url.endsWith('/fichiers') ? suspens.reponse : undefined)
    let brouillon: BrouillonConta | undefined
    const garde = { lire: () => brouillon, garder: (b: BrouillonConta) => { brouillon = b }, oublier: () => { brouillon = undefined } }
    const onEnregistree = vi.fn()
    const vue = renderHook(() => useSaisieConta({ isPt: false, pays: 'FR', conta, gestion: true, membres: [], chantiers: [], onEnregistree, garde }))
    await act(async () => { vue.result.current.choisir(choix) })
    await waitFor(() => expect(vue.result.current.envoi).toBe(true))
    return { ...vue, serveur, suspens, onEnregistree, brouillon: () => brouillon }
  }

  it('pendant son envoi, on continue d’écrire, et il n’est plus proposé ailleurs', async () => {
    const { result, suspens, brouillon } = await joindre()
    act(() => { result.current.changer({ description: 'tapé pendant l’envoi' }) })
    expect(brouillon()).toBeUndefined()
    await act(async () => { suspens.partir(enJson({ fichier: { id: 'f', nom: 'ticket.jpg', type: 'image/jpeg', taille: 10 } }, 201)) })
    expect(result.current.champs.description).toBe('tapé pendant l’envoi')
    expect(result.current.photos).toEqual([])
  })

  it('refusé, il part avec « Enregistrer » ; refusé encore, il est rendu', async () => {
    const { result, serveur, suspens, onEnregistree, brouillon } = await joindre()
    await act(async () => { suspens.partir(enJson({ error: 'erreur_serveur' }, 500)) })
    expect(brouillon()?.photos).toHaveLength(1)
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await act(async () => { await result.current.envoyer() })
    expect(onEnregistree).toHaveBeenLastCalledWith(expect.anything(), [photo])
    serveur.detourner = undefined
    await act(async () => { await result.current.envoyer() })
    expect(onEnregistree).toHaveBeenLastCalledWith(expect.objectContaining({ fichiers: [expect.objectContaining({ nom: 'ticket.jpg' })] }), [])
    expect(result.current.photos).toEqual([])
  })

  it('« Enregistrer » parti, la saisie ne bouge plus', async () => {
    const { result, serveur, suspens } = await joindre()
    await act(async () => { suspens.partir(enJson({ fichier: { id: 'f', nom: 'ticket.jpg', type: 'image/jpeg', taille: 10 } }, 201)) })
    const modification = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? modification.reponse : undefined)
    await act(async () => { void result.current.envoyer() })
    act(() => { result.current.changer({ description: 'trop tard' }) })
    expect(result.current.champs.description).toBe('')
    await act(async () => { modification.partir(enJson({ error: 'erreur_serveur' }, 500)) })
    act(() => { result.current.changer({ description: 'à nouveau' }) })
    expect(result.current.champs.description).toBe('à nouveau')
  })
})
