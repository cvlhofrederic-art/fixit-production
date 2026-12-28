/**
 * Notes de frais du design final, sans l'écran : une dépense n'est jamais créée deux fois, ni confondue avec une autre, et
 * une saisie gardée reste à son compte. Serveur simulé, données inventées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))

import { gardeDuBrouillon, nouvelleFenetre } from '@/components/dashboard/final/contas/brouillons'
import { creationSure, noterCellesVues } from '@/components/dashboard/final/contas/creationSure'
import { champsDeLaConta, type BrouillonConta } from '@/hooks/dashboard/useSaisieConta'
import { chargerMois, type SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import { moisDe, type ContaEcran } from '@/lib/btp/contas'
import { enJson, installerServeurContas, uneConta, type AppelConta } from '../helpers/serveur-contas'

const SAISIE: SaisieConta = {
  date: '2026-11-20', categorie: 'peage', valeur: '4.5', fournisseur: 'Autoroute', description: '', chantierId: '', payePar: 'societe', membreId: '', nifEmpresa: 'true',
}
const jumelle = (autre: Partial<ContaEcran> = {}) => uneConta({ date: SAISIE.date, valeur: 4.5, fournisseur: SAISIE.fournisseur, fichiers: [], creeLe: new Date().toISOString(), ...autre })
const creation = ({ methode }: AppelConta) => methode === 'POST'
/** Chaque compte n'a ici qu'une saisie, reprise d'un essai à l'autre. */
const origines: Record<string, object> = {}
const fenetreDe = (compte: string) => ({ origine: (origines[compte] ??= {}) })
const envoyer = (compte: string, { origine } = fenetreDe(compte)) => creationSure(compte, [], origine)
/** La personne a la liste du mois sous les yeux. */
const voir = (compte: string, contas: readonly ContaEcran[], mois = moisDe(SAISIE.date)) => noterCellesVues(compte, mois, contas)
/** La saisie, dans une fenêtre, avec d'autres champs et des photos. */
const brouillon = (champs: Partial<BrouillonConta['champs']> = {}, fichiers: readonly File[] = []): BrouillonConta => ({
  champs: { ...champsDeLaConta(null, SAISIE.date), valeur: '4,50', fournisseur: SAISIE.fournisseur, ...champs },
  photos: fichiers.map((fichier) => ({ cle: fichier.name, fichier, apercu: null })),
})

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
    const reponse = await envoyer('panne')(SAISIE, [])
    expect(reponse).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id }, nonEnvoyes: [] })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
  })

  it('deux péages pareils, coup sur coup, dans un mois que l’écran ne montre pas : le premier ne passe pas pour le second', async () => {
    const serveur = installerServeurContas([])
    const premiere = await envoyer('pareils')(SAISIE, [])
    serveur.contas = serveur.contas.map((conta) => ({ ...conta, creeLe: new Date().toISOString() }))
    serveur.detourner = (appel) => (creation(appel) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
    expect(premiere).toMatchObject({ ok: true })
    expect(await envoyer('pareils', { origine: {} })(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
  })

  it('l’accord du serveur arrive tronqué : elle est retrouvée', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [jumelle()]
      return new Response('{"conta":{"id":', { status: 201 })
    }
    expect(await envoyer('tronquee')(SAISIE, [])).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id } })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
  })

  /** Enregistrée sans justificatif ; ni sa réponse, ni la relecture n'arrivent. */
  const perdreSansTicket = async (compte: string) => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (creation(appel)) serveur.contas = [jumelle()]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    expect(await envoyer(compte)(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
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
      expect(await envoyer(compte)(SAISIE, fichiers)).toEqual({ ok: false, code: 'reseau' })
      return serveur
    }

    it('la même change : pas de seconde, et ses justificatifs sont ceux de la saisie', async () => {
      const serveur = await perdre('corrigee')
      serveur.detourner = undefined
      expect(await envoyer('corrigee')({ ...SAISIE, description: 'retour' }, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ valeur, description, fichiers }) => [valeur, description, fichiers.map(({ nom }) => nom)])).toEqual([[4.5, 'retour', ['autre.jpg']]])
    })

    it('le bureau y a joint un justificatif entre-temps : il reste, à côté de ceux de la saisie', async () => {
      const serveur = await perdre('bureau')
      serveur.detourner = undefined
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, fichiers: [...conta.fichiers, { id: 'joint-au-bureau', nom: 'bureau.pdf', type: 'application/pdf', taille: 77 }] }))
      expect(await envoyer('bureau')({ ...SAISIE, description: 'retour' }, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas[0].fichiers.map(({ nom }) => nom)).toEqual(['bureau.pdf', 'autre.jpg'])
    })

    it('enregistrée sans sa photo, et le bureau y a joint un justificatif : c’est elle, et sa photo s’y ajoute', async () => {
      const serveur = await perdre('interrompue')
      serveur.detourner = undefined
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, fichiers: [{ id: 'joint-au-bureau', nom: 'bureau.pdf', type: 'application/pdf', taille: 77 }] }))
      expect(await envoyer('interrompue')(SAISIE, [ticket])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['bureau.pdf', 'ticket.jpg']])
    })

    it('un justificatif que le serveur ne retire pas reste compté', async () => {
      const serveur = await perdre('garde')
      serveur.detourner = ({ methode }) => (methode === 'DELETE' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
      const reponse = await envoyer('garde')(corrigee, [])
      expect(reponse).toMatchObject({ ok: true, conta: { fichiers: [{ nom: 'ticket.jpg' }] } })
    })

    it('deux photos du même poids sont deux photos : la seconde part', async () => {
      const serveur = await perdre('jumelles')
      serveur.detourner = undefined
      await envoyer('jumelles')(SAISIE, [ticket, new File([new Uint8Array(33)], 'verso.jpg', { type: 'image/jpeg' })])
      expect(serveur.contas[0].fichiers).toHaveLength(2)
    })

    it('tant que le mois ne se relit pas, rien ne part', async () => {
      const serveur = await perdre('illisible')
      expect(await envoyer('illisible')(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      expect(serveur.appels.filter(creation)).toHaveLength(1)
    })

    it('déjà vue dans la liste, elle ne devient pas une autre dépense, même depuis un autre mois', async () => {
      const serveur = await perdre('vue')
      serveur.detourner = undefined
      voir('vue', serveur.contas)
      voir('vue', [])
      expect(await envoyer('vue')(corrigee, [])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 0], [4.5, 1]])
    })

    it('vue dans la liste, sa saisie ne se propose plus ; changée depuis, ou un justificatif non parti, elle reste', async () => {
      const propose = async (compte: string, valeur: string, fichiers = [ticket]) => {
        const serveur = await perdre(compte, fichiers)
        const garde = gardeDuBrouillon(compte, null, '2026-12-04', fenetreDe(compte))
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
      expect(await envoyer('incomplete')(SAISIE, [ticket, autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['ticket.jpg', 'autre.jpg']])
    })

    it.each([
      ['corrigée avant qu’on la voie dans la liste : la même, à jour', ['5,40'], [[5.4, 2]]],
      ['changée après : une autre', ['4,50', '5,40'], [[5.4, 2], [4.5, 1]]],
    ])('écran quitté, sa saisie gardée est %s', async (cas, valeurs, attendues) => {
      const serveur = await perdre(cas, [ticket, autre])
      serveur.detourner = undefined
      for (const valeur of valeurs) {
        gardeDuBrouillon(cas, null, '2026-12-04', fenetreDe(cas)).garder({
          champs: { ...champsDeLaConta(null, SAISIE.date), valeur, fournisseur: SAISIE.fournisseur },
          photos: [ticket, autre].map((fichier) => ({ cle: fichier.name, fichier, apercu: null })),
        })
        voir(cas, serveur.contas)
      }
      expect(await envoyer(cas)({ ...SAISIE, valeur: '5.4' }, [ticket, autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual(attendues)
    })

    it('vue dans la liste, elle garde ses justificatifs, même retirés ensuite de la saisie qui la corrige', async () => {
      const serveur = await perdre('garde-les-siens')
      serveur.detourner = undefined
      gardeDuBrouillon('garde-les-siens', null, '2026-12-04', fenetreDe('garde-les-siens')).garder({
        champs: { ...champsDeLaConta(null, SAISIE.date), valeur: '5,40', fournisseur: SAISIE.fournisseur }, photos: [],
      })
      voir('garde-les-siens', serveur.contas)
      await envoyer('garde-les-siens')({ ...SAISIE, valeur: '5.4' }, [])
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 1]])
    })

    it.each([
      ['enregistrée', async (compte: string) => { const serveur = installerServeurContas([]); await envoyer(compte)(SAISIE, [ticket]); return serveur }],
      ['vue dans la liste', async (compte: string) => { const serveur = await perdre(compte); serveur.detourner = undefined; voir(compte, serveur.contas); return serveur }],
    ])('une photo choisie avant de quitter l’écran finit de se préparer une fois la dépense %s : elle s’y ajoute, sans défaire ce que le bureau y a corrigé', async (compte, jusque) => {
      const serveur = await jusque(compte)
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, categorie: 'transport' }))
      expect(await envoyer(compte)(SAISIE, [autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ categorie, fichiers }) => [categorie, fichiers.map(({ nom }) => nom)])).toEqual([['transport', ['ticket.jpg', 'autre.jpg']]])
    })

    describe('datée d’un autre mois depuis la liste, puis sa photo revient', () => {
      const deplacer = async (compte: string) => {
        const serveur = installerServeurContas([])
        await envoyer(compte)(SAISIE, [])
        voir(compte, serveur.contas)
        serveur.contas = serveur.contas.map((conta) => ({ ...conta, date: '2026-10-20' }))
        voir(compte, serveur.contas, '2026-10')
        return serveur
      }

      it.each([
        ['elle s’y ajoute, et la date corrigée reste', '2026-10-20'],
        ['remise dans son mois par le bureau, elle s’y ajoute aussi', SAISIE.date],
      ])('%s', async (cas, date) => {
        const serveur = await deplacer(cas)
        serveur.contas = serveur.contas.map((conta) => ({ ...conta, date }))
        expect(await envoyer(cas)(SAISIE, [ticket])).toMatchObject({ ok: true, conta: { date }, nonEnvoyes: [] })
        expect(serveur.contas.map((conta) => [conta.date, conta.fichiers.length])).toEqual([[date, 1]])
      })

      it('supprimée depuis par le bureau : elle est créée, une fois', async () => {
        const serveur = await deplacer('deplacee-puis-supprimee')
        serveur.contas = []
        serveur.detourner = ({ methode, url }) => (methode === 'GET' && url.endsWith(moisDe(SAISIE.date)) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
        expect(await envoyer('deplacee-puis-supprimee')(SAISIE, [ticket])).toEqual({ ok: false, code: 'reseau' })
        serveur.detourner = undefined
        expect(await envoyer('deplacee-puis-supprimee')(SAISIE, [ticket])).toMatchObject({ ok: true, nonEnvoyes: [] })
        expect(serveur.contas.map((conta) => [conta.date, conta.fichiers.length])).toEqual([[SAISIE.date, 1]])
      })

      it('le réseau coupé : elle est connue, sa photo attend dans sa fiche, et rien ne se crée', async () => {
        const serveur = await deplacer('deplacee-sans-reseau')
        const avant = serveur.appels.filter(creation).length
        serveur.detourner = () => Promise.reject<Response>(new TypeError('réseau coupé'))
        expect(await envoyer('deplacee-sans-reseau')(SAISIE, [ticket])).toMatchObject({ ok: true, conta: { date: '2026-10-20' }, nonEnvoyes: [ticket] })
        expect(serveur.appels.filter((appel) => creation(appel) && appel.url.endsWith('/contas'))).toHaveLength(avant)
      })
    })

    it('retrouvée au second essai, puis reclassée par le bureau : une photo prête après coup s’y ajoute, sans défaire le classement', async () => {
      const serveur = await perdre('second-essai')
      serveur.detourner = undefined
      await envoyer('second-essai')(SAISIE, [ticket])
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, categorie: 'transport' }))
      expect(await envoyer('second-essai')(SAISIE, [ticket, autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ categorie, fichiers }) => [categorie, fichiers.length])).toEqual([['transport', 2]])
    })

    it('vue dans la liste sans son ticket, puis changée ; la liste relue ne la lie pas à la première : une autre', async () => {
      const serveur = await perdreSansTicket('changee-apres-vue')
      serveur.detourner = undefined
      const fenetre = gardeDuBrouillon('changee-apres-vue', null, '2026-12-04', fenetreDe('changee-apres-vue'))
      fenetre.garder(brouillon({}, [ticket]))
      voir('changee-apres-vue', serveur.contas)
      fenetre.garder(brouillon({ valeur: '5,40' }, [ticket]))
      voir('changee-apres-vue', serveur.contas)
      expect(await envoyer('changee-apres-vue')({ ...SAISIE, valeur: '5.4' }, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([5.4, 4.5])
    })

    it('vue dans la liste pendant que sa saisie, déjà en route, attend une autre photo : ses vignettes ne sont pas libérées', async () => {
      const liberer = vi.fn()
      vi.stubGlobal('URL', Object.assign(URL, { revokeObjectURL: liberer }))
      const serveur = await perdre('vignettes')
      const { champs, photos } = brouillon({}, [ticket])
      const enRoute = gardeDuBrouillon('vignettes', null, '2026-12-04', fenetreDe('vignettes'))
      enRoute.garder({ champs, photos: photos.map((jointe) => ({ ...jointe, apercu: 'blob:ticket' })) }, true)
      voir('vignettes', serveur.contas)
      expect(liberer).not.toHaveBeenCalled()
      enRoute.garder({ champs, photos: photos.map((jointe) => ({ ...jointe, apercu: 'blob:ticket' })) })
      voir('vignettes', serveur.contas)
      expect(liberer).toHaveBeenCalledWith('blob:ticket')
    })

    it('une autre saisie, commencée à part, ne la corrige pas', async () => {
      const serveur = await perdre('a-part')
      serveur.detourner = undefined
      expect(await envoyer('a-part', { origine: {} })(corrigee, [])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([5.4, 4.5])
    })

    it.each([
      ['renvoyée telle quelle, elle corrige la même', corrigee.valeur, [5.4]],
      ['remplacée, elle en fait une autre', '80', [80, 4.5]],
    ])('vue sans sa correction, qui n’est jamais arrivée : %s', async (cas, valeur, attendues) => {
      const serveur = await perdre(cas)
      serveur.detourner = ({ methode }) => (methode === 'PATCH' ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
      expect(await envoyer(cas)(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      serveur.detourner = undefined
      voir(cas, serveur.contas)
      expect(await envoyer(cas)({ ...corrigee, valeur }, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map((conta) => conta.valeur)).toEqual(attendues)
    })

    it('vue, puis une pareille commencée à part, avec un autre ticket : deux dépenses, chacune le sien', async () => {
      const serveur = await perdre('seconde')
      serveur.detourner = undefined
      voir('seconde', serveur.contas)
      await envoyer('seconde', { origine: {} })(SAISIE, [autre])
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['autre.jpg'], ['ticket.jpg']])
    })

    it('une pareille avec un autre ticket, qui n’est jamais partie : chacune retrouve la sienne', async () => {
      const serveur = await perdre('chacune-le-sien')
      const seconde = envoyer('chacune-le-sien', { origine: {} })
      serveur.detourner = (appel) => (creation(appel) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
      expect(await seconde(SAISIE, [autre])).toEqual({ ok: false, code: 'reseau' })
      serveur.detourner = undefined
      voir('chacune-le-sien', serveur.contas)
      expect(await seconde(SAISIE, [autre])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['autre.jpg'], ['ticket.jpg']])
    })

    it('une pareille sans ticket, qui n’est jamais partie : elle ne prend pas celle qui en porte un', async () => {
      const serveur = await perdre('sans-le-sien')
      const seconde = envoyer('sans-le-sien', { origine: {} })
      serveur.detourner = (appel) => (creation(appel) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
      expect(await seconde(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
      serveur.detourner = undefined
      expect(await envoyer('sans-le-sien')(SAISIE, [ticket])).toMatchObject({ ok: true })
      expect(await seconde(SAISIE, [])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([[], ['ticket.jpg']])
    })

    it('une photo ajoutée avant de la voir dans la liste, puis le bureau la reclasse : la photo s’y joint, le classement reste', async () => {
      const serveur = await perdre('reclassee')
      serveur.detourner = undefined
      gardeDuBrouillon('reclassee', null, '2026-12-04', fenetreDe('reclassee')).garder({
        champs: { ...champsDeLaConta(null, SAISIE.date), valeur: '4,50', fournisseur: SAISIE.fournisseur },
        photos: [ticket, autre].map((fichier) => ({ cle: fichier.name, fichier, apercu: null })),
      })
      voir('reclassee', serveur.contas)
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, categorie: 'transport' }))
      expect(await envoyer('reclassee')(SAISIE, [ticket, autre])).toMatchObject({ ok: true, nonEnvoyes: [] })
      expect(serveur.contas.map(({ categorie, fichiers }) => [categorie, fichiers.length])).toEqual([['transport', 2]])
    })

    it.each([
      ['sans qu’on ait vu la première', false],
      ['la première vue ensuite dans la liste', true],
    ])('même fournisseur, mais ni le montant ni le ticket : une autre, tapée par-dessus, %s', async (cas, vue) => {
      const serveur = await perdre(cas)
      serveur.detourner = undefined
      gardeDuBrouillon(cas, null, '2026-12-04', fenetreDe(cas)).garder(brouillon({ valeur: '35' }, [autre]))
      if (vue) voir(cas, serveur.contas)
      expect(await envoyer(cas)({ ...SAISIE, valeur: '35' }, [autre])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.map(({ nom }) => nom)])).toEqual([[35, ['autre.jpg']], [4.5, ['ticket.jpg']]])
    })

    it('la photo seule changée : la nouvelle remplace l’ancienne', async () => {
      const serveur = await perdre('photo')
      serveur.detourner = undefined
      await envoyer('photo')(SAISIE, [autre])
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
      expect(await envoyer('deux-fois')(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      expect(await envoyer('deux-fois')({ ...corrigee, valeur: '6' }, [ticket])).toMatchObject({ ok: true })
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
      expect(await envoyer('supprimee')(corrigee, [ticket])).toEqual({ ok: false, code: 'reseau' })
      serveur.contas = []
      expect(await envoyer('supprimee')(corrigee, [ticket])).toMatchObject({ ok: true })
      expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 1]])
    })
  })

  it('deux pareilles voulues : la saisie de la seconde a retrouvé la première, celle de la première en fait une autre', async () => {
    const serveur = await perdreSansTicket('deux-voulues')
    serveur.detourner = undefined
    await envoyer('deux-voulues', { origine: {} })(SAISIE, [])
    expect(serveur.contas).toHaveLength(1)
    await envoyer('deux-voulues')(SAISIE, [])
    expect(serveur.contas).toHaveLength(2)
  })

  it('deux pareilles perdues ensemble : chaque saisie reprend la sienne, même changée', async () => {
    const serveur = installerServeurContas([])
    const premiereReponse = Promise.withResolvers<Response>()
    const coupure = () => Promise.reject<Response>(new TypeError('réseau coupé'))
    let parties = 0
    serveur.detourner = (appel) => {
      if (creation(appel)) { parties += 1; return parties === 1 ? premiereReponse.promise : coupure() }
      return parties === 1 ? undefined : coupure()
    }
    const [premiere, seconde] = [{}, {}].map((origine) => envoyer('ensemble', { origine }))
    const premierEnvoi = premiere(SAISIE, [])
    await vi.waitFor(() => expect(parties).toBe(1))
    expect(await seconde(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
    premiereReponse.reject(new TypeError('réseau coupé'))
    expect(await premierEnvoi).toEqual({ ok: false, code: 'reseau' })
    expect(parties).toBe(2)
    serveur.detourner = undefined
    serveur.contas = [jumelle(), jumelle()]
    await seconde(SAISIE, [])
    await premiere({ ...SAISIE, valeur: '5.4' }, [])
    expect(serveur.contas.map(({ valeur }) => valeur).sort((x, y) => x - y)).toEqual([4.5, 5.4])
  })

  it.each([
    ['sans qu’on l’ait vue', false],
    ['vue ensuite dans la liste', true],
  ])('une tout autre saisie, tapée par-dessus la sienne %s : les deux restent', async (cas, vue) => {
    const serveur = await perdreSansTicket(cas)
    serveur.detourner = undefined
    gardeDuBrouillon(cas, null, '2026-12-04', fenetreDe(cas)).garder({ champs: { ...champsDeLaConta(null, SAISIE.date), valeur: '120', fournisseur: 'Quincaillerie' }, photos: [] })
    if (vue) voir(cas, serveur.contas)
    expect(await envoyer(cas)({ ...SAISIE, valeur: '120', fournisseur: 'Quincaillerie' }, [])).toMatchObject({ ok: true })
    expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([120, 4.5])
  })

  it.each([
    ['sans fournisseur ni ticket, seul le montant corrigé : c’est la même', '', { valeur: '5.4' }, [5.4]],
    ['sans fournisseur ni ticket, le montant et la catégorie changés : une autre', '', { valeur: '5.4', categorie: 'repas' }, [5.4, 4.5]],
    ['le montant et la catégorie corrigés, et le fournisseur à une espace près : c’est la même', 'Autoroute', { valeur: '5.4', categorie: 'repas', fournisseur: 'Autoroute ' }, [5.4]],
  ])('%s', async (cas, fournisseur, correction, attendues) => {
    const partie = { ...SAISIE, fournisseur }
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (creation(appel)) serveur.contas = [jumelle({ fournisseur: fournisseur || null })]
      throw new TypeError('réseau coupé')
    }
    const envoi = envoyer(cas)
    expect(await envoi(partie, [])).toEqual({ ok: false, code: 'reseau' })
    serveur.detourner = undefined
    expect(await envoi({ ...partie, ...correction }, [])).toMatchObject({ ok: true })
    expect(serveur.contas.map(({ valeur }) => valeur)).toEqual(attendues)
  })

  it.each([
    ['enregistrée', async (compte: string) => { const serveur = installerServeurContas([]); await envoyer(compte)(SAISIE, []); return serveur }],
    ['perdue puis vue dans la liste', perdreSansTicket],
  ])('une seconde pareille, commencée puis laissée : la première, %s, ne la fait pas oublier', async (cas, enregistrer) => {
    const serveur = await enregistrer(cas)
    voir(cas, serveur.contas)
    const seconde = gardeDuBrouillon(cas, null, '2026-12-04', { origine: {} })
    seconde.garder(brouillon())
    voir(cas, serveur.contas)
    expect(seconde.lire()?.champs.valeur).toBe('4,50')
  })

  describe('écran quitté pendant un envoi qui traîne', () => {
    /** Enregistrée ; sa réponse n'est pas encore là. */
    const enRoute = async (compte: string) => {
      const serveur = installerServeurContas([])
      const reponse = Promise.withResolvers<Response>()
      serveur.detourner = (appel) => {
        if (!creation(appel)) return undefined
        serveur.contas = [jumelle()]
        return reponse.promise
      }
      const envoi = envoyer(compte)(SAISIE, [])
      await vi.waitFor(() => expect(serveur.contas).toHaveLength(1))
      serveur.detourner = undefined
      return { serveur, envoi, perdre: () => { reponse.reject(new TypeError('réseau coupé')) } }
    }

    it('vue dans la liste et modifiée là, puis sa réponse se perd : la même, telle qu’on l’a laissée', async () => {
      const { serveur, envoi, perdre } = await enRoute('modifiee-en-route')
      voir('modifiee-en-route', serveur.contas)
      serveur.contas = serveur.contas.map((conta) => ({ ...conta, description: 'retour' }))
      perdre()
      expect(await envoi).toMatchObject({ ok: true, conta: { description: 'retour' } })
      expect(serveur.contas).toHaveLength(1)
    })

    it('pas encore vue, la même saisie recommencée : une seule', async () => {
      const { serveur, envoi, perdre } = await enRoute('recommencee')
      expect(await envoyer('recommencee', { origine: {} })(SAISIE, [])).toMatchObject({ ok: true })
      perdre()
      expect(await envoi).toMatchObject({ ok: true })
      expect(serveur.contas).toHaveLength(1)
    })
  })

  it('remboursée avant sa correction : le refus se dit, autant de fois qu’on insiste, et la dépense suivante part', async () => {
    const serveur = await perdreSansTicket('remboursee')
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? enJson({ error: 'deja_rembourse' }, 403) : undefined)
    for (let essai = 0; essai < 2; essai += 1) expect(await envoyer('remboursee')({ ...SAISIE, valeur: '5' }, [])).toEqual({ ok: false, code: 'deja_rembourse' })
    expect(await envoyer('remboursee')({ ...SAISIE, valeur: '80' }, [])).toMatchObject({ ok: true })
    expect(serveur.contas.map(({ valeur }) => valeur)).toEqual([80, 4.5])
  })

  it('une pareille au nom d’un autre employé n’est pas prise pour elle', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [{ ...jumelle(), membreId: 'm1' }]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    expect(await envoyer('autre-employe')({ ...SAISIE, membreId: 'm2' }, [])).toEqual({ ok: false, code: 'reseau' })
    expect(await envoyer('meme-employe')({ ...SAISIE, membreId: 'm1' }, [])).toMatchObject({ ok: true })
  })

  it.each([
    ['celle d’un collègue, arrivée entre-temps', () => ({ propre: false })],
    ['la sienne, enregistrée la veille depuis un autre appareil', () => ({ creeLe: new Date(Date.now() - 86_400_000).toISOString() })],
  ])('une pareille n’est pas prise pour elle : %s ; jamais arrivée, elle repart', async (cas, autrement) => {
    const serveur = installerServeurContas([{ ...jumelle(), ...autrement() }])
    serveur.detourner = (appel) => (creation(appel) ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
    expect(await envoyer(cas)(SAISIE, [])).toEqual({ ok: false, code: 'reseau' })
    serveur.detourner = undefined
    expect(await envoyer(cas)(SAISIE, [])).toMatchObject({ ok: true })
    expect(serveur.contas).toHaveLength(2)
  })

  it('une panne du serveur sans réponse lisible, après l’enregistrement : elle est retrouvée', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (!creation(appel)) return undefined
      serveur.contas = [jumelle()]
      return new Response('<html>délai dépassé</html>', { status: 504 })
    }
    expect(await envoyer('illisible-504')(SAISIE, [])).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id } })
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
    expect(await envoyer('avance')(SAISIE, [])).toMatchObject({ ok: true, conta: { id: serveur.contas[0].id } })
    expect(serveur.appels.filter(creation)).toHaveLength(1)
    // L'appareil remis à l'heure, une dépense pareille de la veille n'est pas prise pour elle.
    serveur.detourner = () => { const reponse = enJson({ disponible: true, contas: [] }); reponse.headers.set('date', new Date().toUTCString()); return reponse }
    await chargerMois('2026-11')
  })

  it('un refus n’est pas une perte : rien n’est relu, ni maintenant, ni au nouvel essai', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = () => enJson({ error: 'date_future' }, 400)
    expect(await envoyer('refus')(SAISIE, [])).toEqual({ ok: false, code: 'date_future' })
    serveur.detourner = undefined
    expect(await envoyer('refus')(SAISIE, [])).toMatchObject({ ok: true })
    expect(serveur.appels.map(({ methode }) => methode)).toEqual(['POST', 'POST'])
  })

  it('une réponse sans liste ne fait pas croire à une dépense enregistrée', async () => {
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => (creation(appel) ? enJson({ error: 'erreur_serveur' }, 500) : enJson({ disponible: true }))
    expect(await envoyer('sansListe')(SAISIE, [])).toEqual({ ok: false, code: 'erreur_serveur' })
  })
})

it('deux comptes sur le même appareil : la saisie de l’un ne s’ouvre pas chez l’autre', () => {
  const fenetres = { un: { origine: {} }, deux: { origine: {} } }
  const garde = (compte: keyof typeof fenetres) => gardeDuBrouillon(compte, null, '2026-12-04', fenetres[compte])
  const champs = { date: '2026-12-04', categorie: 'peage', valeur: '8', payePar: 'societe', nifEmpresa: true, chantierId: '', membreId: '', fournisseur: '', description: '' } as const
  garde('un').garder({ champs, photos: [] })
  expect(garde('deux').lire()).toBeUndefined()
  expect(garde('un').lire()?.champs.valeur).toBe('8')
  garde('un').garder({ champs: { ...champs, valeur: '' }, photos: [] })
  expect(garde('un').lire()).toBeUndefined()
})

it('une saisie refusée après coup n’efface pas celle qui a commencé entre-temps : chacune se rouvre à son tour', () => {
  const garde = () => gardeDuBrouillon('relais', null, '2026-12-04', { origine: {} })
  const saisie = (valeur: string): BrouillonConta => ({ champs: { ...champsDeLaConta(null, '2026-12-04'), valeur }, photos: [] })
  const [partie, suivante, derniere] = [garde(), garde(), garde()]
  suivante.garder(saisie('2'))
  partie.garder(saisie('1'))
  suivante.garder(saisie('22'))
  suivante.oublier()
  expect(derniere.lire()?.champs.valeur).toBe('1')
  derniere.oublier()
  expect(garde().lire()).toBeUndefined()
})

it('une fenêtre ouverte sur rien ne prend pas, en se fermant, la saisie revenue entre-temps : les deux attendent', () => {
  const garde = () => gardeDuBrouillon('revenue', null, '2026-12-04', { origine: {} })
  const saisie = (valeur: string): BrouillonConta => ({ champs: { ...champsDeLaConta(null, '2026-12-04'), valeur }, photos: [] })
  const [partie, ouverte, suivante, derniere] = [garde(), garde(), garde(), garde()]
  expect(ouverte.lire()).toBeUndefined()
  partie.garder(saisie('1'))
  expect(ouverte.lire()).toBeUndefined()
  ouverte.garder(saisie('2'))
  expect(suivante.lire()?.champs.valeur).toBe('2')
  suivante.oublier()
  expect(derniere.lire()?.champs.valeur).toBe('1')
})

describe('une photo encore en préparation', () => {
  const ouvrir = (compte: string) => {
    const fenetre = nouvelleFenetre(compte, null)
    return { origine: fenetre.origine, ...gardeDuBrouillon(compte, null, '2026-12-04', fenetre) }
  }
  const photo = (nom: string, taille: number) => new File([new Uint8Array(taille)], nom, { type: 'image/jpeg' })

  it('la saisie enregistrée qui l’attend ne se propose plus, et la suivante commence à part ; refusée, elle revient', () => {
    const premiere = ouvrir('en-attente')
    premiere.garder(brouillon(), true)
    const suivante = ouvrir('en-attente')
    expect(suivante.lire()).toBeUndefined()
    expect(suivante.origine).not.toBe(premiere.origine)
    premiere.garder(brouillon())
    expect(ouvrir('en-attente').lire()?.champs.valeur).toBe('4,50')
  })

  it.each([
    ['une note ajoutée : elle revient avec la note', { description: 'retour' }, { valeur: '4,50', description: 'retour' }],
    ['une tout autre dépense, tapée par-dessus : elle revient avec les siens', { valeur: '22', fournisseur: 'Quincaillerie' }, { valeur: '4,50', fournisseur: SAISIE.fournisseur }],
  ])('sa saisie reprise entre-temps dans une autre fenêtre, %s', (compte, changes, attendus) => {
    const premiere = ouvrir(compte)
    premiere.garder(brouillon())
    const reprise = ouvrir(compte)
    expect(reprise.lire()?.champs.valeur).toBe('4,50')
    reprise.garder(brouillon(changes))
    reprise.oublier()
    premiere.garder(brouillon({}, [photo('lente.jpg', 55)]))
    expect(ouvrir(compte).lire()).toMatchObject({ champs: attendus, photos: [{ cle: 'lente.jpg' }] })
  })

  /** Saisie reprise dans une seconde fenêtre, corrigée, enregistrée ; ni sa réponse, ni la relecture n'arrivent. */
  const corrigerPuisPerdre = async (compte: string) => {
    const premiere = ouvrir(compte)
    premiere.garder(brouillon())
    const reprise = ouvrir(compte)
    reprise.lire()
    reprise.garder(brouillon({ valeur: '5,40' }))
    const serveur = installerServeurContas([])
    serveur.detourner = (appel) => {
      if (creation(appel)) serveur.contas = [jumelle({ valeur: 5.4 })]
      return Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    reprise.oublier()
    expect(await envoyer(compte, reprise)({ ...SAISIE, valeur: '5.4' }, [])).toEqual({ ok: false, code: 'reseau' })
    serveur.detourner = undefined
    return { premiere, serveur }
  }

  it('la liste montre la dépense corrigée : la photo, revenue avec les anciens champs, la complète au lieu d’en faire une seconde', async () => {
    const { premiere, serveur } = await corrigerPuisPerdre('photo-revenue')
    premiere.garder(brouillon({}, [photo('lente.jpg', 55)]))
    voir('photo-revenue', serveur.contas)
    const suivante = ouvrir('photo-revenue')
    expect(suivante.lire()).toMatchObject({ champs: { valeur: '5,40' }, photos: [{ cle: 'lente.jpg' }] })
    expect(await envoyer('photo-revenue', suivante)({ ...SAISIE, valeur: '5.4' }, [photo('lente.jpg', 55)])).toMatchObject({ ok: true })
    expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[5.4, 1]])
  })

  it('la liste montre la dépense corrigée : la première version, restée dans sa fenêtre, ne se propose plus', async () => {
    const { premiere, serveur } = await corrigerPuisPerdre('ancienne-version')
    premiere.garder(brouillon())
    voir('ancienne-version', serveur.contas)
    expect(ouvrir('ancienne-version').lire()).toBeUndefined()
  })
})
