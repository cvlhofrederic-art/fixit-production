import { describe, expect, it } from 'vitest'
import {
  calculerHeures, estAutomatique, notesAffichees, postesProposes, remarqueDuServeur, resumeParEmploye, semaineDe, type PointageLu,
} from '@/lib/btp/pointages-historique'
import { NOTE_A_REGULARISER, NOTE_DEPART_APRES_COUPURE, NOTE_DOUBLON } from '@/lib/btp/pointage-regles'

const pointage = (date: string, employe: string, heuresTravaillees: number): PointageLu => ({ id: `${date}-${employe}`, date, employe, heureArrivee: '08:00', heuresTravaillees })

describe('heures d’une saisie à la main', () => {
  it.each([
    ['une journée, pause déduite', '08:00', '17:00', 60, 8],
    ['des minutes', '08:15', '12:00', 0, 3.75],
    ['un départ avant l’arrivée', '17:00', '08:00', 0, 0],
    ['une pause plus longue que la présence', '08:00', '08:30', 60, 0],
  ])('%s', (_, arrivee, depart, pause, attendu) => {
    expect(calculerHeures(arrivee, depart, pause)).toBe(attendu)
  })
})

describe('semaine d’un jour', () => {
  it.each([
    ['un mercredi', new Date(2026, 11, 23), '2026-12-21', '2026-12-27'],
    ['un lundi', new Date(2026, 11, 21), '2026-12-21', '2026-12-27'],
    ['un dimanche soir', new Date(2026, 11, 27, 23, 59), '2026-12-21', '2026-12-27'],
    ['à cheval sur deux années', new Date(2027, 0, 1), '2026-12-28', '2027-01-03'],
  ])('%s', (_, jour, debut, fin) => {
    expect(semaineDe(jour)).toEqual({ debut, fin })
  })
})

describe('notes posées par le serveur', () => {
  it('se traduisent en portugais, avec l’heure de la dernière présence ; un texte libre reste tel quel', () => {
    const notes = `${NOTE_DEPART_APRES_COUPURE} ; dernière présence vue sur le chantier à 16:42 : à vérifier. Voir avec le chef`
    expect(notesAffichees(notes, true)).toBe('Saída registada manualmente após uma interrupção do acompanhamento GPS; última presença registada na obra às 16:42: a verificar. Voir avec le chef')
    expect(notesAffichees(notes, false)).toBe(notes)
    expect(notesAffichees(`${NOTE_A_REGULARISER} ${NOTE_DOUBLON}`, true)).toBe('Saída não registada: a regularizar. Registo em duplicado: a verificar.')
  })

  it.each([
    [NOTE_A_REGULARISER, 'a_regulariser'], [NOTE_DOUBLON, 'a_regulariser'], [`${NOTE_DEPART_APRES_COUPURE} ; …`, 'a_verifier'], ['Pluie', null], [undefined, null], [null, null],
  ])('« %s » : %s', (notes, attendu) => {
    expect(remarqueDuServeur({ notes })).toBe(attendu)
  })
})

describe('pointages d’une société', () => {
  it('le téléphone et « Pointer ici » sont automatiques ; sans méthode connue, c’est une saisie à la main', () => {
    expect(['geo_auto', 'geo_confirme', 'manuel', undefined].map((mode) => estAutomatique({ mode }))).toEqual([true, true, false, false])
  })

  it('résumé de la semaine : bornes comprises, un total par personne, sans ligne sans nom', () => {
    const lignes = [pointage('2026-12-21', 'Ana', 8), pointage('2026-12-21', 'Ana', 1), pointage('2026-12-27', 'Rui', 2), pointage('2026-12-20', 'Ana', 5), pointage('2026-12-22', '', 3)]
    expect(resumeParEmploye(lignes, { debut: '2026-12-21', fin: '2026-12-27' })).toEqual([
      { employe: 'Ana', parJour: { 1: 9 }, total: 9 }, { employe: 'Rui', parJour: { 0: 2 }, total: 2 },
    ])
  })

  it('les fonctions proposées suivent la langue ; la valeur portugaise d’origine reste enregistrée', () => {
    expect(postesProposes(true)[0]).toEqual(['Chefe de obra', 'Encarregado'])
    expect(postesProposes(false).every(([valeur, libelle]) => valeur === libelle)).toBe(true)
  })
})
