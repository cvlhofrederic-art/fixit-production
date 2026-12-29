import { describe, expect, it } from 'vitest'
import {
  controlerArchivage,
  controlerDossiersOuvertsAvantArchivage,
  controlerPassageArchive,
  listeControleArchivage,
  NATURES_ELEMENT_OUVERT,
  type ElementOuvertMandat,
  type EntreeArchivage,
  type EntreeDossiersOuverts,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 30/11/2026 (questions produit, F34) : avant le passage à « Archivé », VitFix liste ce qui reste ouvert sur
 * le mandat (contentieux, sinistres, demandes en cours, échéances légales non soldées, fonds ou archives non remis).
 * S'il reste quelque chose, l'archivage est refusé, sauf si le responsable saisit un motif : le motif, la date et
 * l'auteur sont conservés. Domaine seulement : les listes sont fournies par l'appelant, aucun écran.
 */

const AUJOURDHUI = '2026-12-02'

/** Auteurs fictifs : identifiant comparé au responsable du mandat, nom affiché dans les messages. */
const UN = { auteurId: 'utilisateur-1', auteurNom: 'Gestionnaire Un' }
const DEUX = { auteurId: 'utilisateur-2', auteurNom: 'Gestionnaire Deux' }

const contentieux: ElementOuvertMandat = { nature: 'contentieux', libelle: 'Assignation en paiement, lot 12 (dossier fictif)' }
const sinistre: ElementOuvertMandat = { nature: 'sinistre', libelle: 'Dégât des eaux, cage B' }
const demande: ElementOuvertMandat = { nature: 'demande_en_cours', libelle: 'Devis de recherche de fuite' }
const echeance: ElementOuvertMandat = { nature: 'echeance_legale_non_soldee', libelle: 'Rapport intermédiaire au juge' }
const fonds: ElementOuvertMandat = { nature: 'fonds_ou_archives_non_remis', libelle: 'Archives du syndicat' }

describe('controlerDossiersOuvertsAvantArchivage (F34)', () => {
  it('cinq natures d’éléments ouverts, celles de la décision', () => {
    expect(NATURES_ELEMENT_OUVERT).toEqual([
      'contentieux',
      'sinistre',
      'demande_en_cours',
      'echeance_legale_non_soldee',
      'fonds_ou_archives_non_remis',
    ])
  })

  it('rien d’ouvert : archivage admis, sans motif à saisir', () => {
    expect(controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [] }, AUJOURDHUI)).toEqual({
      admis: true,
      elementsOuverts: [],
      derogation: null,
      message: null,
    })
  })

  it('rien d’ouvert et un motif saisi : admis, aucune dérogation n’est enregistrée', () => {
    const controle = controlerDossiersOuvertsAvantArchivage(
      { elementsOuverts: [], derogation: { motif: 'dossier repris par le syndic élu', ...UN } },
      AUJOURDHUI,
    )
    expect(controle).toMatchObject({ admis: true, derogation: null })
  })

  it('un élément ouvert, sans motif : refus qui le cite', () => {
    const controle = controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [contentieux] }, AUJOURDHUI)
    expect(controle.admis).toBe(false)
    expect(controle.derogation).toBeNull()
    expect(controle.elementsOuverts).toEqual([contentieux])
    expect(controle.message).toBe(
      "Archivage refusé : 1 élément reste ouvert sur le mandat — contentieux : Assignation en paiement, lot 12 (dossier fictif). Pour archiver quand même, le responsable du mandat saisit un motif (par exemple « dossier repris par le syndic élu ») ; le motif, la date et l'auteur sont conservés.",
    )
  })

  it('plusieurs éléments : tous cités, regroupés dans l’ordre des natures', () => {
    const controle = controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [fonds, sinistre, contentieux, demande, echeance] }, AUJOURDHUI)
    expect(controle.admis).toBe(false)
    expect(controle.elementsOuverts.map((e) => e.nature)).toEqual([
      'contentieux',
      'sinistre',
      'demande_en_cours',
      'echeance_legale_non_soldee',
      'fonds_ou_archives_non_remis',
    ])
    expect(controle.message).toMatch(/^Archivage refusé : 5 éléments restent ouverts sur le mandat — /)
    expect(controle.message).toMatch(
      /contentieux : Assignation en paiement, lot 12 \(dossier fictif\) ; sinistre : Dégât des eaux, cage B ; demande en cours : Devis de recherche de fuite ; échéance légale non soldée : Rapport intermédiaire au juge ; fonds ou archives non remis : Archives du syndicat\./,
    )
  })

  it('un motif vide ou fait d’espaces ne vaut pas motif', () => {
    for (const motif of ['', '   '])
      expect(
        controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [sinistre], derogation: { motif, ...UN } }, AUJOURDHUI),
      ).toMatchObject({ admis: false, derogation: null })
  })

  it('avec un motif : admis, et le motif, la date et l’auteur sont conservés avec la liste de ce qui restait ouvert', () => {
    const controle = controlerDossiersOuvertsAvantArchivage(
      { elementsOuverts: [contentieux, sinistre], derogation: { motif: '  dossier repris par le syndic élu ', ...UN } },
      AUJOURDHUI,
    )
    expect(controle).toEqual({
      admis: true,
      elementsOuverts: [contentieux, sinistre],
      derogation: { motif: 'dossier repris par le syndic élu', date: '2026-12-02', ...UN },
      message:
        'Archivage admis sur motif du 02/12/2026 (Gestionnaire Un) : « dossier repris par le syndic élu ». 2 éléments restaient ouverts — contentieux : Assignation en paiement, lot 12 (dossier fictif) ; sinistre : Dégât des eaux, cage B.',
    })
  })

  it('le motif est celui du responsable du mandat : un autre auteur est refusé quand le responsable est connu', () => {
    const entree = { elementsOuverts: [contentieux], derogation: { motif: 'dossier repris par le syndic élu', ...DEUX } }
    const refus = controlerDossiersOuvertsAvantArchivage({ ...entree, responsableId: 'utilisateur-1' }, AUJOURDHUI)
    expect(refus).toMatchObject({ admis: false, derogation: null })
    expect(refus.message).toMatch(/Motif saisi par Gestionnaire Deux : seul le responsable du mandat peut passer outre\.$/)
    expect(refus.message).not.toMatch(/utilisateur-/)
    expect(controlerDossiersOuvertsAvantArchivage({ ...entree, responsableId: 'utilisateur-2' }, AUJOURDHUI).admis).toBe(true)
    // Responsable du mandat non désigné : le motif est admis, son auteur est tracé.
    expect(controlerDossiersOuvertsAvantArchivage({ ...entree, responsableId: null }, AUJOURDHUI)).toMatchObject({
      admis: true,
      derogation: DEUX,
    })
  })

  it('c’est l’identifiant de l’auteur qui est comparé au responsable, jamais son nom affiché', () => {
    const admis = (auteurId: string, auteurNom: string) =>
      controlerDossiersOuvertsAvantArchivage(
        { elementsOuverts: [contentieux], responsableId: 'utilisateur-1', derogation: { motif: 'repris', auteurId, auteurNom } },
        AUJOURDHUI,
      ).admis
    expect(admis(' utilisateur-1 ', 'Gestionnaire Deux')).toBe(true)
    expect(admis('utilisateur-2', 'utilisateur-1')).toBe(false)
  })

  it('refuse une entrée mal formée : auteur du motif absent, élément sans libellé, nature inconnue, date invalide', () => {
    expect(() =>
      controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [sinistre], derogation: { motif: 'repris', ...UN, auteurId: ' ' } }, AUJOURDHUI),
    ).toThrow(/Identifiant de l'auteur du motif attendu/)
    expect(() =>
      controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [sinistre], derogation: { motif: 'repris', ...UN, auteurNom: ' ' } }, AUJOURDHUI),
    ).toThrow(/Nom de l'auteur du motif attendu/)
    expect(() => controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [{ nature: 'sinistre', libelle: ' ' }] }, AUJOURDHUI)).toThrow(
      /Élément ouvert sans libellé/,
    )
    expect(() =>
      controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [{ nature: 'autre' as 'sinistre', libelle: 'x' }] }, AUJOURDHUI),
    ).toThrow(/Nature d'élément ouvert inconnue : « autre »/)
    expect(() => controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [] }, '02/12/2026')).toThrow(/Date du jour invalide/)
  })
})

describe('controlerArchivage : les deux contrôles ensemble (F31 et F34)', () => {
  /** Syndic désigné par le juge, en clôture : tous les points de la liste de contrôle du régime sont faits. */
  const complete: EntreeArchivage = {
    statut: 'En clôture',
    regime: 'sj',
    finMissionLe: '2026-06-30',
    faits: Object.fromEntries(listeControleArchivage('sj').map(({ code }) => [code, '2026-11-02'])),
  }
  const controle = (passage: EntreeArchivage, dossiersOuverts: EntreeDossiersOuverts) => controlerArchivage({ passage, dossiersOuverts }, AUJOURDHUI)

  it('liste de contrôle faite et rien d’ouvert : admis, aucun refus ; les deux résultats sont rendus', () => {
    expect(controle(complete, { elementsOuverts: [] })).toEqual({
      admis: true,
      passage: controlerPassageArchive(complete, AUJOURDHUI),
      dossiersOuverts: controlerDossiersOuvertsAvantArchivage({ elementsOuverts: [] }, AUJOURDHUI),
      refus: [],
    })
  })

  it('un seul des deux contrôles suffit à refuser ; chaque refus est cité', () => {
    const enGestion: EntreeArchivage = { ...complete, statut: 'En gestion' }
    const ouverts: EntreeDossiersOuverts = { elementsOuverts: [contentieux] }
    const parListe = controle(enGestion, { elementsOuverts: [] })
    expect(parListe.admis).toBe(false)
    expect(parListe.refus).toEqual([expect.stringMatching(/ne se décide qu'après « En clôture »/)])
    const parDossiers = controle(complete, ouverts)
    expect(parDossiers.admis).toBe(false)
    expect(parDossiers.refus).toEqual([expect.stringMatching(/^Archivage refusé : 1 élément reste ouvert/)])
    expect(controle(enGestion, ouverts)).toMatchObject({ admis: false, refus: [...parListe.refus, ...parDossiers.refus] })
  })

  it('le motif du responsable passe outre les dossiers ouverts, jamais la liste de contrôle du régime', () => {
    const avecMotif: EntreeDossiersOuverts = { elementsOuverts: [contentieux], responsableId: 'utilisateur-1', derogation: { motif: 'repris', ...UN } }
    expect(controle(complete, avecMotif)).toMatchObject({
      admis: true,
      refus: [],
      dossiersOuverts: { derogation: { motif: 'repris', date: AUJOURDHUI, ...UN } },
    })
    const refuse = controle({ ...complete, faits: {} }, avecMotif)
    expect(refuse.admis).toBe(false)
    expect(refuse.refus).toEqual([expect.stringMatching(/^Points à faire avant « Archivé »/)])
  })
})

describe('en-tête de statut-mandat.ts — décision F34', () => {
  const { texte, item } = enTeteDuModule('statut-mandat')

  it('porte la décision et ne pose plus la question', () => {
    const decision = item('Décision du 30/11/2026 (questions produit, F34)')
    expect(decision).toMatch(/contentieux, sinistres, demandes en cours, échéances légales non soldées, fonds ou archives non remis/)
    expect(decision).toMatch(/controlerDossiersOuvertsAvantArchivage/)
    expect(decision).toMatch(/le motif, la date et l'auteur sont conservés/)
    expect(decision).toMatch(/controlerArchivage/)
    expect(decision).toMatch(/identifiant \(auteurId\)/)
    expect(texte).not.toMatch(/faut-il refuser d'archiver/)
    expect(texte).not.toMatch(/Aucun contrôle n'est codé/)
  })
})
