import { describe, expect, it } from 'vitest'
import {
  vueComptesBancaires,
  type EntreeVueComptes,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque } from '@/lib/administrateur-judiciaire/db/schema'
import { creerReglagesComptesCabinet } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { saisieObligationDepuisImmeuble } from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import {
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Vue du panneau « Comptes bancaires du mandat » : l'obligation du fonds de travaux se calcule sur les données saisies
 * de l'immeuble (décision du 30/11/2026, point 6 de la PR 758). Le contrôle « fonds de travaux à ouvrir » n'est lancé
 * que lorsque l'obligation est établie ; rien n'est déduit des comptes (un compte « fonds de travaux » ouvert ne dit
 * pas que le fonds est obligatoire). Décision du 02/12/2026 (#920 · 2, choix A) : lots de logements, lots de commerces et
 * année de construction sont saisis aussi ; la fiche de copropriété n'est toujours pas lue.
 */

const AUJOURDHUI = '2026-12-02'
const SUIVI = { createdAt: '2026-11-01T09:00:00.000Z', updatedAt: '2026-11-01T09:00:00.000Z', createdBy: null, updatedBy: null }
// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
const COURANT: Banque = { ...SUIVI, id: 'b-1', coproprieteId: 'c-1', nature: 'courant', iban: 'FR7630006000011234567890189', actif: true }
const FONDS: Banque = { ...SUIVI, id: 'b-2', coproprieteId: 'c-1', nature: 'fonds_travaux', iban: 'FR1420041010050500013M02606', actif: true }
const PLACEMENT: Banque = { ...SUIVI, id: 'b-3', coproprieteId: 'c-1', nature: 'placement', iban: 'FR1420041010050500013M02606', actif: true }
const REPRIS: Banque = { ...SUIVI, id: 'b-4', coproprieteId: 'c-1', nature: 'repris_ancien_gestionnaire', iban: 'FR1420041010050500013M02606', actif: true }

const entree = (surcharge: Partial<EntreeVueComptes> = {}): EntreeVueComptes => ({
  comptes: [COURANT],
  ecritures: [],
  reglagesCabinet: creerReglagesComptesCabinet({}),
  choixMandat: null,
  fondement: 'art. 46 — carence',
  aujourdhui: AUJOURDHUI,
  ...surcharge,
})

const donnees = (surcharge: Partial<DonneesFondsTravauxImmeuble> = {}): DonneesFondsTravauxImmeuble => ({
  ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  destination: 'habitation_totale',
  dateReception: '1975-06-30',
  lotsBureaux: 0,
  ...surcharge,
})

/** Entrée de la vue pour des données saisies de l'immeuble, comme le panneau la compose. */
const avecImmeuble = (surcharge: Partial<DonneesFondsTravauxImmeuble> = {}, autres: Partial<EntreeVueComptes> = {}): EntreeVueComptes =>
  entree({ immeuble: saisieObligationDepuisImmeuble(donnees(surcharge)), ...autres })

const codes = (saisie: EntreeVueComptes): string[] => (vueComptesBancaires(saisie).controle?.anomalies ?? []).map((a) => a.code)

describe('vue des comptes bancaires — obligation du fonds de travaux lue des données de l’immeuble', () => {
  it('immeuble non transmis ou non renseigné : obligation à établir, contrôle « fonds à ouvrir » non lancé (comme avant)', () => {
    const rien = saisieObligationDepuisImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    for (const saisie of [entree(), entree({ immeuble: null }), entree({ immeuble: rien })]) {
      const vue = vueComptesBancaires(saisie)
      expect(vue.obligationFonds.obligatoire).toBeNull()
      expect(vue.obligationFonds.motif).toMatch(/^Destination de l'immeuble à renseigner/)
      expect(codes(saisie)).not.toContain('fonds_travaux_manquant')
    }
  })

  it('habitation et réception de plus de dix ans : obligatoire, le contrôle signale le compte du fonds à ouvrir', () => {
    expect(vueComptesBancaires(avecImmeuble()).obligationFonds).toMatchObject({ obligatoire: true, depuis: '2025-01-01' })
    expect(codes(avecImmeuble())).toContain('fonds_travaux_manquant')
  })

  it('obligatoire et compte du fonds de travaux ouvert : aucune anomalie', () => {
    expect(codes(avecImmeuble({}, { comptes: [COURANT, FONDS] }))).toEqual([])
  })

  it('obligatoire et placement réservé au fonds (J71) : affiché comme tenant le fonds, aucun compte à ouvrir', () => {
    const saisie = avecImmeuble({}, { comptes: [COURANT, { ...PLACEMENT, reserveAuFondsTravaux: true }] })
    expect(vueComptesBancaires(saisie).comptes.map((compte) => [compte.nature, compte.tientLeFonds])).toEqual([
      ['courant', false],
      ['placement', true],
    ])
    expect(codes(saisie)).toEqual([])
  })

  it('obligatoire et placement sans la marque, ou réservé au fonds mais clôturé : le compte du fonds reste à ouvrir', () => {
    expect(codes(avecImmeuble({}, { comptes: [COURANT, PLACEMENT] }))).toEqual(['fonds_travaux_manquant'])
    expect(codes(avecImmeuble({}, { comptes: [COURANT, { ...PLACEMENT, reserveAuFondsTravaux: true, actif: false }] }))).toEqual(['fonds_travaux_manquant'])
  })

  // Provisoire, à faire trancher par le référent métier : le compte repris actif qui tenait le fonds le tient encore (J71).
  it('obligatoire et compte repris qui tenait le fonds : jamais « tient le fonds » et « compte à ouvrir » à la fois', () => {
    const saisie = avecImmeuble({}, { comptes: [COURANT, { ...REPRIS, tenaitFondsTravaux: true }] })
    expect(vueComptesBancaires(saisie).comptes[1].tientLeFonds).toBe(true)
    expect(codes(saisie)).toEqual([])
    expect(codes(avecImmeuble({}, { comptes: [COURANT, REPRIS] }))).toEqual(['fonds_travaux_manquant'])
  })

  it('aucune habitation : non obligatoire, contrôle « fonds à ouvrir » non lancé', () => {
    const saisie = avecImmeuble({ destination: 'sans_habitation' })
    expect(vueComptesBancaires(saisie).obligationFonds.obligatoire).toBe(false)
    expect(codes(saisie)).toEqual([])
  })

  it('réception de moins de dix ans : pas encore obligatoire, contrôle non lancé', () => {
    const saisie = avecImmeuble({ dateReception: '2020-03-10' })
    expect(vueComptesBancaires(saisie).obligationFonds).toMatchObject({ obligatoire: false, depuis: '2030-03-10' })
    expect(codes(saisie)).toEqual([])
  })

  it('réception non renseignée : obligation à établir, la réception est demandée', () => {
    const vue = vueComptesBancaires(avecImmeuble({ dateReception: null }))
    expect(vue.obligationFonds.obligatoire).toBeNull()
    expect(vue.obligationFonds.motif).toMatch(/^Date de réception des travaux de construction à renseigner/)
  })

  it('rien n’est déduit des comptes : un compte « fonds de travaux » ouvert ne rend pas le fonds obligatoire', () => {
    const vue = vueComptesBancaires(entree({ comptes: [COURANT, FONDS] }))
    expect(vue.obligationFonds.obligatoire).toBeNull()
  })

  it('un nombre de lots manque : nombre de lots principaux inconnu, dit dans le motif', () => {
    const vue = vueComptesBancaires(avecImmeuble({ lotsBureaux: 3, lotsLogements: 30 }))
    expect(vue.obligationFonds.aConfirmer).toBe(true)
    expect(vue.obligationFonds.motif).toContain('au plus tard depuis le 01/01/2025 (nombre de lots à usage de logements, de bureaux ou de commerces non renseigné)')
  })

  it('les trois nombres de lots saisis : la date de départ est connue, sans réserve', () => {
    const vue = vueComptesBancaires(avecImmeuble({ lotsLogements: 60, lotsBureaux: 3, lotsCommerces: 4 }))
    expect(vue.obligationFonds).toMatchObject({ obligatoire: true, depuis: '2024-01-01', aConfirmer: false })
    expect(vue.obligationFonds.motif).not.toContain('non renseigné')
  })

  it('réception inconnue mais année de construction saisie : obligatoire (à confirmer), le compte à ouvrir est signalé', () => {
    const saisie = avecImmeuble({ dateReception: null, anneeConstruction: 1930 })
    expect(vueComptesBancaires(saisie).obligationFonds).toMatchObject({ obligatoire: true, aConfirmer: true })
    expect(codes(saisie)).toContain('fonds_travaux_manquant')
  })

  it('construction dix ans avant l’année en cours : peut-être déjà obligatoire, contrôle non lancé (règle inchangée)', () => {
    const saisie = avecImmeuble({ dateReception: null, anneeConstruction: 2016 })
    expect(vueComptesBancaires(saisie).obligationFonds).toMatchObject({ obligatoire: false, depuis: '2026-12-31', peutEtreDejaObligatoire: true })
    expect(codes(saisie)).toEqual([])
  })
})
