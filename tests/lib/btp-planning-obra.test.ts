// tests/lib/btp-planning-obra.test.ts — planning jour par jour d'une obra pour l'appli Vitfix Equipa (18/12/2026),
// tiré des étapes du Gantt (chantiers_btp.sous_taches). Données fictives, formes réelles du Gantt
// (tests/components/gantt-sous-taches.test.tsx).

import { describe, expect, it } from 'vitest'
import { calendrierObra } from '@/lib/btp/calendrier-obra'
import { HORIZON_PLANNING_JOURS, jourTravailleObra, planningJourParJour, tachesDuPlanning } from '@/lib/btp/planning-obra'
import type { TachePlanning } from '@/lib/btp/documents-obra'

const VILLA = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const ECOLE = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'
const DEVIS = 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e7f'

/** Étape enregistrée par le Gantt depuis le 28/11/2026 : ligne de devis et horaire. */
const etapeDevis = {
  id: '1764590000000', nom: 'Démolition des cloisons', chantierId: VILLA, responsable: 'João',
  debut: '2026-12-01', fin: '2026-12-05', heureDebut: '08:00', heureFin: '12:30', avancement: 40, couleur: '#3B82F6',
  devisId: DEVIS, devisNumero: 'DEV-2026-014', ligneId: '1711', ligneIndex: 0,
}
/** Étape d'avant le 28/11/2026 : ni horaire ni devis. */
const etapeAncienne = { id: 't1', nom: 'Pose du carrelage', chantierId: VILLA, responsable: '', debut: '2026-11-30', fin: '2026-12-02', avancement: 0, couleur: '#10B981' }

const tache = (nom: string, debut: string, fin: string, heureDebut: string | null = null): TachePlanning =>
  ({ id: nom, nom, debut, fin, heureDebut, heureFin: heureDebut ? '17:00' : null, responsable: '', avancement: 0 })

describe('tachesDuPlanning — seul ce que l’équipe doit savoir part vers le téléphone', () => {
  it('étape du Gantt : nom, jours, horaire, responsable, avancement ; ni devis, ni ligne, ni couleur', () => {
    const [t] = tachesDuPlanning([etapeDevis], VILLA)
    expect(t).toEqual({
      id: '1764590000000', nom: 'Démolition des cloisons', debut: '2026-12-01', fin: '2026-12-05',
      heureDebut: '08:00', heureFin: '12:30', responsable: 'João', avancement: 40,
    })
    expect(JSON.stringify(t)).not.toMatch(/devis|DEV-2026|ligne|couleur|#3B82F6|chantierId/i)
  })

  it('étape d’avant le 28/11/2026 : sans horaire', () => {
    expect(tachesDuPlanning([etapeAncienne], VILLA)[0]).toMatchObject({ heureDebut: null, heureFin: null, responsable: '' })
  })

  it('horaire incomplet, impossible ou à l’envers : l’étape part sans horaire', () => {
    for (const [heureDebut, heureFin] of [['08:00', undefined], ['25:00', '26:00'], ['14:00', '09:00'], ['8h', '12h'], ['10:00', '10:00']]) {
      expect(tachesDuPlanning([{ ...etapeDevis, heureDebut, heureFin }], VILLA)[0]).toMatchObject({ heureDebut: null, heureFin: null })
    }
  })

  it('ignore une étape sans nom, aux jours invalides ou inversés, rangée sous une autre obra, ou terminée', () => {
    const lues = tachesDuPlanning([
      { ...etapeDevis, nom: '   ' },
      { ...etapeDevis, debut: '2026-02-30' },
      { ...etapeDevis, debut: '2026-12-06', fin: '2026-12-01' },
      { ...etapeDevis, fin: undefined },
      { ...etapeDevis, chantierId: ECOLE },
      { ...etapeDevis, avancement: 100 },
      { ...etapeDevis, avancement: '100' },
      null, 'texte', 42, [],
      etapeAncienne,
    ], VILLA)
    expect(lues.map(t => t.nom)).toEqual(['Pose du carrelage'])
  })

  it('colonne absente, vide ou d’un autre type : aucune étape, jamais d’erreur', () => {
    for (const valeur of [undefined, null, {}, 'x', 12, []]) expect(tachesDuPlanning(valeur, VILLA)).toEqual([])
  })

  it('avancement borné et arrondi, texte nettoyé (invisibles, espaces) et borné', () => {
    const [t] = tachesDuPlanning([{
      ...etapeDevis, avancement: -5, nom: `  Pintura\u200B   exterior ${'x'.repeat(300)}`, responsable: 'Ana\u202E  Silva', id: '',
    }], VILLA)
    expect(t.avancement).toBe(0)
    expect(t.nom.startsWith('Pintura exterior x')).toBe(true)
    expect(t.nom.length).toBeLessThanOrEqual(200)
    expect(t.responsable).toBe('Ana Silva')
    expect(t.id).toBe('etape-0')
    expect(tachesDuPlanning([{ ...etapeDevis, avancement: 99.6 }], VILLA)).toEqual([])
    expect(tachesDuPlanning([{ ...etapeDevis, avancement: 'abc' }], VILLA)[0].avancement).toBe(0)
  })
})

describe('jourTravailleObra — calendrier de l’obra, sauf retouche de « Equipa por dia »', () => {
  const semaine = calendrierObra('PT', {})
  it('du lundi au vendredi par défaut, fériés du pays exclus', () => {
    const travaille = jourTravailleObra({}, semaine)
    expect(travaille('2026-12-02')).toBe(true) // mercredi
    expect(travaille('2026-12-05')).toBe(false) // samedi
    expect(travaille('2026-12-08')).toBe(false) // Imaculada Conceição (férié au Portugal)
  })
  it('un samedi retouché avec une équipe est travaillé ; un jour retouché sans personne ne l’est pas', () => {
    const travaille = jourTravailleObra({ '2026-12-05': ['m-1'], '2026-12-03': [] }, semaine)
    expect(travaille('2026-12-05')).toBe(true)
    expect(travaille('2026-12-03')).toBe(false)
  })
  it('colonne illisible : le calendrier seul', () => {
    expect(jourTravailleObra('n’importe quoi', semaine)('2026-12-02')).toBe(true)
  })
})

describe('planningJourParJour', () => {
  const tousLesJours = () => true
  it('d’aujourd’hui à l’horizon : les jours qui ont une étape, rangées par heure puis par nom', () => {
    const planning = planningJourParJour(
      [tache('Pintura', '2026-12-01', '2026-12-02'), tache('Betão', '2026-12-02', '2026-12-02', '08:00'), tache('Andaimes', '2026-12-02', '2026-12-03', '07:30')],
      { aujourdhui: '2026-12-02', estTravaille: tousLesJours },
    )
    expect(planning).toEqual([
      { jour: '2026-12-02', taches: [expect.objectContaining({ nom: 'Andaimes' }), expect.objectContaining({ nom: 'Betão' }), expect.objectContaining({ nom: 'Pintura' })] },
      { jour: '2026-12-03', taches: [expect.objectContaining({ nom: 'Andaimes' })] },
    ])
  })

  it('les jours passés ne sont pas montrés, ni ceux au-delà de l’horizon (31 jours, aujourd’hui compris)', () => {
    const planning = planningJourParJour([tache('Longue', '2026-11-01', '2027-06-30')], { aujourdhui: '2026-12-18', estTravaille: tousLesJours })
    expect(planning).toHaveLength(HORIZON_PLANNING_JOURS)
    expect(planning[0].jour).toBe('2026-12-18')
    expect(planning[planning.length - 1].jour).toBe('2027-01-17')
  })

  it('jours non travaillés retirés (une étape du vendredi au lundi ne se montre pas le week-end)', () => {
    const ouvre = jourTravailleObra({}, calendrierObra('FR', {}))
    const planning = planningJourParJour([tache('Charpente', '2026-12-04', '2026-12-07')], { aujourdhui: '2026-12-04', estTravaille: ouvre })
    expect(planning.map(j => j.jour)).toEqual(['2026-12-04', '2026-12-07'])
  })

  it('aucune étape, ou aujourd’hui invalide : planning vide', () => {
    expect(planningJourParJour([], { aujourdhui: '2026-12-02', estTravaille: tousLesJours })).toEqual([])
    expect(planningJourParJour([tache('A', '2026-12-01', '2026-12-31')], { aujourdhui: '2026-13-01', estTravaille: tousLesJours })).toEqual([])
  })

  it('passage d’année et de mois en UTC, sans glissement de jour', () => {
    const planning = planningJourParJour([tache('Réveillon', '2026-12-31', '2027-01-01')], { aujourdhui: '2026-12-30', horizonJours: 3, estTravaille: tousLesJours })
    expect(planning.map(j => j.jour)).toEqual(['2026-12-31', '2027-01-01'])
  })
})
