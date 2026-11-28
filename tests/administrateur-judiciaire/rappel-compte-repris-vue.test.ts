import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { vueComptesBancaires } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import type { ReglagesComptesCabinet } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'

/**
 * Rappel « solder puis clôturer » d'un compte repris de l'ancien syndic ou administrateur (décision du référent métier
 * du 28/11/2026, PR 848, point 6, choix A : « Le réactiver pour les comptes repris dont le solde d'ouverture est saisi,
 * dans une PR de suite »). La vue du panneau « Comptes bancaires du mandat » passe au contrôle du domaine le solde connu
 * du compte repris actif (solde d'ouverture plus les lignes importées datées après son jour, la valeur du tableau des
 * comptes) ; les autres comptes gardent le solde neutre. Sans solde d'ouverture lisible, le solde reste inconnu : le
 * rappel n'est pas lancé pour ce compte, et la vue le compte à part, comme avant.
 */

const AUJOURDHUI = '2026-06-04'
const RAPPEL = "Compte repris de l'ancien gestionnaire non soldé : virer le solde sur le compte du mandat puis le clôturer."
const CABINET: ReglagesComptesCabinet = { modeParDefaut: 'compte_separe_syndicat' }

type EcritureSolde = Pick<Ecriture, 'compte' | 'montant' | 'sens' | 'date'>
const ecriture = (compte: string, montant: number, sens: 'debit' | 'credit', date: Date): EcritureSolde => ({ compte, montant, sens, date })

const compte = (surcharge: Partial<Banque>): Banque => ({
  id: 'B1',
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  coproprieteId: 'C1',
  nature: 'courant',
  libelle: 'Compte principal',
  iban: null,
  actif: true,
  ...surcharge,
})
const repris = (id: string, surcharge: Partial<Banque> = {}): Banque =>
  compte({ id, nature: 'repris_ancien_gestionnaire', libelle: 'Ancien compte', ...surcharge })
const ouverture = (centimes: number, au = '2026-05-01') => ({ soldeOuvertureCentimes: centimes, soldeOuvertureAu: au })

const vue = (comptes: Banque[], ecritures: EcritureSolde[] = [], reglagesCabinet: ReglagesComptesCabinet | null = CABINET) =>
  vueComptesBancaires({ comptes, ecritures, reglagesCabinet, choixMandat: null, fondement: 'art. 46 — carence', aujourdhui: AUJOURDHUI })
const rappels = (rendue: ReturnType<typeof vue>) =>
  (rendue.controle?.anomalies ?? []).filter((anomalie) => anomalie.code === 'compte_repris_a_solder')

describe('rappel « solder puis clôturer » : comptes repris actifs au solde d’ouverture saisi', () => {
  it('solde connu non nul : le rappel d’origine revient, alerte de gestion sans texte cité', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(100_000))])
    expect(rendue.comptes[1].soldeCentimes).toBe(100_000)
    expect(rendue.controle?.anomalies).toEqual([{ code: 'compte_repris_a_solder', gravite: 'alerte', message: RAPPEL, fondement: null }])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })

  it('solde connu nul : aucun rappel, comptes conformes', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(0))])
    expect(rendue.comptes[1].soldeCentimes).toBe(0)
    expect(rendue.controle?.anomalies).toEqual([])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })

  it('le solde lu est celui du tableau : solde d’ouverture plus les lignes importées datées après son jour', () => {
    // 500,00 € à l'ouverture, virés sur le compte du mandat le 10/05 : le compte est soldé.
    const solde = vue([compte({}), repris('B2', ouverture(50_000))], [ecriture('512-B2', 500, 'credit', new Date(2026, 4, 10))])
    expect(solde.comptes[1].soldeCentimes).toBe(0)
    expect(rappels(solde)).toHaveLength(0)
    // Ouvert à zéro, puis une ligne importée après : le compte garde un solde.
    const regarni = vue([compte({}), repris('B2', ouverture(0))], [ecriture('512-B2', 200, 'debit', new Date(2026, 4, 10))])
    expect(regarni.comptes[1].soldeCentimes).toBe(20_000)
    expect(rappels(regarni)).toHaveLength(1)
    // Ligne datée du jour du solde d'ouverture ou d'avant : tenue pour déjà comprise, hors du solde, comme au tableau.
    const dejaComprise = vue([compte({}), repris('B2', ouverture(0))], [ecriture('512-B2', 200, 'debit', new Date(2026, 3, 20))])
    expect(dejaComprise.comptes[1]).toMatchObject({ soldeCentimes: 0, lignesAvantOuverture: 1 })
    expect(rappels(dejaComprise)).toHaveLength(0)
  })

  it('découvert (solde connu négatif) : le compte n’est pas soldé, le rappel est lancé', () => {
    expect(rappels(vue([compte({}), repris('B2', ouverture(-3_550))]))).toHaveLength(1)
  })

  it('un rappel par compte repris non soldé ; le compte repris soldé et le compte courant n’en donnent pas', () => {
    const rendue = vue([compte({ ...ouverture(250_000) }), repris('B2', ouverture(100_000)), repris('B3', ouverture(0)), repris('B4', ouverture(1))])
    expect(rappels(rendue)).toHaveLength(2)
    expect(rendue.controle?.anomalies).toHaveLength(2)
  })

  it('compte repris clôturé au solde non nul : hors des contrôles, aucun rappel', () => {
    const rendue = vue([compte({}), repris('B2', { actif: false, ...ouverture(100_000) })])
    expect(rendue.controle?.anomalies).toEqual([])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
  })
})

describe('rappel « solder puis clôturer » : comptes repris sans solde connu, comme avant', () => {
  it('sans solde d’ouverture : aucun rappel, même avec des lignes importées ; le compte est compté à part', () => {
    const rendue = vue([compte({}), repris('B2')], [ecriture('512-B2', 650, 'debit', new Date(2026, 4, 10))])
    expect(rendue.comptes[1].soldeCentimes).toBe(65_000)
    expect(rendue.controle?.anomalies).toEqual([])
    expect(rendue.reprisSansSoldeConnu).toBe(1)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })

  it('solde d’ouverture illisible (sans date ou mal formé) : solde inconnu, aucun rappel', () => {
    for (const illisible of [{ soldeOuvertureCentimes: 100_000 }, { soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '01/05/2026' }]) {
      const rendue = vue([compte({}), repris('B2', illisible)])
      expect(rendue.comptes[1].soldeOuvertureIllisible).toBe(true)
      expect(rendue.controle?.anomalies).toEqual([])
      expect(rendue.reprisSansSoldeConnu).toBe(1)
    }
  })

  it('les deux sortes de comptes repris ensemble : le rappel pour l’un, le solde inconnu compté pour l’autre', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(100_000)), repris('B3')])
    expect(rappels(rendue)).toHaveLength(1)
    expect(rendue.reprisSansSoldeConnu).toBe(1)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })
})

describe('rappel « solder puis clôturer » : mode appliqué non résolu', () => {
  it('aucun contrôle ne tourne : la vue compte les comptes repris au solde d’ouverture saisi, pour que l’écran le dise', () => {
    const comptes = [compte({}), repris('B2', ouverture(100_000)), repris('B3'), repris('B4', { actif: false, ...ouverture(100_000) })]
    const rendue = vue(comptes, [], null)
    expect(rendue.controle).toBeNull()
    expect(rendue.reprisRappelNonLance).toBe(1)
    expect(rendue.reprisSansSoldeConnu).toBe(1)
  })

  it('choix du mandat illisible : même chose', () => {
    const rendue = vueComptesBancaires({
      comptes: [repris('B2', ouverture(100_000))],
      ecritures: [],
      reglagesCabinet: CABINET,
      choixMandat: 'livret' as never,
      fondement: 'art. 46 — carence',
      aujourdhui: AUJOURDHUI,
    })
    expect(rendue.controle).toBeNull()
    expect(rendue.erreurMode).toBe('Mode de tenue inconnu : « livret ».')
    expect(rendue.reprisRappelNonLance).toBe(1)
  })
})
