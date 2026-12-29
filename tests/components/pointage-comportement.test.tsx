/**
 * Ce que l'écran Pointage fait des heures d'un salarié : arrivée et départ automatiques, refus du serveur, réseau coupé,
 * minuit, téléphone en veille. Les mêmes gestes valent pour l'écran actuel et pour celui du design final, qui partagent
 * leur logique (usePointer.ts). Données fictives.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { banc, contexteRelie, DEPOT, VILLA } from '../helpers/banc-pointage'
import { toutOuvrir } from '../helpers/ecran-final'

vi.mock('@capgo/background-geolocation', async () => ({ BackgroundGeolocation: (await import('../helpers/banc-pointage')).banc.natif() }))
vi.mock('sonner', async () => ({ toast: (await import('../helpers/banc-pointage')).banc.messages() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (cle: string) => cle }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-d-essai' }))
vi.mock('@/lib/hooks/use-btp-data', async () => {
  const { useSyncExternalStore } = await import('react')
  const { banc: b } = await import('../helpers/banc-pointage')
  return {
    useBTPData: ({ table }: { table: string }) => ({
      items: useSyncExternalStore(b.abonner, () => b.lignes(table)), loading: false, coupee: false, error: null, refresh: async () => {}, ...b.ecritures(table),
    }),
    useBTPSettings: () => ({ settings: {}, loading: false }),
  }
})

import PointageFinal from '@/components/dashboard/final/pointage/PointageFinal'
import { PointageGeoSection } from '@/components/dashboard/PointageGeoSection'
import { messageErreurPointageManuel } from '@/components/dashboard/btp/pointage/textes'
import type { ContextePointage } from '@/lib/btp/pointage-regles'

const ARTISAN = { id: 'art-1', user_id: 'soc-a' } as never
const LUNDI = [2026, 10, 16] as const
const PREFERENCE = 'vitfix_btp_pointage_auto'

const ECRANS = [
  ['écran actuel', () => <PointageGeoSection artisan={ARTISAN} />],
  ['écran final', () => <PointageFinal artisan={ARTISAN} droits={toutOuvrir} documents={[]} rubrique="Rubrique" aller={() => {}} />],
] as const

/** Texte de l'écran, apostrophes et espaces ramenées à une seule forme. */
const lu = (): string => (document.body.textContent ?? '').replaceAll('’', "'").replace(/\s+/g, ' ')
const bouton = (nom: RegExp): HTMLElement => screen.getByRole('button', { name: nom })
const cliquer = (nom: RegExp): Promise<void> => act(async () => {
  fireEvent.click(bouton(nom))
  await vi.advanceTimersByTimeAsync(0)
})

afterEach(() => {
  cleanup()
  banc.retirer()
})

describe.each(ECRANS)('Pointer, %s', (_, ecran) => {
  const ouvrir = async (surcharge: Partial<ContextePointage> = {}, heure = 7, minute = 50) => {
    banc.installer(contexteRelie(surcharge), new Date(...LUNDI, heure, minute))
    render(ecran())
    await banc.avancer(1)
  }
  /** Pointage automatique allumé, téléphone hors des chantiers. */
  const suivre = async (surcharge?: Partial<ContextePointage>, heure?: number, minute?: number) => {
    await ouvrir(surcharge, heure, minute)
    await cliquer(/^Activer le pointage automatique/)
    await banc.position(5000)
  }
  /** Entre sur la villa et y reste jusqu'à la confirmation. */
  const arriver = async () => {
    await banc.position(0)
    await banc.avancer(31)
  }

  it('arrivée automatique : annoncée, comptée à rebours, puis envoyée une seule fois, datée de l’entrée', async () => {
    await suivre()
    const entree = Date.now()
    await banc.position(0)
    expect(lu()).toContain('Arrivée détectée sur Villa : pointage dans 30 s.')
    await banc.avancer(10)
    expect(lu()).toContain('pointage dans 20 s.')
    expect(banc.envois()).toHaveLength(0)
    await banc.avancer(120)
    expect(banc.envois()).toHaveLength(1)
    expect(banc.envois()[0]).toMatchObject({ action: 'arrivee', chantierId: VILLA.id, mode: 'geo_auto', observeA: entree })
    expect(lu()).toContain('Terminer le pointage')
  })

  it('aucune position ni distance ne part au serveur, ni ne reste sur le téléphone', async () => {
    await suivre()
    await arriver()
    await banc.position(400)
    await banc.avancer(70)
    const sorti = JSON.stringify([banc.envois(), { ...localStorage }])
    expect(banc.envois().map((e) => e.action)).toEqual(['arrivee', 'depart'])
    expect(sorti).not.toMatch(/latitude|longitude|distance|43\.3|5\.4/)
  })

  it('zone quittée avant la confirmation : rien n’est pointé', async () => {
    await suivre()
    await banc.position(0)
    await banc.avancer(20)
    await banc.position(400)
    await banc.avancer(120)
    expect(banc.envois()).toHaveLength(0)
  })

  it('départ automatique : compte à rebours ; retour dans la zone, le pointage continue ; sortie, un seul départ', async () => {
    await suivre()
    await arriver()
    await banc.position(400)
    expect(lu()).toContain('départ pointé dans 60 s')
    await banc.avancer(40)
    await banc.position(0)
    await banc.avancer(90)
    expect(banc.envois()).toHaveLength(1)
    const sortie = Date.now()
    await banc.position(400)
    await banc.avancer(180)
    expect(banc.envois().map((e) => e.action)).toEqual(['arrivee', 'depart'])
    expect(banc.envois()[1].observeA).toBe(sortie)
  })

  it('réseau coupé à l’arrivée : dit à l’écran, puis renvoyée avec la même heure d’entrée, sans doublon', async () => {
    await suivre()
    banc.refus = ['reseau']
    await arriver()
    expect(lu()).toContain('Pas de réseau : nouvel essai automatique dans quelques secondes.')
    await banc.avancer(120)
    const envois = banc.envois()
    expect(envois).toHaveLength(2)
    expect(envois[1].observeA).toBe(envois[0].observeA)
  })

  it('chantier retiré par le gérant entre-temps : la raison s’affiche et la liste est relue', async () => {
    await suivre()
    banc.contexte.chantiers = [DEPOT]
    banc.refus = ['chantier_non_affecte']
    const lectures = () => banc.journal.filter((l) => l.includes(' lecture ')).length
    const avant = lectures()
    await arriver()
    expect(lectures()).toBe(avant + 1)
    expect(lu()).toContain("Ce chantier ne vous est pas affecté (ou n'est plus en cours).")
    expect(lu()).not.toContain('Villa')
  })

  it('réseau coupé pendant un pointage à la main : rien n’est enregistré ni renvoyé, et c’est dit ; refait, il part', async () => {
    await ouvrir()
    banc.refus = ['reseau']
    await cliquer(/^Pointer ici.*Villa/)
    await banc.avancer(300)
    expect(banc.envois()).toHaveLength(1)
    expect(banc.journal.filter((l) => l.includes('Pas de réseau : rien n’a été enregistré. Vérifiez la connexion et réessayez.'))).toHaveLength(1)
    expect(banc.journal.join()).not.toContain('nouvel essai automatique')
    await cliquer(/^Pointer ici.*Villa/)
    expect(banc.envois().map((e) => e.mode)).toEqual(['manuel', 'manuel'])
    expect(lu()).toContain('Pointage à la main en cours')
  })

  it('pointage commencé à la main : quitter la zone ne le termine pas', async () => {
    await suivre()
    await cliquer(/^Pointer ici.*Villa/)
    await banc.position(0)
    await banc.position(5000)
    await banc.avancer(300)
    expect(banc.envois()).toHaveLength(1)
    expect(lu()).toContain('Pointage à la main en cours')
  })

  it('« Terminer » : un seul départ, puis la zone doit être quittée avant une nouvelle arrivée', async () => {
    await suivre()
    await arriver()
    await cliquer(/^Terminer le pointage/)
    expect(lu()).toContain('Pointage terminé sur Villa')
    await banc.position(0)
    await banc.avancer(300)
    expect(banc.envois().map((e) => [e.action, e.mode])).toEqual([['arrivee', 'geo_auto'], ['depart', 'manuel']])
  })

  it('« Terminer » cliqué deux fois pendant l’envoi : un seul départ', async () => {
    await ouvrir()
    await cliquer(/^Pointer ici.*Villa/)
    banc.delai = 4000
    await cliquer(/^Terminer le pointage/)
    expect(bouton(/^Terminer le pointage/)).toHaveProperty('disabled', true)
    fireEvent.click(bouton(/^Terminer le pointage/))
    await banc.avancer(10)
    expect(banc.envois()).toHaveLength(2)
  })

  it('téléphone en veille, réveillé loin du chantier : aucun départ inventé, la dernière présence part avec « Terminer »', async () => {
    await suivre()
    await arriver()
    banc.veille(180)
    await banc.position(5000)
    await banc.avancer(120)
    expect(banc.envois()).toHaveLength(1)
    await cliquer(/^Terminer le pointage/)
    expect(banc.envois()[1]).toMatchObject({ action: 'depart', mode: 'manuel', derniereVue: expect.any(Number) })
  })

  it('le chrono compte depuis l’arrivée, et l’heure passée en veille compte aussi', async () => {
    await ouvrir()
    await cliquer(/^Pointer ici.*Villa/)
    await banc.avancer(65)
    expect(lu()).toContain('00:01:05')
    banc.veille(60)
    await banc.avancer(1)
    expect(lu()).toContain('01:01:06')
  })

  it('minuit passé page ouverte : un départ refusé fait relire l’écran, qui signale le départ oublié', async () => {
    await ouvrir({}, 23, 50)
    await cliquer(/^Pointer ici.*Villa/)
    await banc.avancer(900)
    const oublie = { ...banc.contexte.historique[0], chantierNom: 'Villa' }
    Object.assign(banc.contexte, { pointageEnCours: null, pointagesOublies: [oublie] })
    banc.refus = ['aucun_pointage_en_cours']
    await cliquer(/^Terminer le pointage/)
    expect(lu()).toContain('Départ non pointé le 16 nov. (Villa)')
    expect(lu()).not.toContain('Terminer le pointage')
  })

  it('totaux du jour et de la semaine : la semaine commence le lundi', async () => {
    const jour = (date: string, heuresTravaillees: number) => ({
      id: `h-${date}`, chantierId: VILLA.id, chantierNom: 'Villa', date, heureArrivee: '08:00:00', heureDepart: '12:00:00', heuresTravaillees, mode: 'manuel',
    })
    await ouvrir({ historique: [jour('2026-11-16', 4), jour('2026-11-15', 7)] })
    expect(lu()).toMatch(/Aujourd'hui ?4 h( 00)? ?Cette semaine ?4 h/)
  })

  it('page fermée puis rouverte : le suivi reprend sur ce téléphone, sans second pointage', async () => {
    await suivre()
    await arriver()
    cleanup()
    render(ecran())
    await banc.avancer(1)
    await banc.position(0)
    await banc.avancer(120)
    expect(banc.envois()).toHaveLength(1)
    expect(localStorage.getItem(PREFERENCE)).toBe('1')
  })

  it('un seul suivi de position à la fois', async () => {
    await suivre()
    expect(banc.journal.filter((l) => l.endsWith('position suivie'))).toHaveLength(1)
  })

  it('distance de chaque chantier localisé : seulement une fois la position connue', async () => {
    await suivre()
    await banc.position(40)
    expect(lu()).toContain('40 m')
    expect(lu()).toContain('sans position GPS : pointage à la main')
  })

  it('iPhone : information lue avant d’activer ; activé, les seules positions des chantiers restent dans le téléphone', async () => {
    banc.installer(contexteRelie(), new Date(...LUNDI, 7, 50))
    banc.dansLAppli('ios')
    render(ecran())
    await banc.avancer(1)
    expect(banc.journal.filter((ligne) => ligne.includes('appli '))).toHaveLength(0)
    expect(lu()).toContain('Pointage téléphone en poche')
    await cliquer(/^Activer sur ce téléphone$/)
    await banc.avancer(1)
    expect(banc.zones.size).toBeGreaterThan(0)
    expect(banc.envois().map((envoi) => envoi.action)).toEqual(['appareil'])
    expect(JSON.stringify(banc.envois())).not.toMatch(/latitude|longitude|distance/i)
    await cliquer(/^Couper sur ce téléphone$/)
    await banc.avancer(1)
    expect(banc.zones.size).toBe(0)
  })

  it('iPhone : autorisation donnée seulement pendant l’utilisation, rien n’est activé et les réglages sont proposés', async () => {
    banc.installer(contexteRelie(), new Date(...LUNDI, 7, 50))
    banc.dansLAppli('ios')
    banc.toujours = false
    render(ecran())
    await banc.avancer(1)
    await cliquer(/^Activer sur ce téléphone$/)
    await banc.avancer(1)
    expect(bouton(/^Ouvrir les réglages$/)).toBeVisible()
    expect(banc.zones.size).toBe(0)
    expect(banc.envois()).toHaveLength(0)
  })

  /** Cinq minutes après un geste fait sans réseau : dit une fois, et rien n'est reparti tout seul. */
  const rienNeRepart = async (action: string) => {
    await banc.avancer(300)
    expect(banc.envois().map((envoi) => envoi.action)).toEqual([action])
    expect(banc.journal.filter((l) => l.includes('Pas de réseau : rien n’a été enregistré. Vérifiez la connexion et réessayez.'))).toHaveLength(1)
    expect(banc.journal.join()).not.toContain('nouvel essai automatique')
  }

  it('iPhone, réseau coupé pendant l’activation : rien n’est activé ni renvoyé, et c’est dit ; refaite, elle part', async () => {
    banc.installer(contexteRelie(), new Date(...LUNDI, 7, 50))
    banc.dansLAppli('ios')
    render(ecran())
    await banc.avancer(1)
    banc.refus = ['reseau']
    await cliquer(/^Activer sur ce téléphone$/)
    await rienNeRepart('appareil')
    expect(banc.zones.size).toBe(0)
    await cliquer(/^Activer sur ce téléphone$/)
    await banc.avancer(1)
    expect(banc.envois().map((envoi) => envoi.action)).toEqual(['appareil', 'appareil'])
    expect(banc.zones.size).toBeGreaterThan(0)
  })

  it('iPhone, coupé sans réseau : ce téléphone ne suit plus rien, et l’écran dit quoi faire ; fait, le serveur le sait', async () => {
    banc.installer(contexteRelie(), new Date(...LUNDI, 7, 50))
    banc.dansLAppli('ios')
    render(ecran())
    await banc.avancer(1)
    await cliquer(/^Activer sur ce téléphone$/)
    await banc.avancer(1)
    banc.refus = ['reseau']
    await cliquer(/^Couper sur ce téléphone$/)
    await banc.avancer(300)
    expect(banc.zones.size).toBe(0)
    expect(banc.envois().map((envoi) => envoi.action)).toEqual(['appareil', 'appareil_retirer'])
    const consigne = 'Pas de réseau : coupé sur ce téléphone seulement. Avec du réseau, réactivez-le puis coupez-le de nouveau.'
    expect(banc.journal.filter((l) => l.includes(consigne))).toHaveLength(1)
    expect(banc.journal.join()).not.toContain('nouvel essai automatique')
    expect(banc.contexte.appareilArrierePlan).not.toBeNull()
    await cliquer(/^Activer sur ce téléphone$/)
    await banc.avancer(1)
    await cliquer(/^Couper sur ce téléphone$/)
    await banc.avancer(1)
    expect(banc.contexte.appareilArrierePlan).toBeNull()
    expect(banc.zones.size).toBe(0)
    expect(banc.journal.filter((l) => l.includes('Pointage téléphone en poche coupé'))).toHaveLength(1)
  })

  it.each([['allumé', false], ['coupé', true]] as const)('gérant, pointage automatique %s sans réseau : le réglage ne bouge pas, et c’est dit ; refait, il part', async (_geste, actif) => {
    await ouvrir({ gerant: true, comptes: {}, affectationIndividuelle: true, pointageAutoActive: actif })
    await act(async () => { fireEvent.click(screen.getByText('Affectations')) })
    await banc.avancer(1)
    if (!actif) fireEvent.click(screen.getByLabelText(/J.ai informé mes salariés/))
    const basculer = () => act(async () => {
      fireEvent.click(screen.queryByRole('switch') ?? bouton(/^(Activer pour ma société|Désactiver)$/))
      await vi.advanceTimersByTimeAsync(0)
    })
    banc.refus = ['reseau']
    await basculer()
    await rienNeRepart('reglage_auto')
    expect(banc.contexte.pointageAutoActive).toBe(actif)
    await basculer()
    expect(banc.envois().map((envoi) => envoi.actif)).toEqual([!actif, !actif])
    expect(banc.contexte.pointageAutoActive).toBe(!actif)
  })

  it.each([['Android', 'android'], ['site', null]] as const)('%s : aucune carte « téléphone en poche »', async (_nom, plateforme) => {
    banc.installer(contexteRelie(), new Date(...LUNDI, 7, 50))
    if (plateforme) banc.dansLAppli(plateforme)
    render(ecran())
    await banc.avancer(1)
    expect(screen.queryByRole('button', { name: /^Activer sur ce téléphone$/ })).toBeNull()
    expect(lu()).not.toContain('Pointage téléphone en poche')
  })

  it('gérant qui change d’onglet : son pointage automatique continue', async () => {
    await suivre({ gerant: true, comptes: {}, affectationIndividuelle: true })
    await banc.position(0)
    await act(async () => { fireEvent.click(screen.getByText('Affectations')) })
    await banc.avancer(31)
    expect(banc.envois()).toHaveLength(1)
    expect(banc.journal.filter((l) => l.endsWith('position suivie'))).toHaveLength(1)
  })
})

it.each([
  ['français', false, 'Pas de réseau : rien n’a été enregistré. Vérifiez la connexion et réessayez.', 'Le pointage n’a pas été enregistré. Réessayez.'],
  ['portugais', true, 'Sem rede: nada foi registado. Verifique a ligação e tente de novo.', 'O registo não foi guardado. Tente novamente.'],
] as const)('pointage à la main refusé, en %s : sans réseau, ou pour une autre raison', (_langue, isPt, sansReseau, autre) => {
  expect(messageErreurPointageManuel('reseau', isPt)).toBe(sansReseau)
  expect(messageErreurPointageManuel('erreur', isPt)).toBe(autre)
})
