// @vitest-environment node
// tests/lib/conditions-intervention.test.ts — conditions d'intervention d'un pro affichées au particulier (demande de
// Frédéric du 28/11/2026) : délai de visite, visite gratuite ou payante, début des travaux, rapport pour l'assurance.
// Vérifié : lecture défensive de la colonne jsonb, textes FR et PT-PT, passage formulaire ↔ valeur, et accord entre
// le formulaire de Mon profil et le schéma du serveur (ce que l'un produit, l'autre l'accepte ; ce que l'autre refuse,
// l'affichage l'ignore aussi).

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONDITIONS_INTERVENTION_VIDES,
  conditionsSansContenu,
  dateDuJourLocale,
  estDateIsoValide,
  formaterDateLongue,
  lignesConditionsIntervention,
  normaliserConditionsIntervention,
  texteDebutTravaux,
  texteVisite,
  type ConditionsIntervention,
} from '@/lib/conditions-intervention'
import {
  conditionsDepuisFormulaire,
  dateDansTroisAns,
  formulaireDepuisConditions,
  lirePrixSaisi,
  type FormulaireConditions,
} from '@/lib/conditions-intervention-formulaire'
import { artisanSettingsPostSchema, conditionsInterventionSchema } from '@/lib/validation'

const AUJOURDHUI = '2026-11-28'

const avec = (partiel: Partial<ConditionsIntervention>): ConditionsIntervention => ({ ...CONDITIONS_INTERVENTION_VIDES, ...partiel })

const COMPLET: ConditionsIntervention = {
  delai_visite: { valeur: 48, unite: 'heures' },
  visite: 'payante',
  visite_prix_ttc: 49.5,
  visite_deduite: true,
  debut_travaux: '2026-12-15',
  rapport_assurance: true,
}

describe('lecture de la colonne (valeur écrite par le serveur, ou par le propriétaire depuis son navigateur)', () => {
  it.each([null, undefined, 'texte', 42, [], true])('%s : rien à lire', (brut) => {
    expect(normaliserConditionsIntervention(brut)).toBeNull()
  })

  it('une valeur complète et valide est rendue telle quelle', () => {
    expect(normaliserConditionsIntervention(COMPLET)).toEqual(COMPLET)
  })

  it('chaque champ illisible est ignoré, jamais deviné', () => {
    expect(normaliserConditionsIntervention({
      delai_visite: { valeur: 0, unite: 'heures' },
      visite: 'offerte',
      visite_prix_ttc: 50,
      visite_deduite: true,
      debut_travaux: '2026-02-30',
      rapport_assurance: 'oui',
      inconnu: '<script>',
    })).toEqual(CONDITIONS_INTERVENTION_VIDES)
    expect(normaliserConditionsIntervention({ delai_visite: { valeur: 3.5, unite: 'jours' } })?.delai_visite).toBeNull()
    expect(normaliserConditionsIntervention({ delai_visite: { valeur: 3, unite: 'mois' } })?.delai_visite).toBeNull()
    expect(normaliserConditionsIntervention({ delai_visite: { valeur: 100, unite: 'jours' } })?.delai_visite).toBeNull()
  })

  it('un prix et une déduction ne valent que pour une visite payante', () => {
    expect(normaliserConditionsIntervention({ visite: 'gratuite', visite_prix_ttc: 50, visite_deduite: true }))
      .toEqual(avec({ visite: 'gratuite' }))
    expect(normaliserConditionsIntervention({ visite: 'payante', visite_prix_ttc: 50.123 })).toEqual(avec({ visite: 'payante' }))
    expect(normaliserConditionsIntervention({ visite: 'payante', visite_prix_ttc: 1001 })).toEqual(avec({ visite: 'payante' }))
  })

  it('rien d’indiqué : aucune ligne à afficher', () => {
    expect(conditionsSansContenu(CONDITIONS_INTERVENTION_VIDES)).toBe(true)
    expect(conditionsSansContenu(null)).toBe(true)
    expect(lignesConditionsIntervention(CONDITIONS_INTERVENTION_VIDES, 'fr', AUJOURDHUI)).toEqual([])
    expect(conditionsSansContenu(avec({ rapport_assurance: true }))).toBe(false)
  })
})

describe('textes affichés au particulier', () => {
  it.each([
    [avec({ delai_visite: { valeur: 48, unite: 'heures' } }), 'Visite sous 48\u00a0h', 'Visita no prazo de 48\u00a0h'],
    [avec({ delai_visite: { valeur: 1, unite: 'jours' }, visite: 'gratuite' }), 'Visite gratuite sous 1\u00a0jour', 'Visita gratuita no prazo de 1\u00a0dia'],
    [avec({ delai_visite: { valeur: 3, unite: 'jours' } }), 'Visite sous 3\u00a0jours', 'Visita no prazo de 3\u00a0dias'],
    [avec({ delai_visite: { valeur: 1, unite: 'semaines' } }), 'Visite sous 1\u00a0semaine', 'Visita no prazo de 1\u00a0semana'],
    [avec({ delai_visite: { valeur: 2, unite: 'semaines' } }), 'Visite sous 2\u00a0semaines', 'Visita no prazo de 2\u00a0semanas'],
    [avec({ visite: 'gratuite' }), 'Visite gratuite', 'Visita gratuita'],
    [avec({ visite: 'payante', visite_prix_ttc: 50 }), 'Visite payante\u00a0: 50\u00a0€ TTC', 'Visita paga: 50\u00a0€ (IVA incluído)'],
    [
      COMPLET,
      'Visite payante sous 48\u00a0h\u00a0: 49,50\u00a0€ TTC, déduits du montant des travaux si le devis est accepté',
      'Visita paga no prazo de 48\u00a0h: 49,50\u00a0€ (IVA incluído), descontados no valor da obra se o orçamento for aceite',
    ],
  ])('visite : %j', (conditions, fr, pt) => {
    expect(texteVisite(conditions, 'fr')).toBe(fr)
    expect(texteVisite(conditions, 'pt')).toBe(pt)
  })

  it('ni délai ni visite indiqués : pas de ligne « visite »', () => {
    expect(texteVisite(avec({ rapport_assurance: true }), 'fr')).toBeNull()
  })

  it('début des travaux : date à venir, date du jour ou passée, « dès maintenant »', () => {
    const plusTard = avec({ debut_travaux: '2026-12-15' })
    expect(texteDebutTravaux(plusTard, 'fr', AUJOURDHUI)).toBe('Disponible à partir du 15 décembre 2026 pour démarrer vos travaux')
    expect(texteDebutTravaux(plusTard, 'pt', AUJOURDHUI)).toBe('Disponível a partir de 15 de dezembro de 2026 para iniciar a obra')
    for (const debut of ['immediat', AUJOURDHUI, '2026-10-01']) {
      expect(texteDebutTravaux(avec({ debut_travaux: debut }), 'fr', AUJOURDHUI)).toBe('Disponible dès maintenant pour démarrer vos travaux')
      expect(texteDebutTravaux(avec({ debut_travaux: debut }), 'pt', AUJOURDHUI)).toBe('Disponível de imediato para iniciar a obra')
    }
  })

  it('dates longues : « 1er » en français, « 1 de » en portugais', () => {
    expect(formaterDateLongue('2027-01-01', 'fr')).toBe('1er janvier 2027')
    expect(formaterDateLongue('2027-01-01', 'pt')).toBe('1 de janeiro de 2027')
    expect(formaterDateLongue('2027-08-21', 'fr')).toBe('21 août 2027')
    expect(formaterDateLongue('2027-03-09', 'pt')).toBe('9 de março de 2027')
  })

  it('les trois lignes, dans l’ordre visite, début des travaux, rapport', () => {
    expect(lignesConditionsIntervention(COMPLET, 'pt', AUJOURDHUI).map((l) => [l.cle, l.texte])).toEqual([
      ['visite', 'Visita paga no prazo de 48\u00a0h: 49,50\u00a0€ (IVA incluído), descontados no valor da obra se o orçamento for aceite'],
      ['debut', 'Disponível a partir de 15 de dezembro de 2026 para iniciar a obra'],
      ['rapport', 'Relatório técnico para a sua seguradora'],
    ])
    expect(lignesConditionsIntervention(COMPLET, 'fr', AUJOURDHUI).at(-1)?.texte).toBe('Rapport technique pour votre assurance')
  })

  it('date du jour du poste, au format AAAA-MM-JJ', () => {
    expect(dateDuJourLocale(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })

  it('dates : seules celles du calendrier passent', () => {
    expect(estDateIsoValide('2028-02-29')).toBe(true)
    expect(estDateIsoValide('2027-02-29')).toBe(false)
    expect(estDateIsoValide('2026-13-01')).toBe(false)
    expect(estDateIsoValide('15/12/2026')).toBe(false)
  })
})

const FORMULAIRE_VIDE: FormulaireConditions = formulaireDepuisConditions(null)
/** Le formulaire lu au jour du test (une date de début doit être à venir, dans les trois ans). */
const lireFormulaire = (f: FormulaireConditions) => conditionsDepuisFormulaire(f, AUJOURDHUI)
const formulaire = (partiel: Partial<FormulaireConditions>): FormulaireConditions => ({ ...FORMULAIRE_VIDE, ...partiel })

describe('formulaire de Mon profil', () => {
  it('aller-retour : la valeur enregistrée se relit à l’identique', () => {
    const relu = lireFormulaire(formulaireDepuisConditions(COMPLET))
    expect(relu).toEqual({ ok: true, conditions: COMPLET })
    expect(formulaireDepuisConditions(COMPLET).prix).toBe('49,5')
    expect(lireFormulaire(FORMULAIRE_VIDE)).toEqual({ ok: true, conditions: CONDITIONS_INTERVENTION_VIDES })
  })

  it.each(['0', '100', 'abc', '2.5', '-3'])('délai « %s » refusé', (delaiValeur) => {
    expect(lireFormulaire(formulaire({ delaiValeur }))).toEqual({ ok: false, erreur: 'delai' })
  })

  it.each(['', '0', 'gratuit', '1500', '49,999'])('visite payante au prix « %s » refusée', (prix) => {
    expect(lireFormulaire(formulaire({ visite: 'payante', prix }))).toEqual({ ok: false, erreur: 'prix' })
  })

  it('prix saisis avec virgule, point, espaces ou symbole', () => {
    expect(lirePrixSaisi('49,50')).toBe(49.5)
    expect(lirePrixSaisi(' 49.5 € ')).toBe(49.5)
    expect(lirePrixSaisi('1 000')).toBe(1000)
  })

  it('visite gratuite : le prix et la déduction restés dans les champs ne partent pas', () => {
    const lu = lireFormulaire(formulaire({ visite: 'gratuite', prix: '50', deduite: true }))
    expect(lu).toEqual({ ok: true, conditions: avec({ visite: 'gratuite' }) })
  })

  it('début à une date : date du calendrier, du jour ou à venir, dans les trois ans', () => {
    expect(lireFormulaire(formulaire({ debutMode: 'date', debutDate: '' }))).toEqual({ ok: false, erreur: 'date' })
    for (const debutDate of ['2026-11-27', '2025-12-15', '2029-11-29', '2027-02-29']) {
      expect(lireFormulaire(formulaire({ debutMode: 'date', debutDate }))).toEqual({ ok: false, erreur: 'date' })
    }
    for (const debutDate of [AUJOURDHUI, '2029-11-28']) {
      expect(lireFormulaire(formulaire({ debutMode: 'date', debutDate }))).toEqual({ ok: true, conditions: avec({ debut_travaux: debutDate }) })
    }
    expect(dateDansTroisAns('2028-02-29')).toBe('2031-02-28')
    expect(lireFormulaire(formulaire({ debutMode: 'immediat', debutDate: '2026-12-01' })))
      .toEqual({ ok: true, conditions: avec({ debut_travaux: 'immediat' }) })
  })
})

describe('schéma du serveur (POST /api/artisan-settings)', () => {
  afterEach(() => { vi.useRealTimers() })

  it('accepte toute valeur produite par le formulaire, et l’affichage la relit à l’identique', () => {
    const valeurs = [
      COMPLET,
      CONDITIONS_INTERVENTION_VIDES,
      avec({ visite: 'gratuite', delai_visite: { valeur: 99, unite: 'semaines' } }),
      avec({ debut_travaux: 'immediat', rapport_assurance: true }),
      avec({ visite: 'payante', visite_prix_ttc: 1000 }),
    ]
    for (const valeur of valeurs) {
      const lu = conditionsInterventionSchema.safeParse(valeur)
      expect(lu.success).toBe(true)
      expect(normaliserConditionsIntervention(lu.data)).toEqual(valeur)
    }
    expect(artisanSettingsPostSchema.safeParse({ conditions_intervention: null }).success).toBe(true)
  })

  it.each([
    ['visite payante sans prix', avec({ visite: 'payante' })],
    ['prix sans visite payante', avec({ visite: 'gratuite', visite_prix_ttc: 20 })],
    ['déduction sans visite payante', avec({ visite_deduite: true })],
    ['prix à trois décimales', avec({ visite: 'payante', visite_prix_ttc: 20.005 })],
    ['délai hors bornes', avec({ delai_visite: { valeur: 0, unite: 'heures' } })],
    ['unité inconnue', { ...CONDITIONS_INTERVENTION_VIDES, delai_visite: { valeur: 2, unite: 'mois' } }],
    ['date inexistante', avec({ debut_travaux: '2027-02-29' })],
    ['date à plus de trois ans', avec({ debut_travaux: '2030-01-15' })],
    ['clé inconnue', { ...CONDITIONS_INTERVENTION_VIDES, note: 'x' }],
    ['champ manquant', { visite: 'gratuite' }],
  ])('refuse : %s', (_cas, valeur) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-28T12:00:00Z'))
    expect(conditionsInterventionSchema.safeParse(valeur).success).toBe(false)
    expect(artisanSettingsPostSchema.safeParse({ conditions_intervention: valeur }).success).toBe(false)
  })
})
