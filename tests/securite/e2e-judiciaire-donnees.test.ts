/**
 * Données d'entrée des parcours E2E du second lot (e2e-judiciaire/donnees-fictives.ts), vérifiées en local avec le code
 * de l'application, avant leur première exécution sur le build de production en CI : relevés de test réduits au compte
 * autorisé, montants attendus à l'écran, ordonnances fictives lues en entier par Fixy, dates de la requête en prorogation.
 * Le fichier de données n'importe rien de l'application (garde-fou e2e-judiciaire-garde-fous.test.ts) : c'est ici que ses
 * valeurs sont confrontées à elle.
 * Avec une regex, getByText, toHaveText et toContainText de Playwright lisent le texte brut de l'élément, sans normaliser
 * les espaces (espaces insécables comprises) : les regex des aides sont confrontées ici au texte que compose ou rend le
 * vrai code de l'écran.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { LIBELLES_FORMAT_RELEVE } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { saisieDuSolde } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/arretes-vue'
import { ComptesBancairesPanel } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ComptesBancairesPanel'
import { propositionSoldeOuverture } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/solde-ouverture-propose'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import type { Banque } from '@/lib/administrateur-judiciaire/db/schema'
import { compteBanque } from '@/lib/administrateur-judiciaire/db/sous-comptes-banque'
import type { ComptesBancairesLus } from '@/lib/administrateur-judiciaire/db/use-comptes-bancaires'
import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { ajouterMois, dateIsoVersFr, decomposerDateIso, joursAvantDateFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { analyserTexteOrdonnance } from '@/lib/administrateur-judiciaire/domain/fixy/lecture-ordonnance'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { MOTIFS_ANNULATION_RELEVE, releveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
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
  LIBELLE_COMPTE,
  MISSIONS_DEMONSTRATION,
  MOTIF_ANNULATION,
  ORDONNANCE_ECHEANCE_PROCHE,
  ORDONNANCE_EXPIREE,
  RELEVE_CAMT,
  RELEVE_CFONB,
  REQUETE_APRES_TERME,
  REQUETE_AVANT_TERME,
  regexMontant,
  regexSoldeCompte,
  regexTitreSoldeOuverturePropose,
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

// Relevés de test réduits, tels que les parcours les importent, sur le compte « B1 » des cas ci-dessous.
const LECTURE_CFONB = lireReleve(cfonbDuSeulCompte(CFONB), { comptesAttendus: [IBAN] })
const LECTURE_CAMT = lireReleve(camtDuSeulCompte(CAMT), { comptesAttendus: [IBAN] })
/** Solde d'ouverture repris du premier relevé (« Reprendre ce solde »), ou saisi à la main (SOLDE_SAISI). */
const ouvertureReprise = (releves: readonly ReleveCompte[]) => ({ centimes: releves[0].soldeOuvertureMineur, au: releves[0].dateOuverture })
const OUVERTURE_SAISIE = { centimes: 50000, au: SOLDE_SAISI.auIso }

describe('bandeau « Solde d’ouverture proposé » de « Modifier » (solde-ouverture-propose.ts)', () => {
  it.each([
    ['CFONB 120', LECTURE_CFONB.releves, RELEVE_CFONB.ouverture],
    ['camt.053', LECTURE_CAMT.releves, RELEVE_CAMT.ouverture],
  ] as const)('relevé %s importé : titre composé par l’écran (espace insécable avant le deux-points), lu par la regex de l’aide', (_format, releves, ouverture) => {
    const gardes = releves.map((releve) =>
      releveImporte({ releve, repris: releve.mouvements }, { id: `R${releve.rang}`, coproprieteId: 'C1', banqueId: 'B1', dateImport: JOUR_REEL_ISO }),
    )
    const proposition = propositionSoldeOuverture({
      compte: { id: 'B1', actif: true, soldeOuverture: null },
      iban: IBAN,
      comptes: [],
      ecritures: [],
      releves: gardes,
      arretes: [],
      aujourdhui: JOUR_REEL_ISO,
    })
    expect(proposition?.reprenable).toBe(true)
    // Alert.tsx : le titre est tout le texte de son <b>, que getByText(regex) lit tel quel.
    expect(proposition?.titre).toMatch(regexTitreSoldeOuverturePropose(ouverture))
  })
})

describe('solde d’un compte dans « Comptes bancaires du mandat » (vrai composant ComptesBancairesPanel)', () => {
  afterEach(() => cleanup())

  const COPRO = { id: 'C1', nom: 'Copropriété fictive', mandatId: null, fondement: '' } as unknown as CoproprieteVue
  const TOAST: ToastApi = { push: () => undefined, dismiss: () => undefined }

  /** Ligne du compte des relevés de test rendue par l'écran : son texte, et ses cellules dans l'ordre. */
  function rendreLigne(releves: readonly ReleveCompte[], ouverture: { centimes: number; au: string } | null) {
    const lus: ComptesBancairesLus = {
      chargement: false,
      erreur: null,
      reglagesCabinet: null,
      relire: () => undefined,
      comptes: [
        {
          id: 'B1',
          coproprieteId: COPRO.id,
          nature: 'courant',
          libelle: LIBELLE_COMPTE,
          iban: IBAN,
          actif: true,
          soldeOuvertureCentimes: ouverture?.centimes ?? null,
          soldeOuvertureAu: ouverture?.au ?? null,
        },
      ] as unknown as Banque[],
    }
    // Lignes de relevé importées : écritures du sous-compte 512 du compte, comme l'import les écrit (donnees-store.ts,
    // importerReleve : débit pour un encaissement, crédit pour un décaissement, date locale du jour de la ligne).
    const ecrituresBanque = releves
      .flatMap((releve) => releve.mouvements)
      .map((mouvement) => {
        const { a, m, j } = decomposerDateIso(mouvement.date)
        return {
          compte: compteBanque('B1'),
          montant: Math.abs(mouvement.montantMineur) / 100,
          sens: mouvement.montantMineur < 0 ? ('credit' as const) : ('debit' as const),
          date: new Date(a, m - 1, j),
        }
      })
    render(
      createElement(ToastContext.Provider, { value: TOAST }, createElement(ComptesBancairesPanel, { copro: COPRO, lus, ecrituresBanque, relevesImportes: [] })),
    )
    const lignes = within(screen.getByRole('table', { name: 'Comptes bancaires du mandat' }))
      .getAllByRole('row')
      .filter((ligne) => ligne.textContent?.includes(LIBELLE_COMPTE))
    expect(lignes).toHaveLength(1)
    return { texte: lignes[0].textContent ?? '', cellules: within(lignes[0]).getAllByRole('cell') }
  }

  it.each([
    ['relevé CFONB 120 importé, sans solde d’ouverture', LECTURE_CFONB.releves, null, RELEVE_CFONB.sommeDesLignes],
    ['relevé CFONB 120, solde d’ouverture repris', LECTURE_CFONB.releves, ouvertureReprise(LECTURE_CFONB.releves), RELEVE_CFONB.cloture.saisie],
    ['relevé CFONB 120, second relevé annulé', LECTURE_CFONB.releves.slice(0, 1), null, RELEVE_CFONB.sommeSansLeSecondReleve],
    ['relevé camt.053, solde d’ouverture repris', LECTURE_CAMT.releves, ouvertureReprise(LECTURE_CAMT.releves), RELEVE_CAMT.soldeApresReprise],
    ['solde d’ouverture saisi, sans relevé', [], OUVERTURE_SAISIE, SOLDE_SAISI.montant],
    ['solde d’ouverture saisi, relevé CFONB 120 importé', LECTURE_CFONB.releves, OUVERTURE_SAISIE, SOLDE_SAISI.plusReleveCfonb],
  ] as const)('%s : solde lu en tête de la troisième cellule, « Solde »', (_cas, releves, ouverture, solde) => {
    const { cellules } = rendreLigne(releves, ouverture)
    // verifierSoldeCompte (aides-banque.ts) lit la troisième cellule de la ligne : colonnes Nature, IBAN, Solde, Actions.
    expect(cellules.map((cellule) => cellule.dataset.label)).toEqual(['Nature', 'IBAN', 'Solde', 'Actions'])
    expect(cellules[2].textContent).toMatch(regexSoldeCompte(solde))
  })

  it('texte de la ligne : l’IBAN touche le solde, « dont ouverture … » le suit ; seule la tête de la cellule « Solde » fait foi', () => {
    // Solde sans signe collé au dernier groupe de l'IBAN (« …4567 849472,94 € ») : introuvable dans la ligne.
    const camt = rendreLigne(LECTURE_CAMT.releves, ouvertureReprise(LECTURE_CAMT.releves))
    expect(camt.texte).not.toMatch(regexMontant(RELEVE_CAMT.soldeApresReprise))
    expect(camt.cellules[2].textContent).toMatch(regexSoldeCompte(RELEVE_CAMT.soldeApresReprise))
    expect(camt.cellules[2].textContent).not.toMatch(regexSoldeCompte(RELEVE_CAMT.ouverture.montant))
    cleanup()
    // Relevé importé sur un compte à 500,00 € d'ouverture : la ligne montre encore « dont ouverture 500,00 € », pas le solde.
    const importe = rendreLigne(LECTURE_CFONB.releves, OUVERTURE_SAISIE)
    expect(importe.texte).toMatch(regexMontant(SOLDE_SAISI.montant))
    expect(importe.cellules[2].textContent).not.toMatch(regexSoldeCompte(SOLDE_SAISI.montant))
    expect(importe.cellules[2].textContent).toMatch(regexSoldeCompte(SOLDE_SAISI.plusReleveCfonb))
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
