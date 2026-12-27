/**
 * Notes de frais du design final, sans l'écran : une dépense n'est jamais créée deux fois, ni confondue avec une autre, et
 * une saisie gardée reste à son compte. Serveur simulé, données inventées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))

import { gardeDuBrouillon } from '@/components/dashboard/final/contas/brouillons'
import { creationSure } from '@/components/dashboard/final/contas/creationSure'
import { champsDeLaConta, type BrouillonConta } from '@/hooks/dashboard/useSaisieConta'
import type { SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { enJson, installerServeurContas, uneConta, type AppelConta } from '../helpers/serveur-contas'

const SAISIE: SaisieConta = {
  date: '2026-11-20', categorie: 'peage', valeur: '4.5', fournisseur: 'Autoroute', description: '', chantierId: '', payePar: 'societe', membreId: '', nifEmpresa: 'true',
}
const jumelle = () => uneConta({ date: SAISIE.date, valeur: 4.5, fournisseur: SAISIE.fournisseur, fichiers: [], creeLe: new Date().toISOString() })
const creation = ({ methode }: AppelConta) => methode === 'POST'

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('création d’une dépense', () => {
  it('le serveur l’enregistre puis tombe en panne : elle est retrouvée au lieu de repartir', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [jumelle()]
      return enJson({ error: 'erreur_serveur' }, 500)
    }
    const reponse = await creationSure('panne', [])(SAISIE, [])
    expect(reponse).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id }, nonEnvoyes: [] })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
  })

  it('deux péages pareils, coup sur coup, dans un mois que l’écran ne montre pas : le premier ne passe pas pour le second', async () => {
    const serveur = installerServeurContas([])
    const creer = creationSure('pareils', [])
    const premiere = await creer(SAISIE, [])
    serveur.contas = serveur.contas.map((conta) => ({ ...conta, creeLe: new Date().toISOString() }))
    serveur.detourner = (appel) => (creation(appel) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
    expect(premiere).toMatchObject({ ok: true })
    expect(await creer(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
  })

  it('l’accord du serveur arrive tronqué : elle est retrouvée', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [jumelle()]
      return new Response('{"conta":{"id":', { status: 201 })
    }
    expect(await creationSure('tronquee', [])(SAISIE, [])).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id } })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
  })

  describe('corrigée après une réponse perdue', () => {
    const ticket = new File([new Uint8Array(33)], 'ticket.jpg', { type: 'image/jpeg' })
    const autre = new File([new Uint8Array(44)], 'autre.jpg', { type: 'image/jpeg' })
    const corrigee = { ...SAISIE, valeur: '5.4', description: 'retour' }
    /** Enregistrée avec son ticket ; ni sa réponse, ni la relecture n'arrivent. */
    const perdre = async (compte: string) => {
      const serveur = installerServeurContas([])
      serveur.detourner = (appel) => {
        if (creation(appel)) serveur.contas = [{ ...jumelle(), fichiers: [{ id: 'depose', nom: 'ticket.jpg', type: 'image/jpeg', taille: ticket.size }] }]
        return Promise.reject<Response>(new TypeError('réseau coupé'))
      }
      expect(await creationSure(compte, [])(SAISIE, [ticket])).toEqual({ ok: false, code: 'reseau' })
      return serveur
    }

    it('la même change : pas de seconde, et ses justificatifs sont ceux de la saisie', async () => {
      const serveur = await perdre('corrigee')
      serveur.detourner = undefined
      expect(await creationSure('corrigee', [])(corrigee, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ valeur, description, fichiers }) => [valeur, description, fichiers.map(({ nom }) => nom)])).toEqual([[5.4, 'retour', ['autre.jpg']]])
    })

    it('un justificatif que le serveur ne retire pas reste compté', async () => {
      const serveur = await perdre('garde')
      serveur.detourner = ({ methode }) => (methode === 'DELETE' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
      const reponse = await creationSure('garde', [])(corrigee, [])
      expect(reponse).toMatchObject({ ok: true, conta: { fichiers: [{ nom: 'ticket.jpg' }] } })
    })

    it('deux photos du même poids sont deux photos : la seconde part', async () => {
      const serveur = await perdre('jumelles')
      serveur.detourner = undefined
      await creationSure('jumelles', [])(SAISIE, [ticket, new File([new Uint8Array(33)], 'verso.jpg', { type: 'image/jpeg' })])
      expect(serveur.contas[0].fichiers).toHaveLength(2)
    })

    it('tant que le mois ne se relit pas, rien ne part', async () => {
      const serveur = await perdre('illisible')
      expect(await creationSure('illisible', [])(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      expect(serveur.appels.filter(creation)).toHaveLength(1)
    })

    it('déjà vue dans la liste, elle ne devient pas une autre dépense', async () => {
      const serveur = await perdre('vue')
      serveur.detourner = undefined
      expect(await creationSure('vue', serveur.contas)(corrigee, [])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([5.4, 4.5])
    })
  })

  it('un refus n’est pas une perte : rien n’est relu', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = () => enJson({ error: 'date_future' }, 400)
    expect(await creationSure('refus', [])(SAISIE, [])).toEqual({ ok: false, code: 'date_future' })
    expect(serveur.appels).toHaveLength(1)
  })

  it('une réponse sans liste ne fait pas croire à une dépense enregistrée', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => (creation(appel) ? enJson({ error: 'erreur_serveur' }, 500) : enJson({ disponible: true }))
    expect(await creationSure('sansListe', [])(SAISIE, [])).toEqual({ ok: false, code: 'erreur_serveur' })
  })
})

it('deux comptes sur le même appareil : la saisie de l’un ne s’ouvre pas chez l’autre', () => {
  const fenetres: Record<string, object> = { un: {}, deux: {} }
  const garde = (compte: string) => gardeDuBrouillon(compte, null, '2026-12-04', fenetres[compte])
  const champs = { date: '2026-12-04', categorie: 'peage', valeur: '8', payePar: 'societe', nifEmpresa: true, chantierId: '', membreId: '', fournisseur: '', description: '' } as const
  garde('un').garder({ champs, photos: [] })
  expect(garde('deux').lire()).toBeUndefined()
  expect(garde('un').lire()?.champs.valeur).toBe('8')
  garde('un').garder({ champs: { ...champs, valeur: '' }, photos: [] })
  expect(garde('un').lire()).toBeUndefined()
})

it('une saisie refusée après coup n’efface pas celle qui a commencé entre-temps : chacune se rouvre à son tour', () => {
  const garde = (fenetre: object) => gardeDuBrouillon('relais', null, '2026-12-04', fenetre)
  const saisie = (valeur: string): BrouillonConta => ({ champs: { ...champsDeLaConta(null, '2026-12-04'), valeur }, photos: [] })
  const [partie, suivante, derniere] = [garde({}), garde({}), garde({})]
  suivante.garder(saisie('2'))
  partie.garder(saisie('1'))
  suivante.garder(saisie('22'))
  suivante.oublier()
  expect(derniere.lire()?.champs.valeur).toBe('1')
  derniere.oublier()
  expect(garde({}).lire()).toBeUndefined()
})
