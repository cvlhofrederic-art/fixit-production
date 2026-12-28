/** Calculs du Planning Gantt du design final : chantiers montrés, tâches décrites, travaux réalisés et verdict. */
import { describe, expect, it } from 'vitest'
import { dateDeCle } from '@/lib/agenda/dates'
import { tachesLisibles, type SousTache } from '@/lib/btp/taches-gantt'
import type { Chantier } from '@/components/dashboard/final/commun/chantier'
import {
  chantiersDuPlanning, estDatee, jourChome, nomEntier, periode, periodeDe, tachesDecrites, travauxRealises, verdictDe, type ChantierDate,
} from '@/components/dashboard/final/gantt/lignes'

const MAINTENANT = new Date(2030, 0, 16, 10)
const chantier = (id: string, plus: Partial<Chantier> & { fiche?: unknown } = {}) => ({
  id, titre: `Obra ${id}`, numero: id, actif: true, statut: 'En cours', debut: dateDeCle('2030-01-07'), fin: dateDeCle('2030-01-31'), enRetard: false, avancement: 50, fiche: {}, ...plus,
}) as unknown as Chantier
const planning = (...liste: Chantier[]) => chantiersDuPlanning(liste, { couleurs: new Map([['a', '#010203']]), pays: 'PT' })
const brute = (plus: Partial<Record<keyof SousTache, unknown>> = {}) => ({
  id: 't', nom: 'Tarefa', chantierId: 'a', responsable: ' Rui ', debut: '2030-01-07', fin: '2030-01-11', avancement: 0, couleur: '#0a0b0c', ...plus,
}) as unknown as SousTache
const decrite = (plus: Partial<Record<keyof SousTache, unknown>> = {}, fiche: unknown = {}) => tachesDecrites([brute(plus)], planning(chantier('a', { fiche } as never)), MAINTENANT)[0]

it('les chantiers vont du premier commencé au dernier, puis par numéro ; ceux sans dates ferment la marche', () => {
  const liste = planning(
    chantier('CH-010'), chantier('CH-9'), chantier('sans-fin', { fin: null, debut: dateDeCle('2029-01-01') }), chantier('fini', { actif: false }), chantier('tot', { debut: dateDeCle('2030-01-02') }),
  )
  expect(liste.map(({ id }) => id)).toEqual(['tot', 'CH-9', 'CH-010', 'sans-fin'])
})

it('un chantier dont l’année est mal tapée est sans dates : la frise n’a pas des siècles à dessiner', () => {
  const liste = planning(chantier('loin', { fin: dateDeCle('2206-01-31') }), chantier('juste'), chantier('vieux', { debut: dateDeCle('0202-01-07') }))
  expect(liste.map(({ id, debut, fin }) => [id, debut !== null, fin !== null])).toEqual([['juste', true, true], ['loin', true, false], ['vieux', false, true]])
})

describe('une tâche', () => {
  it('compte les jours de travail de son chantier et ceux perdus depuis sa fin', () => {
    expect(decrite()).toMatchObject({ statut: 'en_retard', joursTravailles: 5, joursPerdus: 3, responsable: 'Rui', couleur: '#0a0b0c' })
    // Un chantier qui travaille le samedi en perd un de plus.
    expect(decrite({}, { joursTravail: 'semaine6' }).joursPerdus).toBeGreaterThanOrEqual(3)
    expect(decrite({ avancement: 100 })).toMatchObject({ statut: 'terminé', joursPerdus: 0 })
  })
  it('attend l’heure de fin de son dernier jour pour être en retard', () => {
    expect([decrite({ fin: '2030-01-16', heureFin: '17:00', heureDebut: '08:00' }).statut, decrite({ fin: '2030-01-16', heureFin: '09:00', heureDebut: '08:00' }).statut]).toEqual(['planifié', 'en_retard'])
  })
  it.each([
    ['fin absente', { fin: undefined }], ['fin avant début', { fin: '2030-01-01' }], ['jour qui n’existe pas', { debut: '2030-02-31', fin: '2030-03-01' }], ['nombre', { debut: 12 }], ['année mal tapée', { debut: '0202-01-07' }], ['année trop lointaine', { fin: '2206-01-11' }],
  ])('%s : sans dates, elle ne se dessine pas', (_, plus) => {
    const tache = decrite(plus)
    expect([estDatee(tache), periodeDe(tache, true), periodeDe(tache, false), tache.joursTravailles]).toEqual([false, 'Sem datas', 'Sans dates', 0])
  })
  it('valeurs abîmées : la couleur du chantier, un avancement entre 0 et 100, pas d’horaire à moitié', () => {
    expect(decrite({ couleur: 'red;x', avancement: 140, nom: 3, responsable: null, heureDebut: '08:00' })).toMatchObject({ couleur: '#010203', avancement: 100, nom: '', responsable: '', heures: undefined })
    expect(decrite({ avancement: -5 }).avancement).toBe(0)
    // Un nombre écrit en texte se lit, comme dans l'application des salariés ; ce qui n'en est pas un vaut 0.
    expect(['40', 'x', null, undefined].map((avancement) => decrite({ avancement }).avancement)).toEqual([40, 0, 0, 0])
  })
  it('d’un chantier absent du planning ne compte nulle part', () => {
    expect(tachesDecrites([brute({ chantierId: 'autre' })], planning(chantier('a')), MAINTENANT)).toEqual([])
  })
})

it('une liste enregistrée abîmée se lit sans ses éléments vides', () => {
  expect([tachesLisibles(null), tachesLisibles('x'), tachesLisibles([null, 3, { id: 't' }])]).toEqual([[], [], [{ id: 't' }]])
})

describe('avancement d’un chantier', () => {
  const avec = (...parts: [avancement: number, joursTravailles: number][]) => parts.map(([avancement, joursTravailles]) => ({ avancement, joursTravailles })) as unknown as Parameters<typeof travauxRealises>[0]
  it('chaque tâche pèse sa durée, un jour au moins', () => {
    expect([travauxRealises([]), travauxRealises(avec([100, 1], [0, 3])), travauxRealises(avec([100, 0], [0, 1]))]).toEqual([null, 25, 50])
  })
  it.each([
    [54, 'En avance'], [53, 'Dans les temps'], [42, 'Dans les temps'], [41, 'À surveiller'],
  ])('%i %% de travaux pour 50 %% du temps : %s', (realises, attendu) => {
    expect(verdictDe(chantier('a') as ChantierDate, realises)?.fr).toBe(attendu)
  })
  it('hors délai l’emporte ; rien sans tâche ni avant le début', () => {
    expect(verdictDe(chantier('a', { enRetard: true }) as ChantierDate, 100)?.pt).toBe('Fora do prazo')
    expect([verdictDe(chantier('a') as ChantierDate, null), verdictDe(chantier('a', { statut: 'En attente' }) as ChantierDate, 0)]).toEqual([undefined, undefined])
  })
})

it('un jour chômé est un repos de la semaine ou un jour férié du pays', () => {
  const raison = jourChome(planning(chantier('a'))[0] as ChantierDate)
  expect(['2030-01-01', '2030-01-05', '2030-01-07'].map((cle) => raison(dateDeCle(cle)))).toEqual(['ferie', 'repos', undefined])
})

it('une période n’écrit que ce qui change', () => {
  const [a, b, c] = ['2029-12-30', '2030-01-02', '2030-01-05'].map(dateDeCle)
  expect([periode(b, b), periode(b, c), periode(a, b)]).toEqual(['02/01/2030', '02/01 → 05/01/2030', '30/12/2029 → 02/01/2030'])
  expect(nomEntier(chantier('a', { numero: undefined }))).toBe('Obra a')
})
