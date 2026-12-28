/** Messages du design final, les calculs : dates, lecture et rangement des ordres, heures libres, durées, aperçus. */
import { readFileSync } from 'node:fs'
import { Camera } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { apercuDe, texteAutomatique } from '@/components/dashboard/final/mensagens/apercu'
import { chevauchement, evenementsDuJour, heuresLibres, reservationsDuJour, type Occupation } from '@/components/dashboard/final/mensagens/creneaux'
import { echeance, heureCourte, jourDeReception, lireInstant, quand, recuIlYA } from '@/components/dashboard/final/mensagens/dates'
import { CONVERSATIONS_AU_PLUS, MESSAGES_AU_PLUS, MESSAGES_D_UN_RENDEZ_VOUS, ORDRES_AU_PLUS } from '@/components/dashboard/final/mensagens/limites'
import { jourNonTravaille, lireOrdre, ranger, type LigneOrdre, type Ordre } from '@/components/dashboard/final/mensagens/ordre'
import { correspond } from '@/components/dashboard/final/mensagens/recherche'
import { avecLaReponse, creneauEnMots, DUREE_DE_DEPART, DUREES, reponsesRapides } from '@/components/dashboard/final/mensagens/textes'
import type { Conversation, Message } from '@/hooks/dashboard/useMessagerie'
import type { EvenementEcran } from '@/lib/btp/agenda-regles'
import { propre } from '../helpers/ecran-final'
import { conversation, message } from '../helpers/messagerie-simulee'
import { ordreRecu, reservation } from '../helpers/messages-finaux'

const MAINTENANT = new Date(2026, 9, 12, 10, 0)
const lire = (ligne: unknown, pays: 'FR' | 'PT' = 'FR', isPt = false) => lireOrdre(ligne as LigneOrdre, pays, isPt)
const un = (id: string, statut: string, plus: Record<string, unknown> = {}): Ordre => lire(ordreRecu(id, statut, plus))!

describe('dates', () => {
  it.each([
    [new Date(2026, 9, 12, 8, 5), "Aujourd'hui, 08:05", 'Hoje, 08:05'],
    [new Date(2026, 9, 11, 23, 59), 'Hier, 23:59', 'Ontem, 23:59'],
    [new Date(2026, 8, 3, 7, 0), '03/09, 07:00', '03/09, 07:00'],
    [new Date(2025, 8, 3, 7, 0), '03/09/2025, 07:00', '03/09/2025, 07:00'],
  ])('sous un message, %s : le jour en clair, l’année seulement si elle est loin', (date, fr, pt) => {
    expect([quand(date, MAINTENANT, false), quand(date, MAINTENANT, true)]).toEqual([fr, pt])
  })

  it.each([
    [new Date(2026, 9, 12, 9, 59, 40), "à l'instant", 'agora', "À l'instant", 'Agora mesmo'],
    // L'horloge du serveur peut être en avance.
    [new Date(2026, 9, 12, 10, 3), "à l'instant", 'agora', "À l'instant", 'Agora mesmo'],
    [new Date(2026, 9, 12, 9, 18), '42 min', '42 min', 'Il y a 42 min', 'Há 42 min'],
    [new Date(2026, 9, 12, 7, 5), '2 h', '2 h', 'Il y a 2 h', 'Há 2 h'],
    [new Date(2026, 9, 11, 23, 0), 'Hier', 'Ontem', 'Hier', 'Ontem'],
    [new Date(2026, 9, 2, 23, 0), '02/10', '02/10', '02/10', '02/10'],
  ])('temps passé depuis %s', (date, fr, pt, carteFr, cartePt) => {
    const dits = [heureCourte(date, MAINTENANT, false), heureCourte(date, MAINTENANT, true), recuIlYA(date, MAINTENANT, false), recuIlYA(date, MAINTENANT, true)]
    expect(dits.map(propre)).toEqual([fr, pt, carteFr, cartePt])
  })

  it.each([
    ['2026-10-12', "aujourd'hui", 'hoje'], ['2026-10-13', 'demain', 'amanhã'], ['2026-10-11', 'hier', 'ontem'],
    ['2026-10-26', 'dans 14 jours', 'daqui a 14 dias'], ['2026-10-02', 'il y a 10 jours', 'há 10 dias'],
  ])('échéance %s, passage à l’heure d’hiver compris', (cle, fr, pt) => {
    expect([echeance(cle, MAINTENANT, false), echeance(cle, MAINTENANT, true)]).toEqual([fr, pt])
  })

  it('vingt minutes de part et d’autre de minuit et de l’an : c’était hier', () => {
    const [avant, apres] = [new Date(2026, 11, 31, 23, 50), new Date(2027, 0, 1, 0, 10)]
    expect([heureCourte(avant, apres, false), recuIlYA(avant, apres, true), quand(avant, apres, false), jourDeReception(avant, apres, false)]).toEqual(['Hier', 'Ontem', 'Hier, 23:50', 'hier'])
    expect([echeance('2027-01-01', avant, false), echeance('2026-12-31', apres, true)]).toEqual(['demain', 'ontem'])
  })

  it('jour de réception, et date illisible', () => {
    expect([jourDeReception(MAINTENANT, MAINTENANT, false), jourDeReception(new Date(2026, 9, 11), MAINTENANT, true), jourDeReception(new Date(2026, 9, 1), MAINTENANT, false)]).toEqual(["aujourd'hui", 'ontem', '01/10'])
    expect([lireInstant('n’importe quoi'), lireInstant(null), lireInstant(12)]).toEqual([null, null, null])
  })
})

describe('lecture d’un ordre', () => {
  it('une ligne sans ordre, ou abîmée, ne casse rien', () => {
    expect([lire(null), lire({}), lire({ id: 'x' }), lire({ id: 'x', ordre_mission: 'texte' })]).toEqual([null, null, null, null])
    expect(lire({ id: 'x', conversation_id: 'c', ordre_mission: { titre: 12, adresse: null, date_souhaitee: '31/02/2026', statut: 'inconnu', urgence: 'toString', duration_minutes: '60', arrival_time: 'matin' } }, 'PT', true)).toMatchObject({
      titre: 'Ordem de serviço', client: 'Contact', adresse: '', date: '', heure: '', minutes: 0, urgence: 'normale', etape: 'en_attente', recu: null,
    })
  })

  it('l’heure prend deux chiffres et la date perd son heure', () => {
    expect(un('a', 'accepte', { arrival_time: '9:00:00', date_souhaitee: '2026-10-13T08:00:00Z', duration_minutes: 240 })).toMatchObject({ heure: '09:00', date: '2026-10-13', minutes: 240 })
  })

  it('jour férié du pays du lieu, pas de celui de la société', () => {
    // 5 octobre : férié au Portugal seulement. 14 juillet : en France seulement.
    const jour = (date_souhaitee: string, adresse: string, pays: 'FR' | 'PT', isPt = false) => jourNonTravaille(lire(ordreRecu('a', 'en_attente', { date_souhaitee, adresse }), pays, isPt)!, isPt)
    expect(jour('2026-10-05', 'Rua do Ensaio 1, 4000-001 Porto', 'FR')).toBe('jour férié')
    expect(jour('2026-10-05', '1 rue du Test, 69001 Lyon', 'PT')).toBe('')
    expect(jour('2026-07-14', '1 rue du Test', 'FR', true)).toBe('feriado')
    expect([jour('2026-10-10', '', 'FR'), jour('2026-10-10', '', 'PT', true), jour('2026-10-13', '', 'FR'), jour('', '', 'FR')]).toEqual(['week-end', 'fim de semana', '', ''])
  })
})

describe('rangement', () => {
  const ids = (ordres: readonly Ordre[]) => ordres.map(({ id }) => id)
  const TOUS = [
    un('fini-vieux', 'termine', { date_souhaitee: '2026-09-01' }), un('basse', 'en_attente', { urgence: 'basse', date_souhaitee: '2026-10-12' }),
    un('sans-date', 'en_attente', { urgence: 'urgente', date_souhaitee: '' }), un('urgente', 'en_attente', { urgence: 'urgente', date_souhaitee: '2026-10-20' }),
    un('haute', 'en_attente', { urgence: 'haute', date_souhaitee: '2026-10-12' }), un('refuse', 'refuse'), un('planifie', 'accepte', { date_souhaitee: '2026-10-14' }),
    un('planifie-tot', 'accepte', { date_souhaitee: '2026-10-13' }), un('en-cours', 'en_cours'), un('fini-recent', 'termine', { date_souhaitee: '2026-10-01' }),
  ]

  it('à traiter par urgence puis date ; le suivi par étape, les plus récents d’abord une fois finis', () => {
    const { aTraiter, suivi } = ranger(TOUS)
    expect(ids(aTraiter)).toEqual(['urgente', 'sans-date', 'haute', 'basse'])
    expect(ids(suivi)).toEqual(['en-cours', 'planifie-tot', 'planifie', 'fini-recent', 'fini-vieux', 'refuse'])
  })

  it('sans date, à la fin de son étape, fini ou non', () => {
    const etape = (statut: string) => ids(ranger([un('sans', statut, { date_souhaitee: '' }), un('vieux', statut, { date_souhaitee: '2025-12-31' }), un('neuf', statut, { date_souhaitee: '2026-01-02' })]).suivi)
    expect([etape('en_cours'), etape('accepte'), etape('termine'), etape('refuse')]).toEqual([['vieux', 'neuf', 'sans'], ['vieux', 'neuf', 'sans'], ['neuf', 'vieux', 'sans'], ['neuf', 'vieux', 'sans']])
  })

  it('un filtre ne garde que son étape', () => {
    expect(ids(ranger(TOUS, 'accepte').suivi)).toEqual(['planifie-tot', 'planifie'])
    expect(ids(ranger(TOUS, 'accepte').aTraiter)).toEqual([])
  })
})

describe('heures libres', () => {
  const pris = (debut: number, fin: number): Occupation => ({ debut: debut * 60, fin: fin * 60 })

  it('une demi-journée entière doit être libre ; trois au plus, dans l’ordre de la journée', () => {
    expect(heuresLibres('2026-10-13', [], 240, MAINTENANT)).toEqual(['09:00', '10:00', '14:00'])
    expect(heuresLibres('2026-10-13', [pris(9, 10)], 240, MAINTENANT)).toEqual(['10:00', '14:00', '15:00'])
    expect(heuresLibres('2026-10-13', [pris(12, 13), pris(17, 18)], 240, MAINTENANT)).toEqual(['08:00', '13:00'])
    expect(heuresLibres('2026-10-13', [pris(0, 24)], 240, MAINTENANT)).toEqual([])
  })

  it('aujourd’hui, jamais une heure passée ni trop proche ; hier, aucune', () => {
    expect(heuresLibres('2026-10-12', [], 60, MAINTENANT)).toEqual(['13:00', '14:00', '15:00'])
    expect(heuresLibres('2026-10-12', [], 60, new Date(2026, 9, 12, 13, 30))).toEqual(['15:00', '16:00'])
    expect(heuresLibres('2026-10-11', [], 60, MAINTENANT)).toEqual([])
  })

  it('le rendez-vous de l’ordre lui-même, un annulé et celui d’un ordre refusé ne prennent pas de place', () => {
    const ordre = un('a', 'en_attente', { mission_id: 'r-ordre' })
    const refuse = un('b', 'refuse', { mission_id: 'r-refuse' })
    // Accepté à 14 h pour deux heures ; l'agenda de la page le montre encore à 09:00.
    const accepte = un('c', 'accepte', { mission_id: 'r-accepte', arrival_time: '14:00', duration_minutes: 120 })
    const reservations = [
      reservation('r-ordre'), reservation('r-refuse'), reservation('r-accepte'), reservation('r-annule', { status: 'cancelled' }),
      reservation('r-autre', { booking_time: '11:00:00', duration_minutes: 30 }), reservation('r-demain', { booking_date: '2026-10-14' }),
    ]
    expect(reservationsDuJour('2026-10-13', reservations, [ordre, refuse, accepte], ordre)).toEqual([{ debut: 840, fin: 960 }, { debut: 660, fin: 690 }])
  })

  it('deux ordres qui attendent le même jour : le 09:00 posé d’avance par l’autre n’est choisi par personne', () => {
    const [ordre, voisin] = [un('a', 'en_attente', { mission_id: 'r-a' }), un('b', 'en_attente', { mission_id: 'r-b' })]
    expect(reservationsDuJour('2026-10-13', [reservation('r-a'), reservation('r-b')], [ordre, voisin], ordre)).toEqual([])
  })

  it('un rendez-vous de deux jours prend aussi le jour travaillé suivant, week-end sauté', () => {
    const pris = (jour: string) => reservationsDuJour(jour, [reservation('long', { booking_date: '2026-10-16', duration_minutes: 960 }), reservation('court', { booking_date: '2026-10-16' })], [], un('o', 'en_attente'))
    expect(['2026-10-17', '2026-10-19', '2026-10-20'].map((jour) => pris(jour))).toEqual([[], [{ debut: 0, fin: 1440 }], []])
  })

  it('agenda de la société : journée entière, durée inconnue, annulé', () => {
    const evenement = (plus: Partial<EvenementEcran>) => ({ date: '2026-10-13', statut: 'prevu', journeeEntiere: false, heureDebut: '09:30', heureFin: null, ...plus }) as EvenementEcran
    const lus = evenementsDuJour('2026-10-13', [
      evenement({}), evenement({ heureFin: '11:00' }), evenement({ journeeEntiere: true, heureDebut: null }), evenement({ statut: 'annule' }), evenement({ heureDebut: null }), evenement({ date: '2026-10-14' }),
    ])
    expect(lus).toEqual([{ debut: 570, fin: 630 }, { debut: 570, fin: 660 }, { debut: 0, fin: 1440 }])
  })

  it('deux rendez-vous qui se touchent ne se gênent pas', () => {
    expect(chevauchement([pris(8, 9), pris(13, 14)], '09:00', 240)).toBeUndefined()
    expect(chevauchement([pris(12, 14), pris(10, 11)], '09:00', 240)).toEqual(pris(10, 11))
  })
})

describe('textes', () => {
  it('le créneau bloqué, et ce qui déborde sur le lendemain', () => {
    const duree = (id: string) => DUREES.find((une) => une.id === id)!
    expect(creneauEnMots('10:00', DUREE_DE_DEPART, false)).toBe('10:00 → 14:00')
    expect([creneauEnMots('20:00', duree('jour'), false), creneauEnMots('20:00', duree('jour'), true)]).toEqual(['20:00 → 04:00 le lendemain', '20:00 → 04:00 do dia seguinte'])
    expect([creneauEnMots('08:00', duree('deux'), false), creneauEnMots('08:00', duree('deux'), true)]).toEqual(['08:00, 2 jours', '08:00, 2 dias'])
  })

  it('la fin de chaque durée, à la minute, et les heures envoyées au serveur', () => {
    expect(DUREES.map((duree) => [creneauEnMots('09:15', duree, false), String(duree.minutes / 60)])).toEqual([
      ['09:15 → 09:45', '0.5'], ['09:15 → 10:15', '1'], ['09:15 → 10:45', '1.5'], ['09:15 → 11:15', '2'], ['09:15 → 12:15', '3'],
      ['09:15 → 13:15', '4'], ['09:15 → 13:15', '4'], ['09:15 → 17:15', '8'], ['09:15, 2 jours', '16'],
    ])
  })

  it('une réponse rapide remplace la précédente, jamais ce qui est tapé', () => {
    const [premiere, seconde] = reponsesRapides(false, false)
    expect(avecLaReponse('  ', premiere.texte)).toBe(premiere.texte)
    expect(avecLaReponse(premiere.texte, seconde.texte)).toBe(seconde.texte)
    expect(avecLaReponse('Bonjour Madame.', seconde.texte)).toBe(`Bonjour Madame. ${seconde.texte}`)
    expect([reponsesRapides(false, true), reponsesRapides(true, true)].map((r) => r.map(({ nom }) => nom))).toEqual([
      ['A caminho', 'Terminado', 'Orçamento enviado', 'Fotos enviadas'],
      ['A caminho', 'Terminado', 'Orçamento enviado', 'Fotos enviadas', 'Problema encontrado', 'Acesso necessário'],
    ])
  })

  it('recherche sans accents ni majuscules', () => {
    expect([correspond('Régie Élan', 'regie ela'), correspond('Régie', ' RÉG '), correspond('Régie', 'syndic')]).toEqual([true, true, false])
  })
})

it('les limites annoncées à l’écran sont celles de la route', () => {
  const route = readFileSync('app/api/pro/messagerie/route.ts', 'utf8')
  const limites = [...route.matchAll(/\.limit\((\d+|MESSAGES_MAX)\)|MESSAGES_MAX = (\d+)/g)].map(([, limite, valeur]) => valeur ?? limite)
  expect(limites).toEqual(['200', '100', '50', 'MESSAGES_MAX', '1'])
  expect([MESSAGES_AU_PLUS, ORDRES_AU_PLUS, CONVERSATIONS_AU_PLUS]).toEqual([200, 100, 50])
  const duRendezVous = readFileSync('app/api/booking-messages/route.ts', 'utf8')
  expect([/MESSAGE_LIMIT = (\d+)/.exec(duRendezVous)?.[1], duRendezVous.includes('.limit(MESSAGE_LIMIT)')]).toEqual([String(MESSAGES_D_UN_RENDEZ_VOUS), true])
})

describe('aperçu et messages automatiques', () => {
  const conv = (last_message_preview: unknown) => conversation('c1', 'Régie Un', { last_message_preview }) as unknown as Conversation
  const vu = (apercu: unknown, isPt = false, ordres: Ordre[] = []) => apercuDe(conv(apercu), ordres, isPt).texte

  it('les aperçus écrits en français par la base passent dans la langue de l’écran', () => {
    const ordres = [un('vieux', 'termine', { titre: 'Ancien' }), { ...un('neuf', 'en_attente', { titre: 'Récent' }), recu: new Date(2026, 9, 12) }]
    expect([vu('Ordre de mission', true), vu('Ordre de mission'), vu('Ordre de mission', false, ordres)]).toEqual(['Ordem de serviço', 'Ordre de service', 'Récent'])
    expect([vu('Photo', true), vu('Message vocal', true), vu('Message vocal')]).toEqual(['Fotografia', 'Mensagem de voz', 'Message vocal'])
    expect([vu('📷 Photo', true), vu('🎤 Vocal', true), vu('🎤 Vocal'), vu('🎤 Message vocal')]).toEqual(['Fotografia', 'Mensagem de voz', 'Message vocal', 'Message vocal'])
    expect([apercuDe(conv('📷 Photo'), [], true).icone, apercuDe(conv('Vocal'), [], true)]).toEqual([Camera, { texte: 'Vocal' }])
    expect([vu(null), vu('Photo du mur'), vu('📄 Devis DEV-1')]).toEqual(['', 'Photo du mur', 'Devis DEV-1'])
  })

  it('l’étape d’un ordre se dit dans la langue de l’écran ; un avis inconnu reste tel quel, sans émoticône', () => {
    const avis = (content: string, statut?: string) => message('c1', content, { type: 'system', metadata: { statut } }) as unknown as Message
    expect([texteAutomatique(avis('✅ Mission acceptée', 'accepte'), undefined, true), texteAutomatique(avis('✅ Mission acceptée', 'accepte'), undefined, false)]).toEqual(['Ordem de serviço aceite', 'Ordre de service accepté'])
    expect(texteAutomatique(avis('✅ Autre avis'), undefined, true)).toBe('Autre avis')
  })
})
