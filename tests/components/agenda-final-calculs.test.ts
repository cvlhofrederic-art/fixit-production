/** Agenda du design final : place des rendez-vous dans la grille, saisie du formulaire et mots, sans écran. */
import { describe, expect, it } from 'vitest'
import { decrireRendezVous, dureeEnMots, horaireEnMots, jourRelatif, memeNom, motifEnMots, motifSur, rappelEnMots, type RendezVous } from '@/components/dashboard/final/agenda/lignes'
import { heuresAMontrer, ranger } from '@/components/dashboard/final/agenda/rangement'
import { aCorriger, aEnvoyer, saisieDe, type SaisieRendezVous } from '@/components/dashboard/final/agenda/useSaisieRendezVous'
import { evenement } from '../helpers/serveur-agenda'

const rdv = (heure: string | null, duree: number | null = null, plus: Partial<RendezVous> = {}): RendezVous => ({
  cle: `e:${heure}`, id: 'x', etat: 'conf', type: '', couleur: '', titre: '', qui: '', telephone: '', adresse: '', notes: '', date: '2026-12-02', heure, journeeEntiere: false, duree, ...plus,
})
const cotes = (liste: RendezVous[]) => ranger(liste, 7).map(({ gauche, droite }) => [gauche, droite])

describe('place dans la grille', () => {
  it('la hauteur suit la durée, sans descendre sous une ligne lisible', () => {
    expect(ranger([rdv('08:00', 120)], 7)[0]).toMatchObject({ haut: 44, hauteur: 86, classes: ['ev-3'] })
    expect(ranger([rdv('08:00', 5)], 7)[0]).toMatchObject({ hauteur: 22, classes: ['ev-1'] })
    expect(ranger([rdv('08:00')], 7)[0]).toMatchObject({ hauteur: 42, classes: ['ev-2'] })
  })
  it("ceux qui se suivent gardent toute la largeur ; ceux qui se touchent, de proche en proche, se la partagent", () => {
    expect(cotes([rdv('08:00', 60), rdv('09:00', 60)])).toEqual([['calc(0% + 3px)', 'calc(0% + 3px)'], ['calc(0% + 3px)', 'calc(0% + 3px)']].map((c) => c.map((v) => v.replace('0%', '0.00%'))))
    expect(cotes([rdv('08:00', 60), rdv('08:00', 30), rdv('08:15', 60)])).toHaveLength(3)
    const colonnes = cotes([rdv('08:00', 60), rdv('08:00', 30), rdv('08:15', 60)]).map(([gauche]) => gauche)
    expect(new Set(colonnes).size).toBe(3)
  })
  it("deux dont le second commence bien après : il se pose sur le premier, dont le titre reste visible", () => {
    const [premier, second] = ranger([rdv('08:00', 120), rdv('09:30', 60)], 7)
    expect([premier.gauche, second.gauche, second.classes.includes('ev-so')]).toEqual(['3px', 'calc(34% + 3px)', true])
  })
  it("rend chaque place dans l'ordre reçu, pas dans celui des heures", () => {
    expect(ranger([rdv('12:00'), rdv('08:00')], 7).map(({ haut }) => haut)).toEqual([220, 44])
  })
  it('de 7 h à 19 h, plus tôt et plus tard si quelque chose y est', () => {
    expect(heuresAMontrer([], [])).toHaveLength(13)
    const heures = heuresAMontrer([rdv('05:30', 30), rdv('22:30', 180)], ['06:00'])
    expect([heures[0], heures[heures.length - 1]]).toEqual(['05:00', '23:00'])
    expect(heuresAMontrer([rdv('19:00', 60)], [])).toHaveLength(13)
  })
})

describe('formulaire', () => {
  const saisie = (plus: Partial<SaisieRendezVous> = {}): SaisieRendezVous => ({ ...saisieDe(evenement('x', { titre: 'Point' })), ...plus })
  it("ouvrir puis enregistrer ne change rien, quelle que soit la durée", () => {
    for (const fiche of [
      evenement('x'), evenement('x', { heureFin: null }), evenement('x', { heureFin: '10:50' }), evenement('x', { journeeEntiere: true, heureDebut: null, heureFin: null }),
      evenement('x', { heureDebut: '23:00', heureFin: '23:59', rappelMinutes: 1440, notes: 'n', adresse: 'a' }),
    ]) {
      const { id: _id, ...sansId } = fiche
      expect(aEnvoyer(saisieDe(sansId))).toEqual(sansId)
    }
  })
  it('une durée devient une heure de fin', () => {
    expect(aEnvoyer(saisie({ heure: '09:45', duree: '90' }))).toMatchObject({ heureDebut: '09:45', heureFin: '11:15' })
    expect(aEnvoyer(saisie({ duree: 'autre', heureFin: '12:20' })).heureFin).toBe('12:20')
  })
  it('refuse ce que le serveur ou le calendrier ne tiendrait pas', () => {
    const champ = (plus: Partial<SaisieRendezVous>) => aCorriger(saisie(plus), true)?.champ
    expect([champ({}), champ({ titre: '  ' }), champ({ date: '' }), champ({ date: '2026-02-30' }), champ({ date: '0206-12-02' }), champ({ date: '2206-12-02' }), champ({ heure: '' })]).toEqual([undefined, 'titre', 'date', 'date', 'date', 'date', 'heure'])
    expect([champ({ duree: 'autre', heureFin: '10:00' }), champ({ duree: 'autre', heureFin: '' }), champ({ heure: '23:00', duree: '60' }), champ({ heure: '22:59', duree: '60' })]).toEqual(['heureFin', 'heureFin', 'duree', undefined])
    expect(champ({ heure: '', duree: 'jour' })).toBeUndefined()
  })
})

describe('mots', () => {
  it('durées et horaires', () => {
    expect([45, 60, 90, 125].map((n) => dureeEnMots(n).replaceAll(/\s/g, ' '))).toEqual(['45 min', '1 h', '1 h 30', '2 h 05'])
    expect(horaireEnMots(rdv('23:30', 60), false)).toBe('23:30 à 00:30')
    expect(horaireEnMots(rdv('09:00'), true)).toBe('09:00')
    expect(horaireEnMots(rdv(null), true)).toBe('Hora por definir')
  })
  it("hier, aujourd'hui, demain, même quand l'heure change", () => {
    expect(['2026-10-24', '2026-10-25', '2026-10-26'].map((jour) => jourRelatif(jour, '2026-10-25', false))).toEqual(['Hier', "Aujourd'hui", 'Demain'])
    expect(jourRelatif('2027-03-29', '2027-03-28', true)).toBe('Amanhã')
  })
  it('motifs des absences, anciens compris', () => {
    expect([motifSur('Vacances'), motifEnMots('Férias', false), motifEnMots('Maladie', true), motifEnMots('', false), motifEnMots('Salon', true)]).toEqual(['Conge', 'Congés', 'Doença', 'Absence', 'Salon'])
  })
  it('un rappel, ou son absence', () => {
    expect([null, 0, 15, 60, 1440].map((minutes) => rappelEnMots(minutes, false))).toEqual(['Sans rappel', "À l'heure", '15 min avant', '1 h avant', 'La veille'])
    expect([null, 0, 15, 60, 1440].map((minutes) => rappelEnMots(minutes, true))).toEqual(['Sem lembrete', 'À hora', '15 min antes', '1 h antes', 'Na véspera'])
  })
  it("deux agendas du même nom, majuscules et accents mis à part", () => {
    expect([memeNom(' Équipe', 'equipe'), memeNom('Équipe A', 'Équipe B')]).toEqual([true, false])
  })
  it("un appel n'a pas d'adresse, une fin avant le début n'a pas de durée", () => {
    const { adresse, duree } = decrireRendezVous({ genre: 'evenement', cle: 'e:x', heure: '10:00', agenda: null, evenement: evenement('x', { type: 'rdv_telephone', adresse: 'a', heureFin: '09:00' }) }, false)
    expect([adresse, duree]).toEqual(['', null])
  })
})
