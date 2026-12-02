import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { analyserReleve, avecSoldeOuverture } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { avertissementCompteRecree } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/compte-recree'
import { comptesLisibles, type EcritureSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque } from '@/lib/administrateur-judiciaire/db/schema'
import { soldeCompteBancaireCentimes } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'

/**
 * Compte clôturé puis recréé avec le même IBAN (q858b-01, #858 · b1, choix A, décision du 02/12/2026) : le calcul des
 * soldes ne change pas ; un avertissement dit de saisir le solde d'ouverture de la fiche recréée. Fonctions pures,
 * données fictives.
 */

const IBAN = 'FR7612345000100001234567849'
const IBAN_AUTRE = 'FR7630006000011234567890189'

const banque = (id: string, surcharge: Partial<Banque> = {}): Banque => ({
  id,
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  coproprieteId: 'C2',
  nature: 'courant',
  libelle: 'Compte principal',
  iban: IBAN,
  actif: false,
  ...surcharge,
})

const ecriture = (banqueId: string, jour: string, montant: number): EcritureSolde => {
  const [annee, mois, date] = jour.split('-').map(Number)
  return { compte: `512-${banqueId}`, date: new Date(annee, mois - 1, date), montant: Math.abs(montant), sens: montant >= 0 ? 'debit' : 'credit' }
}

/** Exemple de la page de validation : + 1 000,00 le 05/05 et − 300,00 le 12/05 sur la fiche clôturée. */
const LIGNES_CLOTURE = [ecriture('B1', '2026-05-12', -300), ecriture('B1', '2026-05-05', 1000)]

const avertir = (banques: readonly Banque[], ecritures: readonly EcritureSolde[] = LIGNES_CLOTURE, iban: string | null = IBAN) =>
  avertissementCompteRecree(iban, comptesLisibles(banques, ecritures), ecritures)

const TITRE = 'Un compte clôturé a le même IBAN : « Compte principal ».'
const CONSEIL =
  'L’argent resté sur lui ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque à la fin du 12/05/2026 (dernier jour connu du compte clôturé).'

describe('avertissement du compte recréé (avertissementCompteRecree)', () => {
  it('compte clôturé du même IBAN qui porte des lignes : dit de saisir le solde d’ouverture, à la fin du dernier jour connu', () => {
    expect(avertir([banque('B1')])).toEqual({ titre: TITRE, conseil: CONSEIL })
  })

  it('même IBAN écrit autrement (espaces, minuscules), d’un côté ou de l’autre : reconnu', () => {
    expect(avertir([banque('B1')], LIGNES_CLOTURE, 'fr76 1234 5000 1000 0123 4567 849')?.titre).toBe(TITRE)
    expect(avertir([banque('B1', { iban: 'FR76 1234 5000 1000 0123 4567 849' })])?.titre).toBe(TITRE)
  })

  it('aucun IBAN, IBAN en cours de saisie ou autre IBAN : aucun avertissement', () => {
    expect(avertir([banque('B1')], LIGNES_CLOTURE, null)).toBeNull()
    expect(avertir([banque('B1')], LIGNES_CLOTURE, '  ')).toBeNull()
    expect(avertir([banque('B1')], LIGNES_CLOTURE, 'FR7612345')).toBeNull()
    expect(avertir([banque('B1', { iban: IBAN_AUTRE })])).toBeNull()
    // Deux fiches sans IBAN ne sont pas le même compte.
    expect(avertir([banque('B1', { iban: null })], LIGNES_CLOTURE, null)).toBeNull()
  })

  it('fiche active du même IBAN (fiche en double) : ce n’est pas un compte recréé, aucun avertissement', () => {
    expect(avertir([banque('B1', { actif: true })])).toBeNull()
  })

  it('compte clôturé sans ligne ni solde d’ouverture : aucun argent connu sur lui, aucun avertissement', () => {
    expect(avertir([banque('B1')], [])).toBeNull()
    expect(avertir([banque('B1')], [ecriture('B9', '2026-05-12', 10)])).toBeNull()
  })

  it('compte clôturé au solde d’ouverture saisi : sa date compte, la plus tardive des deux est dite', () => {
    const ouverture = (au: string) => banque('B1', { soldeOuvertureCentimes: 50_000, soldeOuvertureAu: au })
    expect(avertir([ouverture('2026-04-30')], [])?.conseil).toContain('à la fin du 30/04/2026')
    expect(avertir([ouverture('2026-04-30')])?.conseil).toContain('à la fin du 12/05/2026')
    expect(avertir([ouverture('2026-05-31')])?.conseil).toContain('à la fin du 31/05/2026')
  })

  it('plusieurs comptes clôturés du même IBAN : ceux qui ont servi sont nommés, au pluriel ; la date la plus tardive est dite', () => {
    const autre = banque('B2', { libelle: '', nature: 'repris_ancien_gestionnaire' })
    const vide = banque('B3', { libelle: 'Jamais servi' })
    expect(avertir([banque('B1'), autre, vide], [...LIGNES_CLOTURE, ecriture('B2', '2026-03-31', 80)])).toEqual({
      titre: "Des comptes clôturés ont le même IBAN : « Compte principal », « Compte repris de l'ancien syndic ou administrateur ».",
      conseil:
        'L’argent resté sur eux ne compte pas ici. Saisir le solde d’ouverture de ce compte : le solde du relevé de la banque à la fin du 12/05/2026 (dernier jour connu des comptes clôturés).',
    })
  })

  it('exemple de la page de validation : le solde du relevé saisi à la date dite donne le solde de la banque, sans changer le calcul', () => {
    const recree = [ecriture('B2', '2026-05-20', 500)]
    // Sans solde d'ouverture : 500,00 (la banque dit 1 200,00). Avec 700,00 à la fin du 12/05 : 1 200,00.
    expect(soldeCompteBancaireCentimes(recree, 'B2', null, '2026-05-31')).toBe(50_000)
    expect(soldeCompteBancaireCentimes(recree, 'B2', { centimes: 70_000, au: '2026-05-12' }, '2026-05-31')).toBe(120_000)
  })
})

describe('analyse d’un relevé : avertissements qui suivent le solde d’ouverture du compte, recalculés à l’affichage (avecSoldeOuverture)', () => {
  const CSV = ['Date;Libellé;Montant', '05/05/2026;VIR CHARGES;1000,00', '12/05/2026;PRLV EAU;-300,00', '20/05/2026;VIR MAI;500,00'].join('\n')
  const analyse = analyserReleve({
    texte: CSV,
    compte: { id: 'B2', iban: IBAN },
    lignesBanque: LIGNES_CLOTURE.map((ligne) => ({ ...ligne, libelle: ligne.sens === 'debit' ? 'VIR CHARGES' : 'PRLV EAU' })),
    personnes: [],
    comptes: [
      { id: 'B1', libelle: 'Compte principal', cloture: true, iban: IBAN },
      { id: 'B2', libelle: 'Compte recréé', cloture: false, iban: IBAN },
    ],
  })
  const recree = { titre: TITRE, conseil: CONSEIL }
  const RECREE = `${TITRE} ${CONSEIL} Le faire avec « Modifier », dans « Comptes bancaires du mandat ».`

  it('calcul inchangé (q858-08 C) : les deux lignes déjà sur la fiche clôturée restent écartées', () => {
    expect(analyse.doublons).toHaveLength(2)
    expect(analyse.retenues.map((ligne) => ligne.libelle)).toEqual(['VIR MAI'])
    expect(analyse.avertissements).toEqual([])
  })

  it('compte sans solde d’ouverture, compte clôturé du même IBAN : l’avertissement s’ajoute aux autres', () => {
    expect(avecSoldeOuverture(analyse, null, recree).avertissements).toEqual([RECREE])
    const avecAutre = { ...analyse, avertissements: ['Autre avertissement.'] }
    expect(avecSoldeOuverture(avecAutre, null, recree).avertissements).toEqual(['Autre avertissement.', RECREE])
    // L'analyse reçue n'est pas modifiée : le calcul repart d'elle à chaque affichage.
    expect(analyse.avertissements).toEqual([])
  })

  it('solde d’ouverture saisi : l’avertissement du compte recréé disparaît, celui des lignes déjà comprises le remplace s’il y en a', () => {
    expect(avecSoldeOuverture(analyse, { centimes: 70_000, au: '2026-05-12' }, recree).avertissements).toEqual([])
    expect(avecSoldeOuverture(analyse, { centimes: 120_000, au: '2026-05-20' }, recree).avertissements).toEqual([
      '1 ligne datée au plus tard du 20/05/2026, date du solde d’ouverture du compte : tenue pour déjà comprise dans ce solde, elle n’entrera pas dans le solde du compte.',
    ])
  })

  it('solde d’ouverture déplacé ou retiré après l’analyse : l’avertissement des lignes déjà comprises suit', () => {
    const au = (jour: string) => avecSoldeOuverture(analyse, { centimes: 1, au: jour }, null).avertissements
    expect(au('2026-05-19')).toEqual([])
    expect(au('2026-05-20')).toHaveLength(1)
    expect(avecSoldeOuverture(analyse, null, null)).toBe(analyse)
  })
})
