/**
 * Données d'entrée des parcours E2E du second lot (e2e-judiciaire/donnees-fictives.ts), vérifiées en local avec le code
 * de l'application, avant leur première exécution sur le build de production en CI : relevés de test réduits au compte
 * autorisé, montants attendus à l'écran, ordonnances fictives lues en entier par Fixy, dates de la requête en prorogation.
 * Le fichier de données n'importe rien de l'application (garde-fou e2e-judiciaire-garde-fous.test.ts) : c'est ici que ses
 * valeurs sont confrontées à elle.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { LIBELLES_FORMAT_RELEVE } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { saisieDuSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { ajouterMois, dateIsoVersFr, joursAvantDateFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { analyserTexteOrdonnance } from '@/lib/administrateur-judiciaire/domain/fixy/lecture-ordonnance'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { MOTIFS_ANNULATION_RELEVE } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import type { ReleveCompte } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { situationProrogation } from '@/lib/administrateur-judiciaire/domain/prorogation-mission'
import { lireDateDemandeProrogation } from '@/lib/administrateur-judiciaire/domain/saisie-mandat'
import {
  camtDuSeulCompte,
  cfonbDuSeulCompte,
  FONDEMENT_ORDONNANCES,
  IBAN_RELEVES,
  JOUR_DEMONSTRATION_ISO,
  JOUR_REEL_ISO,
  MISSIONS_DEMONSTRATION,
  MOTIF_ANNULATION,
  ORDONNANCE_ECHEANCE_PROCHE,
  ORDONNANCE_EXPIREE,
  RELEVE_CAMT,
  RELEVE_CFONB,
  REQUETE_APRES_TERME,
  REQUETE_AVANT_TERME,
  regexMontant,
  SOLDE_SAISI,
} from '../../e2e-judiciaire/donnees-fictives'

const RACINE = process.cwd()
const DOSSIER_RELEVES = join(RACINE, 'tests', 'administrateur-judiciaire', 'fixtures', 'releves')
const CFONB = readFileSync(join(DOSSIER_RELEVES, 'releve-nominal.cfonb120.txt'), 'latin1')
const CAMT = readFileSync(join(DOSSIER_RELEVES, 'releve-nominal.camt053.xml'), 'utf8')
const IBAN = IBAN_RELEVES.replaceAll(' ', '')

/** Somme des mouvements de relevés, en centimes. */
const centimesDesLignes = (releves: readonly ReleveCompte[]): number =>
  releves.flatMap((releve) => releve.mouvements).reduce((total, mouvement) => total + mouvement.montantMineur, 0)

/** Montant tel que l'écran l'affiche (formatEurosCentimes, comme eurosArrete). */
const affiche = (centimes: number): string => formatEurosCentimes(centimes / 100)

describe('jours figés', () => {
  it('ceux de fixtures.ts (DATE_REELLE, DATE_DEMONSTRATION)', () => {
    const fixtures = readFileSync(join(RACINE, 'e2e-judiciaire', 'fixtures.ts'), 'utf8')
    expect(fixtures).toContain(`DATE_REELLE = new Date('${JOUR_REEL_ISO}T`)
    expect(fixtures).toContain(`DATE_DEMONSTRATION = new Date('${JOUR_DEMONSTRATION_ISO}T`)
  })
})

describe('missions de la base de démonstration', () => {
  const copro = (nom: string) => DEMO_COPROPRIETES.find((candidate) => candidate.nom === nom)

  it('mission expirée au jour de la démonstration, requête en prorogation déposée avant son terme', () => {
    const { nom, rg, echeance, requeteDeposeeLe } = MISSIONS_DEMONSTRATION.expiree
    expect(copro(nom)).toMatchObject({ rg, echeance, prorogationDemandeeLe: requeteDeposeeLe })
    expect(joursAvantDateFr(echeance, JOUR_DEMONSTRATION_ISO)).toBeLessThan(0)
    expect(situationProrogation(copro(nom) as NonNullable<ReturnType<typeof copro>>).cas).toBe('requete_avant_terme')
  })

  it('mission à moins de 90 jours de son échéance (« Convoquer l’AG »)', () => {
    const { nom, echeance, joursRestants } = MISSIONS_DEMONSTRATION.proche
    expect(copro(nom)).toMatchObject({ echeance })
    expect(joursAvantDateFr(echeance, JOUR_DEMONSTRATION_ISO)).toBe(joursRestants)
    expect(joursRestants).toBeLessThanOrEqual(90)
  })
})

describe('regexMontant', () => {
  it('lit les montants de l’écran (espaces insécables, signe moins), et seulement eux', () => {
    expect(affiche(125000)).toMatch(regexMontant('1 250,00'))
    expect(affiche(-12706)).toMatch(regexMontant('-127,06'))
    expect('−127,06 €').toMatch(regexMontant('-127,06'))
    expect(affiche(12706)).not.toMatch(regexMontant('-127,06'))
    expect(affiche(-12706)).not.toMatch(regexMontant('127,06'))
    expect(affiche(1125000)).not.toMatch(regexMontant('1 250,00'))
  })
})

describe('relevé CFONB 120 de test, réduit au compte autorisé', () => {
  const entier = lireReleve(CFONB, { comptesAttendus: [IBAN] })
  const lecture = lireReleve(cfonbDuSeulCompte(CFONB), { comptesAttendus: [IBAN] })
  const [premier, dernier] = [lecture.releves[0], lecture.releves.at(-1) as ReleveCompte]

  it('le fichier entier porte un autre compte (son relevé serait refusé) ; réduit, rien n’est refusé', () => {
    expect(entier.erreurs).toHaveLength(1)
    expect(lecture.format).toBe('cfonb120')
    expect(lecture.erreurs).toEqual([])
    expect(lecture.releves).toHaveLength(RELEVE_CFONB.releves)
    expect(lecture.lignes).toHaveLength(RELEVE_CFONB.lignes)
  })

  it('solde d’ouverture proposé : ancien solde du premier relevé, à sa date', () => {
    expect(affiche(premier.soldeOuvertureMineur)).toMatch(regexMontant(RELEVE_CFONB.ouverture.montant))
    // Texte du champ après « Reprendre ce solde » (CompteBancaireModal.tsx, eurosSaisis : deux décimales, sans séparateur).
    expect((premier.soldeOuvertureMineur / 100).toFixed(2).replace('.', ',')).toBe(RELEVE_CFONB.ouverture.saisie)
    expect(premier.dateOuverture).toBe(RELEVE_CFONB.ouverture.auIso)
    expect(dateIsoVersFr(premier.dateOuverture)).toBe(RELEVE_CFONB.ouverture.au)
  })

  it('soldes du compte : lignes seules, puis avec le solde d’ouverture repris, puis le second relevé annulé', () => {
    const lignes = centimesDesLignes(lecture.releves)
    // Toutes les lignes comptent après un solde d'ouverture repris (lignes datées après son jour) ou saisi.
    for (const mouvement of lecture.releves.flatMap((releve) => releve.mouvements)) {
      expect(mouvement.date > RELEVE_CFONB.ouverture.auIso).toBe(true)
      expect(mouvement.date > SOLDE_SAISI.auIso).toBe(true)
    }
    expect(affiche(50000 + lignes)).toMatch(regexMontant(SOLDE_SAISI.plusReleveCfonb))
    expect(affiche(lignes)).toMatch(regexMontant(RELEVE_CFONB.sommeDesLignes))
    expect(premier.soldeOuvertureMineur + lignes).toBe(dernier.soldeClotureMineur)
    expect(affiche(premier.soldeOuvertureMineur + lignes)).toMatch(regexMontant(RELEVE_CFONB.cloture.saisie))
    expect(affiche(centimesDesLignes([premier]))).toMatch(regexMontant(RELEVE_CFONB.sommeSansLeSecondReleve))
  })

  it('solde banque proposé dans « Nouvel arrêté » : nouveau solde du dernier relevé, à sa date ; second relevé nommé par sa période', () => {
    expect(saisieDuSolde(dernier.soldeClotureMineur)).toBe(RELEVE_CFONB.cloture.saisie)
    expect(dateIsoVersFr(dernier.dateCloture)).toBe(RELEVE_CFONB.cloture.le)
    expect(`du ${dateIsoVersFr(dernier.dateOuverture)} au ${dateIsoVersFr(dernier.dateCloture)}`).toBe(RELEVE_CFONB.secondReleve)
    expect(lecture.releves[1]).toBe(dernier)
  })

  it('libellés lus par les parcours : format, motif d’annulation', () => {
    expect(LIBELLES_FORMAT_RELEVE.cfonb120).toBe(RELEVE_CFONB.format)
    expect(Object.values(MOTIFS_ANNULATION_RELEVE)).toContain(MOTIF_ANNULATION)
  })
})

describe('relevé camt.053 de test, réduit au compte autorisé', () => {
  const texte = camtDuSeulCompte(CAMT)
  const entier = lireReleve(CAMT, { comptesAttendus: [IBAN] })
  const lecture = lireReleve(texte, { comptesAttendus: [IBAN] })

  it('le fichier entier porte un autre compte ; réduit, il ne porte plus que l’IBAN autorisé, rien n’est refusé', () => {
    expect(entier.erreurs).toHaveLength(1)
    expect([...texte.matchAll(/FR\d{2}[0-9A-Z]{23}/g)].map((m) => m[0])).toEqual([IBAN])
    expect(lecture.format).toBe('camt053')
    expect(lecture.erreurs).toEqual([])
    expect(lecture.releves).toHaveLength(RELEVE_CAMT.releves)
    expect(lecture.lignes).toHaveLength(RELEVE_CAMT.lignes)
    expect(LIBELLES_FORMAT_RELEVE.camt053).toBe(RELEVE_CAMT.format)
  })

  it('solde d’ouverture proposé, puis solde du compte une fois ce solde repris', () => {
    const [releve] = lecture.releves
    for (const mouvement of releve.mouvements) expect(mouvement.date > RELEVE_CAMT.ouverture.auIso).toBe(true)
    expect(affiche(releve.soldeOuvertureMineur)).toMatch(regexMontant(RELEVE_CAMT.ouverture.montant))
    expect(dateIsoVersFr(releve.dateOuverture)).toBe(RELEVE_CAMT.ouverture.au)
    expect(affiche(releve.soldeOuvertureMineur + centimesDesLignes(lecture.releves))).toMatch(regexMontant(RELEVE_CAMT.soldeApresReprise))
  })
})

describe('solde d’ouverture saisi des comptes sans relevé', () => {
  it('daté avant le jour figé, au format du champ date ; montant tel qu’affiché', () => {
    expect(SOLDE_SAISI.auIso < JOUR_REEL_ISO).toBe(true)
    expect(dateIsoVersFr(SOLDE_SAISI.auIso)).toBe(SOLDE_SAISI.au)
    expect(affiche(50000)).toMatch(regexMontant(SOLDE_SAISI.montant))
  })
})

describe.each([
  ['expirée', ORDONNANCE_EXPIREE],
  ['à l’échéance proche', ORDONNANCE_ECHEANCE_PROCHE],
])('ordonnance fictive %s', (_cas, ordonnance) => {
  const lecture = analyserTexteOrdonnance(ordonnance.texte)

  it('lue en entier par Fixy : aucun champ à compléter, « Créer le mandat avec cette source » possible', () => {
    expect(lecture.manquants).toEqual([])
    expect(lecture.nom).toBe(ordonnance.nom)
    expect(lecture.rg).toBe(ordonnance.rg)
    expect(lecture.date).toBe(ordonnance.dateIso)
    expect(lecture.dureeMois).toBe(12)
    expect(lecture.fondement).toBe(FONDEMENT_ORDONNANCES)
    expect(lecture.tribunal).toBe('Tribunal judiciaire de Paris')
    expect(lecture.adresse).toBe('2 rue de l’Exemple, 75000 Paris')
  })

  it('échéance : date de l’ordonnance plus la durée lue', () => {
    expect(dateIsoVersFr(ordonnance.dateIso)).toBe(ordonnance.dateFr)
    expect(dateIsoVersFr(ajouterMois(ordonnance.dateIso, 12))).toBe(ordonnance.echeance)
  })
})

describe('situation des missions au jour figé', () => {
  it('ordonnance expirée : échéance passée ; l’autre : dans les 90 jours (« Convoquer l’AG »)', () => {
    expect(joursAvantDateFr(ORDONNANCE_EXPIREE.echeance, JOUR_REEL_ISO)).toBeLessThan(0)
    expect(joursAvantDateFr(ORDONNANCE_ECHEANCE_PROCHE.echeance, JOUR_REEL_ISO)).toBe(ORDONNANCE_ECHEANCE_PROCHE.joursRestants)
    expect(ORDONNANCE_ECHEANCE_PROCHE.joursRestants).toBeLessThanOrEqual(90)
  })

  it('requêtes en prorogation : l’une avant le terme, l’autre après, toutes deux admises à la saisie', () => {
    const vue = { echeance: ORDONNANCE_EXPIREE.echeance, fondement: FONDEMENT_ORDONNANCES }
    expect(situationProrogation({ ...vue, prorogationDemandeeLe: REQUETE_AVANT_TERME })).toEqual({
      cas: 'requete_avant_terme',
      deposeeLe: REQUETE_AVANT_TERME,
    })
    expect(situationProrogation({ ...vue, prorogationDemandeeLe: REQUETE_APRES_TERME })).toEqual({
      cas: 'requete_apres_terme',
      deposeeLe: REQUETE_APRES_TERME,
    })
    for (const date of [REQUETE_AVANT_TERME, REQUETE_APRES_TERME]) expect(lireDateDemandeProrogation(date, JOUR_REEL_ISO)).toBeInstanceOf(Date)
  })
})
