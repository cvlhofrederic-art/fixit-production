/**
 * Notes de frais du design final, sans l'écran : une dépense n'est jamais créée deux fois, ni confondue avec une autre, et
 * une saisie gardée reste à son compte. Serveur simulé, données inventées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))

import { gardeDuBrouillon } from '@/components/dashboard/final/contas/brouillons'
import { creationSure, noterCellesVues } from '@/components/dashboard/final/contas/creationSure'
import { champsDeLaConta, type BrouillonConta } from '@/hooks/dashboard/useSaisieConta'
import { chargerMois, type SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { moisDe, type ContaEcran } from '@/lib/btp/contas'
import { enJson, installerServeurContas, uneConta, type AppelConta } from '../helpers/serveur-contas'

const SAISIE: SaisieConta = {
  date: '2026-11-20', categorie: 'peage', valeur: '4.5', fournisseur: 'Autoroute', description: '', chantierId: '', payePar: 'societe', membreId: '', nifEmpresa: 'true',
}
const jumelle = () => uneConta({ date: SAISIE.date, valeur: 4.5, fournisseur: SAISIE.fournisseur, fichiers: [], creeLe: new Date().toISOString() })
const creation = ({ methode }: AppelConta) => methode === 'POST'
/** La personne a la liste du mois sous les yeux. */
const voir = (compte: string, contas: readonly ContaEcran[]) => noterCellesVues(compte, moisDe(SAISIE.date), contas)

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

  /** Enregistrée sans justificatif ; ni sa réponse, ni la relecture n'arrivent. */
  const perdreSansTicket = async (compte: string) => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (creation(appel)) serveur.contas = [jumelle()]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    expect(await creationSure(compte, [])(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
    return serveur
  }

  describe('corrigée après une réponse perdue', () => {
    const ticket = new File([new Uint8Array(33)], 'ticket.jpg', { type: 'image/jpeg' })
    const autre = new File([new Uint8Array(44)], 'autre.jpg', { type: 'image/jpeg' })
    const corrigee = { ...SAISIE, valeur: '5.4', description: 'retour' }
    /** Enregistrée avec son ticket, sans les autres justificatifs ; ni sa réponse, ni la relecture n'arrivent. */
    const perdre = async (compte: string, fichiers = [ticket]) => {
      const serveur = installerServeurContas([])
      serveur.detourner = (appel) => {
        if (creation(appel)) serveur.contas = [{ ...jumelle(), fichiers: [{ id: 'depose', nom: 'ticket.jpg', type: 'image/jpeg', taille: ticket.size }] }]
        return Promise.reject<Response>(new TypeError('réseau coupé'))
      }
      expect(await creationSure(compte, [])(SAISIE, fichiers)).toEqual({ ok: false, code: 'reseau' })
      return serveur
    }

    it('la même change : pas de seconde, et ses justificatifs sont ceux de la saisie', async () => {
      const serveur = await perdre('corrigee')
      serveur.detourner = undefined
      expect(await creationSure('corrigee', [])(corrigee, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ valeur, description, fichiers }) => [valeur, description, fichiers.map(({ nom }) => nom)])).toEqual([[5.4, 'retour', ['autre.jpg']]])
    })

    it('le bureau y a joint un justificatif entre-temps : il reste, à côté de ceux de la saisie', async () => {
      const serveur = await perdre('bureau')
      serveur.detourner = undefined
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, fichiers: [...conta.fichiers, { id: 'joint-au-bureau', nom: 'bureau.pdf', type: 'application/pdf', taille: 77 }] }))
      expect(await creationSure('bureau', [])(corrigee, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas[0].fichiers.map(({ nom }) => nom)).toEqual(['bureau.pdf', 'autre.jpg'])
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

    it('déjà vue dans la liste, elle ne devient pas une autre dépense, même depuis un autre mois', async () => {
      const serveur = await perdre('vue')
      serveur.detourner = undefined
      voir('vue', serveur.contas)
      voir('vue', [])
      expect(await creationSure('vue', [])(corrigee, [])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 0], [4.5, 1]])
    })

    it('vue dans la liste, sa saisie ne se propose plus ; changée depuis, ou un justificatif non parti, elle reste', async () => {
      const propose = async (compte: string, valeur: string, fichiers = [ticket]) => {
        const serveur = await perdre(compte, fichiers)
        const garde = gardeDuBrouillon(compte, null, '2026-12-04', {})
        garde.garder({
          champs: { ...champsDeLaConta(null, SAISIE.date), valeur, fournisseur: SAISIE.fournisseur },
          photos: fichiers.map((fichier) => ({ cle: fichier.name, fichier, apercu: null })),
        })
        voir(compte, [])
        expect(garde.lire()?.champs.valeur).toBe(valeur)
        voir(compte, serveur.contas)
        return garde.lire()?.champs.valeur
      }
      expect(await propose('telle', '4,50')).toBeUndefined()
      expect(await propose('changee', '5,40')).toBe('5,40')
      expect(await propose('sans-second', '4,50', [ticket, autre])).toBe('4,50')
    })

    it('vue sans son second justificatif : l’essai suivant l’ajoute à la même', async () => {
      const serveur = await perdre('incomplete', [ticket, autre])
      serveur.detourner = undefined
      voir('incomplete', serveur.contas)
      expect(await creationSure('incomplete', [])(SAISIE, [ticket, autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['ticket.jpg', 'autre.jpg']])
    })

    it.each([
      ['renvoyée telle quelle, elle corrige la même', corrigee.valeur, [5.4]],
      ['remplacée, elle en fait une autre', '80', [80, 4.5]],
    ])('vue sans sa correction, qui n’est jamais arrivée : %s', async (cas, valeur, attendues) => {
      const serveur = await perdre(cas)
      serveur.detourner = ({ methode }) => (methode === 'PATCH' ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
      expect(await creationSure(cas, [])(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      serveur.detourner = undefined
      voir(cas, serveur.contas)
      expect(await creationSure(cas, [])({ ...corrigee, valeur }, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map((conta) => conta.valeur)).toEqual(attendues)
    })

    it('vue, puis une pareille avec un autre ticket : deux dépenses, chacune le sien', async () => {
      const serveur = await perdre('seconde')
      serveur.detourner = undefined
      voir('seconde', serveur.contas)
      await creationSure('seconde', [])(SAISIE, [autre])
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['autre.jpg'], ['ticket.jpg']])
    })

    it('la photo seule changée : la nouvelle remplace l’ancienne', async () => {
      const serveur = await perdre('photo')
      serveur.detourner = undefined
      await creationSure('photo', [])(SAISIE, [autre])
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['autre.jpg']])
    })

    it('la réponse de la correction se perd aussi : l’essai suivant corrige la même', async () => {
      const serveur = await perdre('deux-fois')
      let perdueEncore = true
      serveur.detourner = ({ methode, corps }) => {
        if (methode !== 'PATCH' || !perdueEncore) return undefined
        perdueEncore = false
        const { conta } = corps as { conta: SaisieConta }
        serveur.contas = serveur.contas.map((c) => ({ ...c, valeur: Number(conta.valeur), description: conta.description }))
        return Promise.reject<Response>(new TypeError('réseau coupé'))
      }
      expect(await creationSure('deux-fois', [])(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      expect(await creationSure('deux-fois', [])({ ...corrigee, valeur: '6' }, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[6, 1]])
    })

    it('retrouvée, puis supprimée par le bureau avant la correction : elle est créée', async () => {
      const serveur = await perdre('supprimee')
      let coupee = true
      serveur.detourner = ({ methode }) => {
        if (methode !== 'PATCH' || !coupee) return undefined
        coupee = false
        return Promise.reject<Response>(new TypeError('réseau coupé'))
      }
      expect(await creationSure('supprimee', [])(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      serveur.contas = []
      expect(await creationSure('supprimee', [])(corrigee, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 1]])
    })
  })

  it('remboursée avant sa correction : le refus se dit, et la dépense suivante part sans attendre', async () => {
    const serveur = await perdreSansTicket('remboursee')
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? enJson({ error: 'deja_rembourse' }, 403) : undefined)
    expect(await creationSure('remboursee', [])({ ...SAISIE, valeur: '5' }, [])).toEqual({ ok: false, code: 'deja_rembourse' })
    expect(await creationSure('remboursee', [])({ ...SAISIE, valeur: '80' }, [])).toMatchObject({ ok: true })
    expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([80, 4.5])
  })

  it('une pareille au nom d’un autre employé n’est pas prise pour elle', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [{ ...jumelle(), membreId: 'm1' }]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    expect(await creationSure('autre-employe', [])({ ...SAISIE, membreId: 'm2' }, [])).toEqual({ ok: false, code: 'reseau' })
    expect(await creationSure('meme-employe', [])({ ...SAISIE, membreId: 'm1' }, [])).toMatchObject({ ok: true })
  })

  it('appareil en avance d’une heure : l’heure est celle du serveur, la dépense est retrouvée', async () => {
    const serveur = installerServeurContas([])
    const heureDuServeur = new Date(Date.now() - 3_600_000)
    const dater = (reponse: Response) => { reponse.headers.set('date', heureDuServeur.toUTCString()); return reponse }
    serveur.detourner = (appel) => {
      if (!creation(appel)) return dater(enJson({ disponible: true, contas: serveur.contas }))
      serveur.contas = [{ ...jumelle(), creeLe: heureDuServeur.toISOString() }]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    await chargerMois('2026-11')
    expect(await creationSure('avance', [])(SAISIE, [])).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id } })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
    // L'appareil remis à l'heure, une dépense pareille de la veille n'est pas prise pour elle.
    serveur.detourner = () => { const reponse = enJson({ disponible: true, contas: [] }); reponse.headers.set('date', new Date().toUTCString()); return reponse }
    await chargerMois('2026-11')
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
