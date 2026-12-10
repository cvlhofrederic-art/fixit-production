import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { vueComptesBancaires } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import type { ReglagesComptesCabinet } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Rappel « solder puis clôturer » d'un compte repris de l'ancien syndic ou administrateur (décision du référent métier
 * du 28/11/2026, PR 848, point 6, choix A : « Le réactiver pour les comptes repris dont le solde d'ouverture est saisi,
 * dans une PR de suite »). La vue du panneau « Comptes bancaires du mandat » passe au contrôle du domaine le solde connu
 * du compte repris actif (solde d'ouverture plus les lignes importées datées après son jour, la valeur du tableau des
 * comptes) ; les autres comptes passent sans solde (null). Sans solde d'ouverture lisible, le solde reste inconnu : le
 * rappel n'est pas lancé pour ce compte, et la vue le compte à part, comme avant.
 * Décisions du 02/12/2026 (page « Suites du 01/12 », #912, choix A) : le rappel commence par le nom du compte et donne son
 * solde (1) ; il dit « ancien syndic ou administrateur » (2) ; texte propre au compte qui tenait le fonds de travaux (3), au
 * compte soldé encore ouvert (8) et au découvert (9).
 */

const AUJOURDHUI = '2026-06-04'
// Apostrophes courbes dans tout le rappel, nature du compte comprise (réponses du référent métier du 07/12/2026, #959 · c4 (2)).
const REPRIS = 'Ancien compte : compte repris de l’ancien syndic ou administrateur'
/** Montant tel qu'il s'écrit dans le rappel : séparateur des milliers visible (espace insécable pleine). */
const euros = (montant: number) => formatEurosCentimes(montant).replaceAll('\u202f', '\u00a0')
const RAPPEL = (montant: number) => `${REPRIS} non soldé (${euros(montant)}). Virer le solde sur le compte du mandat puis le clôturer.`
const A_CLOTURER = `${REPRIS} soldé. Le clôturer.`
const FONDS_TENU = 'qui tenait le fonds de travaux. Vérifier s’il reste le compte séparé du fonds de travaux ; sinon,'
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
const messages = (rendue: ReturnType<typeof vue>) => (rendue.controle?.anomalies ?? []).map((anomalie) => anomalie.message)
const rappels = (rendue: ReturnType<typeof vue>) =>
  (rendue.controle?.anomalies ?? []).filter((anomalie) => anomalie.code === 'compte_repris_a_solder')

describe('rappel « solder puis clôturer » : comptes repris actifs au solde d’ouverture saisi', () => {
  it('solde connu non nul : le rappel nomme le compte et donne son solde, alerte de gestion sans texte cité', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(100_000))])
    expect(rendue.comptes[1].soldeCentimes).toBe(100_000)
    expect(rendue.controle?.anomalies).toEqual([{ code: 'compte_repris_a_solder', gravite: 'alerte', message: RAPPEL(1000), fondement: null }])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })

  it('compte sans libellé : le rappel commence par la nature du compte', () => {
    expect(messages(vue([compte({}), repris('B2', { libelle: '  ', ...ouverture(150_000) })]))).toEqual([
      `Compte repris de l’ancien syndic ou administrateur non soldé (${euros(1500)}). Virer le solde sur le compte du mandat puis le clôturer.`,
    ])
  })

  it('montant du rappel : séparateur des milliers visible, jamais une espace fine', () => {
    const [message] = messages(vue([compte({}), repris('B2', ouverture(150_000))]))
    expect(message).toContain('1\u00a0500,00')
    expect(message).not.toContain('\u202f')
  })

  it('solde connu nul, compte encore ouvert : rappel « clôturer » seul, une alerte de gestion (#912 point 8)', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(0))])
    expect(rendue.comptes[1].soldeCentimes).toBe(0)
    expect(rendue.controle?.anomalies).toEqual([
      { code: 'compte_repris_a_cloturer', gravite: 'alerte', message: A_CLOTURER, fondement: null },
    ])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
    expect(rendue.reprisRappelNonLance).toBe(0)
  })

  it('le solde lu est celui du tableau : solde d’ouverture plus les lignes importées datées après son jour', () => {
    // 500,00 € à l'ouverture, virés sur le compte du mandat le 10/05 : le compte est soldé.
    const solde = vue([compte({}), repris('B2', ouverture(50_000))], [ecriture('512-B2', 500, 'credit', new Date(2026, 4, 10))])
    expect(solde.comptes[1].soldeCentimes).toBe(0)
    expect(messages(solde)).toEqual([A_CLOTURER])
    // Ouvert à zéro, puis une ligne importée après : le compte garde un solde.
    const regarni = vue([compte({}), repris('B2', ouverture(0))], [ecriture('512-B2', 200, 'debit', new Date(2026, 4, 10))])
    expect(regarni.comptes[1].soldeCentimes).toBe(20_000)
    expect(rappels(regarni)).toHaveLength(1)
    // Ligne datée du jour du solde d'ouverture ou d'avant : tenue pour déjà comprise, hors du solde, comme au tableau.
    const dejaComprise = vue([compte({}), repris('B2', ouverture(0))], [ecriture('512-B2', 200, 'debit', new Date(2026, 3, 20))])
    expect(dejaComprise.comptes[1]).toMatchObject({ soldeCentimes: 0, lignesAvantOuverture: 1 })
    expect(messages(dejaComprise)).toEqual([A_CLOTURER])
  })

  it('découvert (solde connu négatif) : texte propre, rien à virer depuis ce compte (#912 point 9)', () => {
    const rendue = vue([compte({}), repris('B2', ouverture(-3_550))])
    expect(rappels(rendue)).toHaveLength(1)
    expect(messages(rendue)).toEqual([`${REPRIS} à découvert (${euros(-35.5)}). Régulariser le découvert puis le clôturer.`])
  })

  it('compte repris qui tenait le fonds de travaux : vérifier d’abord s’il en reste le compte séparé (#912 point 3)', () => {
    const tenait = (centimes: number) => messages(vue([compte({}), repris('B2', { tenaitFondsTravaux: true, ...ouverture(centimes) })]))
    expect(tenait(800_000)).toEqual([
      `${REPRIS} non soldé (${euros(8000)}), ${FONDS_TENU} virer son solde sur le nouveau compte séparé du fonds puis le clôturer.`,
    ])
    // Textes accordés des points 8 et 9 appliqués à ce compte : même vérification d'abord, sans quoi ils feraient clôturer
    // un compte que rien n'oblige à fermer (textes acceptés, décision du 03/12/2026, #912 point b1, choix A).
    expect(tenait(0)).toEqual([`${REPRIS} soldé, ${FONDS_TENU} le clôturer.`])
    // Le découvert est à régulariser dans tous les cas, que le compte reste celui du fonds ou non.
    expect(tenait(-3_550)).toEqual([
      `${REPRIS} à découvert (${euros(-35.5)}), qui tenait le fonds de travaux. Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux ; sinon, le clôturer.`,
    ])
  })

  it('un rappel par compte repris, chacun nommé ; le compte courant n’en donne pas', () => {
    const rendue = vue([
      compte({ ...ouverture(250_000) }),
      repris('B2', { libelle: 'Ancien compte courant', ...ouverture(100_000) }),
      repris('B3', { libelle: 'Ancien livret', ...ouverture(0) }),
      repris('B4', { libelle: 'Ancien compte avances', ...ouverture(1) }),
    ])
    expect(rappels(rendue)).toHaveLength(2)
    expect(messages(rendue).map((message) => message.split(' : ')[0])).toEqual(['Ancien compte courant', 'Ancien livret', 'Ancien compte avances'])
  })

  it('compte repris clôturé au solde non nul : hors des contrôles, aucun rappel', () => {
    const rendue = vue([compte({}), repris('B2', { actif: false, ...ouverture(100_000) })])
    expect(rendue.controle?.anomalies).toEqual([])
    expect(rendue.reprisSansSoldeConnu).toBe(0)
  })
})

/**
 * Réponses du référent métier du 07/12/2026, #959 · c4 (2), proposition validée : l'apostrophe de « s'il » était droite
 * dans le rappel comme dans la confirmation « Clôturer le compte », à côté d'apostrophes courbes ailleurs ; tout le
 * rappel passe en courbe, nature du compte comprise. Le nom saisi pour le compte reste tel qu'il a été saisi.
 */
describe('rappel « solder puis clôturer » : apostrophes courbes (#959 · c4 (2))', () => {
  it('aucune apostrophe droite, quel que soit le cas du compte, avec ou sans nom', () => {
    const cas = [
      ouverture(150_000),
      ouverture(0),
      ouverture(-3_550),
      { tenaitFondsTravaux: true, ...ouverture(800_000) },
      { tenaitFondsTravaux: true, ...ouverture(0) },
      { tenaitFondsTravaux: true, ...ouverture(-3_550) },
    ]
    for (const surcharge of cas)
      for (const libelle of ['Ancien compte', '  ']) {
        const [message] = messages(vue([compte({}), repris('B2', { ...surcharge, libelle })]))
        expect(message).toBeDefined()
        expect(message).not.toContain("'")
      }
  })

  it('le nom saisi pour le compte est repris tel quel', () => {
    const [message] = messages(vue([compte({}), repris('B2', { libelle: "Compte d'attente", ...ouverture(150_000) })]))
    expect(message.startsWith("Compte d'attente : compte repris de l’ancien syndic ou administrateur non soldé")).toBe(true)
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
