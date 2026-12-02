// tests/lib/btp-calendrier-obra.test.ts — calendrier de travail d'une obra (lib/btp/calendrier-obra.ts), demandes de
// Frédéric du 29/11/2026 : « unicamente os dias úteis », samedis et dimanches au choix, « se o orçamento diz 7 dias tem
// que ser contado en dias úteis », et « quem vai estar na obra em que dias » dès la création. Données fictives.

import { describe, expect, it } from 'vitest'
import {
  avancementObra, avancementSelonStatut, basculerJourMembre, basculerJourObra, calendrierDeLaFiche, calendrierObra, obraEnRetard, finApresJoursOuvres, finApresNouveauDebut,
  finApresNouvelleSemaine, finSelonDelai, formeEnregistree, formeJoursTravailValide, jourDeLaSemaine, joursDuMembre,
  joursOuvresEntre, libelleJoursTravail, lireDelaiDevis, lireJoursTravail, semaineParDefaut, uniteJoursTravail,
} from '@/lib/btp/calendrier-obra'
import { equipeDuJour, estJourOuvre, figerJoursPasses } from '@/lib/btp/equipe-par-jour'
import { rentabiliteObra } from '@/lib/btp/rentabilite-obra'
import { FORMAT_UUID, verifierLigne } from '@/lib/btp/schema-tables-btp'

// Lundi 30/11/2026. Au Portugal, le mardi 1er et le mardi 8 décembre sont fériés ; en France, aucun avant Noël.
const LUN = '2026-11-30', MAR = '2026-12-01', MER = '2026-12-02', JEU = '2026-12-03', VEN = '2026-12-04'
const SAM = '2026-12-05', DIM = '2026-12-06'
const UUID_A = '11111111-1111-4111-8111-111111111111'
const UUID_B = '22222222-2222-4222-8222-222222222222'
const SAMEDI = { semaine: [1, 2, 3, 4, 5, 6] }

describe('lecture et forme enregistrée de jours_travail', () => {
  it('jour de la semaine ISO : lundi 1 … dimanche 7', () => {
    expect([LUN, MAR, VEN, SAM, DIM].map(jourDeLaSemaine)).toEqual([1, 2, 5, 6, 7])
  })

  it('lecture tolérante : colonne absente, texte, semaine vide ou hors 1-7 → du lundi au vendredi', () => {
    for (const valeur of [undefined, null, 'samedi', [], { semaine: [] }, { semaine: [0, 8, 'x'] }]) {
      expect(lireJoursTravail(valeur)).toEqual({ semaine: [1, 2, 3, 4, 5], sauf: {} })
    }
    expect(lireJoursTravail({ semaine: [6, 1, 1, 2], sauf: { 'M-A': [3, 1], x: 'non' } }))
      .toEqual({ semaine: [1, 2, 6], sauf: { 'm-a': [1, 3] } })
    // Une clé « __proto__ » (JSON reçu) ne change pas le prototype et n'est pas lue.
    const lue = lireJoursTravail(JSON.parse('{"sauf":{"__proto__":[1]}}'))
    expect(Object.keys(lue.sauf)).toEqual([])
    expect(Object.getPrototypeOf(lue.sauf)).toBe(Object.prototype)
  })

  it('forme enregistrée : seulement ce qui diffère du défaut, triée ; un employé qui vient tous les jours n’a pas d’entrée', () => {
    expect(formeEnregistree(undefined)).toEqual({})
    expect(formeEnregistree({ semaine: [5, 4, 3, 2, 1] })).toEqual({})
    expect(formeEnregistree({ semaine: [6, 1, 2, 3, 4, 5] })).toEqual({ semaine: [1, 2, 3, 4, 5, 6] })
    expect(formeEnregistree({ sauf: { b: [], a: [4, 2] } })).toEqual({ sauf: { a: [2, 4] } })
    // Les jours d'un employé sorti de l'équipe habituelle disparaissent.
    expect(formeEnregistree({ sauf: { a: [1], b: [2] } }, ['B'])).toEqual({ sauf: { b: [2] } })
    expect(semaineParDefaut({})).toBe(true)
    expect(semaineParDefaut(SAMEDI)).toBe(false)
  })

  it('forme exacte attendue par /api/btp : rien d’autre que semaine et sauf, jours 1-7, employés en uuid', () => {
    expect(formeJoursTravailValide({}, FORMAT_UUID)).toBe(true)
    expect(formeJoursTravailValide({ semaine: [1, 2, 3, 4, 5, 6], sauf: { [UUID_A]: [2, 4], [UUID_B]: [] } }, FORMAT_UUID)).toBe(true)
    for (const refusee of [
      null, [], 'x', { semaine: [] }, { semaine: [0] }, { semaine: [8] }, { semaine: [1, 1] }, { semaine: [1.5] },
      { autre: 1 }, { membres: { [UUID_A]: [1] } }, { sauf: [] }, { sauf: { 'pas-un-uuid': [1] } }, { sauf: { [UUID_A]: [9] } },
      JSON.parse('{"__proto__":{"semaine":[1]}}'), JSON.parse('{"sauf":{"__proto__":[1]}}'),
    ]) {
      expect(formeJoursTravailValide(refusee, FORMAT_UUID), JSON.stringify(refusee)).toBe(false)
    }
    expect(verifierLigne('chantiers_btp', { jours_travail: SAMEDI }, 'modification')).toBeNull()
    expect(verifierLigne('chantiers_btp', { jours_travail: { semaine: [] } }, 'modification')).toBe('valeur au mauvais format pour jours_travail')
    expect(verifierLigne('chantiers_btp', { jours_travail: null }, 'modification')).toBe('ces champs ne peuvent pas être vides (jours_travail)')
  })
})

describe('calendrier de l’obra', () => {
  it('du lundi au vendredi, sans les fériés du pays ; samedi et dimanche s’ils sont cochés', () => {
    const pt = calendrierObra('PT', {})
    expect([LUN, MAR, MER, SAM, DIM].map(j => pt(j))).toEqual([true, false, true, false, false])
    const fr = calendrierObra('FR', {})
    expect([LUN, MAR, SAM].map(j => fr(j))).toEqual([true, true, false])
    const ptSamedi = calendrierObra('PT', SAMEDI)
    expect([SAM, DIM, MAR].map(j => ptSamedi(j))).toEqual([true, false, false])
    expect(calendrierObra('FR', { semaine: [6, 7] })(DIM)).toBe(true)
    // Pays inconnu : fériés des deux pays exclus.
    expect(calendrierObra(null, {})(MAR)).toBe(false)
  })

  it('chacun ses jours : Paul ne vient que lundi, mercredi et vendredi ; l’équipe du jour en tient compte', () => {
    const ouvre = calendrierObra('FR', { sauf: { paul: [2, 4] } })
    expect(ouvre(MAR, 'paul')).toBe(false)
    expect(ouvre(MAR, 'jean')).toBe(true)
    expect(ouvre(MAR, 'PAUL')).toBe(false)
    expect(equipeDuJour(MAR, ['paul', 'jean'], {}, ouvre)).toEqual(['jean'])
    expect(equipeDuJour(MER, ['paul', 'jean'], {}, ouvre)).toEqual(['paul', 'jean'])
    // Un jour retouché garde exactement sa liste.
    expect(equipeDuJour(MAR, ['paul', 'jean'], { [MAR]: ['paul'] }, ouvre)).toEqual(['paul'])
    // Le calendrier par défaut, sans second argument, fait venir tout le monde.
    expect(equipeDuJour(MAR, ['paul', 'jean'], {}, estJourOuvre)).toEqual(['paul', 'jean'])
  })

  it('main-d’œuvre : Paul (100 €/j) lundi, mercredi, vendredi, Jean (150 €/j) toute la semaine', () => {
    const r = rentabiliteObra({
      valeurHT: 5000, dateDebut: LUN, dateFin: DIM, statut: 'En cours', membresIds: ['paul', 'jean'], equipeParJour: {},
      coutJourParMembre: new Map([['paul', 100], ['jean', 150]]), coutJourParDefaut: 200, nbEmployesSansEquipe: 1,
      materiauxHT: 0, aujourdhui: LUN, ouvre: calendrierObra('FR', { sauf: { paul: [2, 4] } }),
    })!
    expect(r.coutMOPrevu).toBe(150 * 5 + 100 * 3)
    expect(r.joursTravailles).toBe(5)
    expect(r.joursOuvresPrevus).toBe(5)
    // Coût d'une journée de l'équipe : en moyenne (250 lundi, mercredi, vendredi ; 150 mardi, jeudi), pas 250 chaque jour.
    expect(r.coutJourEquipe).toBe(210)
  })

  it('retard : un samedi chômé mais travaillé après la fin (retouché) est un jour de retard, il coûte', () => {
    const r = rentabiliteObra({
      valeurHT: 5000, dateDebut: LUN, dateFin: VEN, statut: 'En cours', membresIds: ['a'], equipeParJour: { [SAM]: ['a'] },
      coutJourParMembre: new Map([['a', 100]]), coutJourParDefaut: 200, nbEmployesSansEquipe: 1,
      materiauxHT: 0, aujourdhui: '2026-12-08', ouvre: calendrierObra('FR', {}),
    })!
    // Samedi (retouché), lundi et mardi : 3 jours de retard ; le dimanche, personne.
    expect(r.joursRetard).toBe(3)
    expect(r.coutRetard).toBe(300)
  })
})

describe('durée en jours de travail', () => {
  it('7 dias úteis à partir du lundi 30/11 : jeudi 10/12 au Portugal, mardi 8/12 en France, mercredi 9/12 avec les samedis', () => {
    expect(finApresJoursOuvres(LUN, 7, calendrierObra('PT', {}))).toBe('2026-12-10')
    expect(finApresJoursOuvres(LUN, 7, calendrierObra('FR', {}))).toBe('2026-12-08')
    expect(finApresJoursOuvres(LUN, 7, calendrierObra('PT', SAMEDI))).toBe('2026-12-09')
    expect(joursOuvresEntre(LUN, '2026-12-10', calendrierObra('PT', {}))).toBe(7)
  })

  it('un début chômé compte à partir du jour de travail suivant ; rien à calculer sans début ou sans durée', () => {
    expect(finApresJoursOuvres(SAM, 1, calendrierObra('FR', {}))).toBe('2026-12-07')
    expect(finApresJoursOuvres('', 7, estJourOuvre)).toBeNull()
    expect(finApresJoursOuvres(LUN, 0, estJourOuvre)).toBeNull()
    expect(finApresJoursOuvres(LUN, 3, () => false)).toBeNull()
    expect(joursOuvresEntre(VEN, LUN, estJourOuvre)).toBe(0)
  })

  it('obra de plus de trois ans : la durée se compte en entier et la fin se retrouve (pas de coupe à 1 100 jours)', () => {
    const n = joursOuvresEntre('2026-01-05', '2030-06-28', estJourOuvre)
    expect(n).toBeGreaterThan(1100)
    expect(finApresJoursOuvres('2026-01-05', n, estJourOuvre)).toBe('2030-06-28')
  })

  it('le début change : la fin garde la durée en jours de travail ; sans durée lisible, elle ne bouge pas', () => {
    const pt = calendrierObra('PT', {})
    // 7 jours de travail du 30/11 au 10/12 ; partir du 1er (férié) les fait finir le vendredi 11.
    expect(finApresNouveauDebut(LUN, MAR, '2026-12-10', pt)).toBe('2026-12-11')
    expect(finApresNouveauDebut('', MAR, '2026-12-10', pt)).toBe('2026-12-10')
    expect(finApresNouveauDebut(LUN, '', '2026-12-10', pt)).toBe('2026-12-10')
    expect(finApresNouveauDebut(LUN, MAR, '', pt)).toBe('')
  })

  it('cocher le samedi garde le nombre de jours de travail : la fin avance ; une obra commencée ne recompte que la suite', () => {
    const avant = calendrierObra('PT', {}), apres = calendrierObra('PT', SAMEDI)
    // Fiche neuve : les 7 jours se recomptent depuis le début, samedi 5 compris.
    expect(finApresNouvelleSemaine(LUN, '2026-12-10', avant, apres)).toBe('2026-12-09')
    // Obra commencée, aujourd'hui lundi 7 : le samedi 5, passé, n'a pas été travaillé ; il reste 7, 9 et 10.
    expect(finApresNouvelleSemaine(LUN, '2026-12-10', avant, apres, '2026-12-07')).toBe('2026-12-10')
    // Décocher le samedi repousse la fin.
    expect(finApresNouvelleSemaine(LUN, '2026-12-09', apres, avant)).toBe('2026-12-10')
    // Obra finie : rien ne bouge.
    expect(finApresNouvelleSemaine(LUN, '2026-12-10', avant, apres, '2026-12-20')).toBe('2026-12-10')
  })

  it('avancement en jours de travail : 2 jours faits sur 5 le mercredi ; 0 avant le début, 100 après la fin', () => {
    const fr = calendrierObra('FR', {})
    expect(avancementObra(LUN, VEN, MER, fr)).toBe(40)
    expect(avancementObra(LUN, VEN, LUN, fr)).toBe(0)
    expect(avancementObra(LUN, VEN, '2026-11-20', fr)).toBe(0)
    expect(avancementObra(LUN, VEN, SAM, fr)).toBe(100)
    // Le samedi passé ne compte pas : lundi 7, 5 jours faits sur 6 (du 30/11 au 07/12).
    expect(avancementObra(LUN, '2026-12-07', '2026-12-07', fr)).toBe(83)
    expect(avancementObra('', VEN, MER, fr)).toBe(0)
  })
})

// « Sois cohérent » (30/11/2026) : Obras, Gantt, accueil et Rentabilidade lisent le même calendrier et la même règle.
describe('règles communes aux écrans', () => {
  it('calendrier d’une fiche : code postal (écran ou base), sinon pays par défaut ; semaine lue sous les deux noms', () => {
    // Le 1er décembre est férié au Portugal, pas en France.
    expect(calendrierDeLaFiche({ codePostal: '4050-262' }, 'FR')(MAR)).toBe(false)
    expect(calendrierDeLaFiche({ code_postal: '13008' }, 'PT')(MAR)).toBe(true)
    expect(calendrierDeLaFiche({}, 'PT')(MAR)).toBe(false)
    expect(calendrierDeLaFiche({}, 'FR')(MAR)).toBe(true)
    expect(calendrierDeLaFiche({ joursTravail: SAMEDI }, 'FR')(SAM)).toBe(true)
    expect(calendrierDeLaFiche({ jours_travail: SAMEDI }, 'FR')(SAM)).toBe(true)
  })

  it('en retard : un jour de travail perdu après la fin ; ni le dernier jour, ni le week-end chômé, ni un férié', () => {
    const fr = calendrierObra('FR', {})
    expect(obraEnRetard(VEN, VEN, fr)).toBe(false)
    expect(obraEnRetard(VEN, SAM, fr)).toBe(false)
    expect(obraEnRetard(VEN, DIM, fr)).toBe(false)
    expect(obraEnRetard(VEN, '2026-12-07', fr)).toBe(true)
    expect(obraEnRetard(VEN, SAM, calendrierObra('FR', SAMEDI))).toBe(true)
    // Fin le lundi 30/11 au Portugal : le mardi 1er (férié) n'est pas du retard, le mercredi 2 si.
    expect(obraEnRetard(LUN, MAR, calendrierObra('PT', {}))).toBe(false)
    expect(obraEnRetard(LUN, MER, calendrierObra('PT', {}))).toBe(true)
    for (const fin of ['', null, undefined, '04/12/2026']) expect(obraEnRetard(fin, '2026-12-07', fr)).toBe(false)
  })

  it('avancement selon le statut : terminée 100, en attente ou annulée 0, sinon les jours de travail écoulés', () => {
    const fr = calendrierObra('FR', {})
    expect(avancementSelonStatut('Terminé', LUN, VEN, MER, fr)).toBe(100)
    expect(avancementSelonStatut('En attente', LUN, VEN, MER, fr)).toBe(0)
    expect(avancementSelonStatut('Annulé', LUN, VEN, MER, fr)).toBe(0)
    expect(avancementSelonStatut('En cours', LUN, VEN, MER, fr)).toBe(40)
  })
})

describe('délai d’exécution du devis', () => {
  it('lecture : texte ou nombre ; sans unité connue, des jours ouvrés ; rien sans délai', () => {
    expect(lireDelaiDevis('7', null)).toEqual({ nombre: 7, unite: 'ouvres' })
    expect(lireDelaiDevis(7, 'ouvres')).toEqual({ nombre: 7, unite: 'ouvres' })
    expect(lireDelaiDevis('7', 'inconnue')).toEqual({ nombre: 7, unite: 'ouvres' })
    expect(lireDelaiDevis('10', 'calendaires')).toEqual({ nombre: 10, unite: 'calendaires' })
    expect(lireDelaiDevis('5000', 'semaines')).toEqual({ nombre: 1000, unite: 'semaines' })
    for (const vide of [null, undefined, '', '0', 0, -3, 'sept']) expect(lireDelaiDevis(vide, 'ouvres')).toBeNull()
  })

  it('fin : jours ouvrés au calendrier de l’obra ; jours calendaires, semaines et mois tels que promis au client', () => {
    const pt = calendrierObra('PT', {})
    expect(finSelonDelai(LUN, { nombre: 7, unite: 'ouvres' }, pt)).toBe('2026-12-10')
    expect(finSelonDelai(LUN, { nombre: 7, unite: 'calendaires' }, pt)).toBe(DIM)
    expect(finSelonDelai(LUN, { nombre: 2, unite: 'semaines' }, pt)).toBe('2026-12-13')
    expect(finSelonDelai(MAR, { nombre: 1, unite: 'mois' }, pt)).toBe('2026-12-31')
    // Commencé un jour qui n'existe pas dans le dernier mois : fin le dernier jour de ce mois.
    expect(finSelonDelai('2027-01-31', { nombre: 1, unite: 'mois' }, pt)).toBe('2027-02-28')
    expect(finSelonDelai('2026-03-31', { nombre: 1, unite: 'mois' }, pt)).toBe('2026-04-30')
    expect(finSelonDelai('2026-03-30', { nombre: 1, unite: 'mois' }, pt)).toBe('2026-04-29')
    expect(finSelonDelai('2026-11-15', { nombre: 3, unite: 'mois' }, pt)).toBe('2027-02-14')
    expect(finSelonDelai('', { nombre: 7, unite: 'ouvres' }, pt)).toBeNull()
  })
})

describe('saisie dans la fiche', () => {
  it('cocher et décocher un jour de l’obra ; le dernier jour coché reste', () => {
    expect(basculerJourObra({}, 6)).toEqual(SAMEDI)
    expect(basculerJourObra(SAMEDI, 6)).toEqual({})
    expect(basculerJourObra({}, 3)).toEqual({ semaine: [1, 2, 4, 5] })
    expect(basculerJourObra({ semaine: [2] }, 2)).toEqual({ semaine: [2] })
  })

  it('jours d’un employé : tous ceux de l’obra par défaut ; décocher le mardi, puis le recocher, ramène le défaut', () => {
    expect(joursDuMembre({}, 'paul')).toEqual([1, 2, 3, 4, 5])
    const sansMardi = basculerJourMembre({}, 'Paul', 2)
    expect(sansMardi).toEqual({ sauf: { paul: [2] } })
    expect(joursDuMembre(sansMardi, 'paul')).toEqual([1, 3, 4, 5])
    expect(basculerJourMembre(sansMardi, 'paul', 2)).toEqual({})
    // Un samedi coché pour l'obra lui est proposé : il vient, sauf s'il le décoche.
    expect(joursDuMembre(SAMEDI, 'paul')).toEqual([1, 2, 3, 4, 5, 6])
    expect(joursDuMembre(basculerJourMembre(SAMEDI, 'paul', 6), 'paul')).toEqual([1, 2, 3, 4, 5])
  })

  it('samedi de l’obra décoché puis recoché : celui qui avait dit non au samedi ne revient pas le samedi', () => {
    const xSansSamedi = basculerJourMembre(SAMEDI, 'x', 6)
    const sansSamediObra = basculerJourObra(xSansSamedi, 6)
    expect(sansSamediObra).toEqual({ sauf: { x: [6] } })
    expect(joursDuMembre(basculerJourObra(sansSamediObra, 6), 'x')).toEqual([1, 2, 3, 4, 5])
    expect(joursDuMembre(basculerJourObra(sansSamediObra, 6), 'y')).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('la semaine change sur une obra commencée : le samedi passé reste chômé (figé), le reste suit', () => {
    const figee = figerJoursPasses({
      debut: LUN, aujourdhui: '2026-12-07', ancienneEquipe: ['a', 'b'], nouvelleEquipe: ['a', 'b'], equipeParJour: {},
      ancienOuvre: calendrierObra('FR', {}), ouvre: calendrierObra('FR', SAMEDI),
    })
    expect(figee).toEqual({ [SAM]: [] })
    // Les jours d'un employé changent : ses jours passés gardent qui était là.
    const jean = figerJoursPasses({
      debut: LUN, aujourdhui: JEU, ancienneEquipe: ['a', 'b'], nouvelleEquipe: ['a', 'b'], equipeParJour: {},
      ancienOuvre: calendrierObra('FR', {}), ouvre: calendrierObra('FR', { sauf: { b: [2, 4] } }),
    })
    expect(jean).toEqual({ [MAR]: ['a', 'b'] })
  })

  it('textes : « dias úteis » du lundi au vendredi, « dias de trabalho » sinon ; singulier pour 1', () => {
    expect(libelleJoursTravail(7, true, true)).toBe('7 dias úteis')
    expect(libelleJoursTravail(1, true, true)).toBe('1 dia útil')
    expect(libelleJoursTravail(7, false, true)).toBe('7 dias de trabalho')
    expect(libelleJoursTravail(7, true, false)).toBe('7 jours ouvrés')
    expect(libelleJoursTravail(1, true, false)).toBe('1 jour ouvré')
    expect(libelleJoursTravail(0, false, false)).toBe('0 jour de travail')
    expect(uniteJoursTravail(true, true)).toBe('dias úteis')
    expect(uniteJoursTravail(false, false)).toBe('jours de travail')
  })
})
