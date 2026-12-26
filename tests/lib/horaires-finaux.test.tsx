/**
 * Écran Horaires du design final : semaine lue en base, lots qu'un client peut demander, indicateurs, dans les deux langues.
 * Aucune donnée réelle.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { heuresParSemaine, joursOuverts, lotsOuverts, ouverture } from '@/components/dashboard/final/horaires/Indicateurs'
import { heuresEcrites, jourAbrege, lotsActifs, lotsRetires, messageDuRefus } from '@/components/dashboard/final/horaires/lignes'
import type { Chiffres } from '@/components/dashboard/final/commun/Indicateurs'
import { heuresInversees, lotOuvertCeJour, minutesReservables, semaineEnregistree } from '@/lib/agenda/horaires'
import type { Availability, Service } from '@/lib/types'

const creneau = (jour: number, debut: unknown = '09:00:00', fin: unknown = '12:30:00', plus: Record<string, unknown> = {}) =>
  ({ id: `c${jour}`, artisan_id: 'f', day_of_week: jour, slot_type: 'rdv', is_available: true, start_time: debut, end_time: fin, ...plus }) as unknown as Availability
const semaine = (...creneaux: unknown[]) => semaineEnregistree(creneaux as Availability[])
const prestation = (id: string, name: unknown = `Lot ${id}`, active = true) => ({ id, artisan_id: 'f', name, active }) as unknown as Service

/** Texte d'un morceau d'écran, espaces insécables rendues ordinaires. */
function texte(noeud: ReactNode): string {
  const brut = (n: ReactNode): string => {
    if (Array.isArray(n)) return n.map(brut).join('')
    if (isValidElement(n)) return brut((n as ReactElement<{ children?: ReactNode }>).props.children)
    return typeof n === 'string' || typeof n === 'number' ? String(n) : ''
  }
  return brut(noeud).replace(/\s/g, ' ')
}
const dit = ({ valeur, complement, legende }: Chiffres) => `${texte(valeur)}${texte(complement)} ${texte(legende)}`
/** Couleur et infobulle de chaque élément du mini graphique. */
function graphique({ graphique: g }: Chiffres): string[] {
  if (g?.type === 'cases' || g?.type === 'parts') return g.elements.map((e) => `${e.couleur ?? '-'} ${texte(e.bulle as ReactNode)}`)
  if (g?.type === 'barres') return g.valeurs.map((valeur, i) => `${valeur} ${texte(g.bulle?.(i) as ReactNode)}`)
  return []
}

describe('semaine lue en base', () => {
  it('lundi d’abord, sans jour ni heure inventés', () => {
    const jours = semaine(creneau(1), creneau(0, '10:00', '11:00', { is_available: false }), creneau(3, null, 1200))
    expect(jours.map(({ jour }) => jour)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(jours[0]).toEqual({ jour: 1, etat: 'ouvert', debut: '09:00', fin: '12:30' })
    expect(jours[1]).toEqual({ jour: 2, etat: 'jamais réglé', debut: '', fin: '' })
    expect(jours[2]).toEqual({ jour: 3, etat: 'ouvert', debut: '', fin: '' })
    expect(jours[6]).toEqual({ jour: 0, etat: 'fermé', debut: '10:00', fin: '11:00' })
  })

  it('les visites de l’artisan n’ouvrent pas la société ; une ligne abîmée ne casse rien', () => {
    const jours = semaine(null, creneau(2, '14:00', '17:00', { slot_type: 'visite' }), creneau(4, '08:00', '10:00', { slot_type: null }))
    expect(jours.filter(({ etat }) => etat === 'ouvert').map(({ jour }) => jour)).toEqual([4])
  })

  it('une fin avant le début, déjà enregistrée, compte pour zéro', () => {
    const [lundi] = semaine(creneau(1, '17:00', '09:00'))
    expect(heuresInversees(lundi)).toBe(true)
    expect(minutesReservables(lundi)).toBe(0)
    expect(heuresInversees({ debut: '09:00', fin: '09:00' })).toBe(true)
    expect(heuresInversees({ debut: '09:00', fin: '' })).toBe(false)
  })
})

describe('lots qu’un client peut demander', () => {
  it('même règle que la page publique', () => {
    expect(lotOuvertCeJour('a', 1, {})).toBe(true)
    expect(lotOuvertCeJour('a', 1, { 1: ['a'] })).toBe(true)
    expect(lotOuvertCeJour('a', 1, { 1: ['b'], 2: ['a'] })).toBe(false)
    // Coché nulle part : demandé tous les jours, même quand d'autres lots le sont.
    expect(lotOuvertCeJour('a', 1, { 1: ['b'] })).toBe(true)
    expect(lotOuvertCeJour('a', 1, { 1: null, 2: 'a' } as never)).toBe(true)
  })

  it('actifs seulement ; un lot désactivé ou supprimé, mais coché, reste à décocher', () => {
    const services = [prestation('a'), prestation('b', '  '), prestation('c', 'Muro', false), null as unknown as Service]
    expect(lotsActifs(services, false)).toEqual([{ id: 'a', nom: 'Lot a' }, { id: 'b', nom: 'Sans nom' }])
    expect(lotsActifs(null, true)).toBe('non lue')
    expect(lotsRetires(['a', 'c', 'z'], services, true)).toEqual([{ id: 'c', nom: 'Muro (inativo)' }, { id: 'z', nom: 'Lote eliminado' }])
    expect(lotsRetires(['c', 'z'], services, false).map(({ nom }) => nom)).toEqual(['Muro (inactif)', 'Lot supprimé'])
  })
})

describe('écriture', () => {
  it.each([[570, '9,5 h'], [555, '9,25 h'], [600, '10 h'], [0, '0 h'], [6000, '100 h']])('%i minutes : %s', (minutes, attendu) => {
    expect(texte(heuresEcrites(minutes))).toBe(attendu)
  })

  it('jours et refus, dans les deux langues', () => {
    expect([jourAbrege(0, true), jourAbrege(1, false)]).toEqual(['Dom', 'Lun'])
    expect(messageDuRefus('Lundi', false)).toBe("Enregistrement impossible : l'heure de fin de lundi doit être postérieure à l'heure de début. Modification annulée.")
    expect(messageDuRefus('Sexta-feira', true)).toBe('Erro ao guardar: a hora de fim de sexta-feira tem de ser posterior à hora de início. Alteração anulada.')
  })
})

describe('indicateurs', () => {
  const deux = semaine(creneau(1), creneau(2, '11:00', '19:00'), creneau(3, '08:00', '09:00', { is_available: false }))
  const lots = [{ id: 'a', nom: 'Cobertura' }, { id: 'b', nom: 'Eletricidade' }]

  it('jours ouverts : une société valide toujours les demandes de ses clients', () => {
    expect(dit(joursOuverts(deux, true, false))).toBe('2/7 demandes à valider avant intervention')
    expect(dit(joursOuverts(deux, true, true))).toBe('2/7 pedidos sempre por validar')
    expect(dit(joursOuverts(deux, false, false))).toBe('2/7 validation manuelle')
    expect(dit(joursOuverts(deux, false, true))).toBe('2/7 validação manual')
    expect(graphique(joursOuverts(deux, true, false)).slice(0, 4)).toEqual(['g Lun · 09:00 · 12:30', 'g Mar · 11:00 · 19:00', '- Mer · fermé', '- Jeu · pas encore réglé'])
  })

  it('heures par semaine et ouverture : jours réservables seulement', () => {
    expect(dit(heuresParSemaine(deux, true))).toBe('11,5 h reserváveis pelos clientes')
    expect(graphique(heuresParSemaine(deux, true)).slice(0, 3)).toEqual(['3.5 Seg · 3,5 h', '8 Ter · 8 h', '0 Qua · 0 h'])
    expect(dit(ouverture(deux, false))).toBe("09:00 jusqu'à 19:00")
    expect(graphique(ouverture(deux, false))).toEqual([
      'a 08:00 à 10:00 · 1 jour', 'a 10:00 à 12:00 · 2 jours', 'a 12:00 à 14:00 · 2 jours', 'a 14:00 à 16:00 · 1 jour', 'a 16:00 à 18:00 · 1 jour', 'a 18:00 à 20:00 · 1 jour',
    ])
    expect(graphique(ouverture(semaine(creneau(1)), true)).at(-1)).toBe('- 18:00 às 20:00 · fechado')
    // Fin la plus tardive de la semaine, même si un jour suivant finit plus tôt ; une tranche commence où la journée finit : fermée.
    const matins = ouverture(semaine(creneau(1, '08:00', '10:00'), creneau(2, '08:30', '09:00')), false)
    expect(dit(matins)).toBe("08:00 jusqu'à 10:00")
    expect(graphique(matins).slice(0, 2)).toEqual(['a 08:00 à 10:00 · 2 jours', '- 10:00 à 12:00 · fermé'])
    expect(dit(ouverture(semaine(creneau(1, '18:00', '08:00')), true))).toBe('— nenhuma hora aberta')
  })

  it('lots ouverts : au moins un jour ouvert où un client peut les demander', () => {
    expect(dit(lotsOuverts(deux, lots, {}, true))).toBe('2/2 todos, todos os dias')
    // « b » n'est coché que le mercredi, fermé.
    const choix = lotsOuverts(deux, lots, { 1: ['a'], 2: ['a'], 3: ['b'] }, false)
    expect(dit(choix)).toBe('1/2 choix par jour')
    expect(graphique(choix).map((ligne) => ligne.replace(/^\S+ /, ''))).toEqual(['Cobertura · ouvert', 'Eletricidade · fermé'])
    expect(graphique(choix)[1]).toMatch(/^d /)
    expect(dit(lotsOuverts(semaine(creneau(1, '09:00', '10:00', { is_available: false })), lots, {}, false))).toBe('0/2 aucune heure ouverte')
    // Seul jour ouvert, mais heures inversées : aucun client n'y trouve de créneau.
    expect(dit(lotsOuverts(semaine(creneau(1, '18:00', '08:00')), lots, {}, true))).toBe('0/2 nenhuma hora aberta')
    expect(dit(lotsOuverts(semaine(creneau(1, '18:00', '08:00'), creneau(2)), lots, { 1: ['a'], 2: ['b'] }, true))).toBe('1/2 escolha por dia')
  })

  it('beaucoup de lots : une part par famille de métier', () => {
    const beaucoup = Array.from({ length: 20 }, (_, i) => ({ id: `l${i}`, nom: i % 2 ? `Cobertura ${i}` : `Eletricidade ${i}` }))
    expect(graphique(lotsOuverts(deux, beaucoup, {}, true))).toHaveLength(2)
    expect(graphique(lotsOuverts(deux, beaucoup, {}, true))[0]).toMatch(/· 10\/10$/)
    // L'électricité n'est cochée que le mercredi, fermé : sa famille est grise.
    const parJour = { 1: beaucoup.filter((_, i) => i % 2).map(({ id }) => id), 2: ['l1'], 3: beaucoup.filter((_, i) => i % 2 === 0).map(({ id }) => id) }
    expect(graphique(lotsOuverts(deux, beaucoup, parJour, true))[0]).toBe('d Eletricidade · 0/10')
  })

  it('rien en base : « pas encore réglé », sans zéro ni semaine inventée', () => {
    const vide = semaine()
    for (const chiffres of [joursOuverts(vide, false, false), heuresParSemaine(vide, false), ouverture(vide, false), lotsOuverts(vide, lots, {}, false)]) {
      expect(chiffres).toEqual({ valeur: '—', absent: true, legende: 'pas encore réglé' })
    }
    expect(joursOuverts(vide, false, true).legende).toBe('ainda por definir')
    expect(lotsOuverts(vide, [], {}, true).legende).toBe('nenhum lote ativo')
    expect(lotsOuverts(vide, 'non lue', {}, false).absent).toBe(true)
  })

  it('tout fermé : dit, et en couleur d’alerte', () => {
    const chiffres = joursOuverts(semaine(creneau(1, '09:00', '10:00', { is_available: false })), true, true)
    expect([chiffres.ton, dit(chiffres)]).toEqual(['warn', '0/7 nenhum dia aberto'])
  })
})
