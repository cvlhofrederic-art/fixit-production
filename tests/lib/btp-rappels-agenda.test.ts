/**
 * Rappels de l'agenda BTP (29/11/2026) : ce qui sonne et quand, et l'accord des notifications du téléphone avec la
 * liste voulue (programmer, annuler, ne pas redemander l'autorisation). Fuseau Europe/Paris. Données fictives.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  annulerRappelsTelephone,
  generationRappels,
  ecrireAgendasMasques,
  lireAgendasMasques,
  marquerMontre,
  rappelsAVenir,
  rappelsDuJour,
  rappelsEchus,
  synchroniserRappelsTelephone,
  type OutilsRappel,
  type SourcesRappels,
} from '@/lib/btp/rappels-agenda'
import type { EvenementEcran, JalonChantier } from '@/lib/btp/agenda-regles'

// Fuseau posé dès le chargement : les dates de référence ci-dessous sont construites à ce moment-là.
const TZ_INITIAL = process.env.TZ
process.env.TZ = 'Europe/Paris'
afterAll(() => { process.env.TZ = TZ_INITIAL })
beforeEach(() => { localStorage.clear() })

const evt = (champs: Partial<EvenementEcran>): EvenementEcran => ({
  id: 'e', agendaId: 'a1', type: 'rdv_physique', titre: 'Visite', date: '2026-12-16', journeeEntiere: false,
  heureDebut: '09:00', heureFin: null, interlocuteur: null, telephone: null, adresse: null, chantierId: null,
  notes: null, rappelMinutes: 60, statut: 'prevu', ...champs,
})
const jalon = (champs: Partial<JalonChantier>): JalonChantier => ({
  chantierId: 'c1', titre: 'Moradia', client: 'Client Exemple', adresse: null, dateDebut: '2026-12-01', dateFin: '2026-12-20', statut: 'En cours', ...champs,
})
const sources = (champs: Partial<SourcesRappels> = {}): SourcesRappels => ({
  agendas: [{ id: 'a1', nom: 'Agenda du gérant', couleur: '#2563EB', membreId: null, position: 0 }, { id: 'a2', nom: 'Commercial', couleur: '#16A34A', membreId: null, position: 1 }],
  evenements: [], chantiers: [], agendasMasques: new Set(), ...champs,
})
// Mardi 15/12/2026, 7 h à Paris.
const MAINTENANT = new Date(2026, 11, 15, 7, 0, 0)

describe('ce qui sonne', () => {
  it('rappelle un appel 10 min avant, avec le numéro, et une visite 1 h avant, avec l’adresse', () => {
    const r = rappelsAVenir(sources({ evenements: [
      evt({ id: 'tel', type: 'rdv_telephone', titre: 'Devis', heureDebut: '14:00', rappelMinutes: 10, telephone: '0600000000', interlocuteur: 'M. Exemple' }),
      evt({ id: 'visite', heureDebut: '09:00', rappelMinutes: 60, adresse: '2 rue Exemple' }),
    ] }), MAINTENANT, false)
    expect(r.map(x => [x.a.getDate(), x.a.getHours(), x.a.getMinutes(), x.titre])).toEqual([
      [16, 8, 0, '📍 Rendez-vous sur place dans 1 h'],
      [16, 13, 50, '📞 Rendez-vous téléphonique dans 10 min'],
    ])
    expect(r[1].corps).toBe('14:00 · Devis · avec M. Exemple · appeler le 0600000000 · Agenda du gérant')
    expect(r[0].corps).toContain('2 rue Exemple')
  })

  it('ne sonne ni pour un agenda masqué, ni pour un événement annulé, fait, sans rappel ou dont l’heure est passée', () => {
    const r = rappelsAVenir(sources({
      agendasMasques: new Set(['a2']),
      evenements: [
        evt({ id: 'masque', agendaId: 'a2' }),
        evt({ id: 'annule', statut: 'annule' }),
        evt({ id: 'fait', statut: 'fait' }),
        evt({ id: 'sans', rappelMinutes: null }),
        evt({ id: 'passe', date: '2026-12-15', heureDebut: '07:30', rappelMinutes: 60 }),
        evt({ id: 'agenda-retire', agendaId: 'inconnu' }),
      ],
    }), MAINTENANT, false)
    expect(r).toEqual([])
  })

  it('rappelle la fin d’un chantier en cours 7 jours avant et la veille, à 8 h ; rien pour un chantier terminé', () => {
    const r = rappelsAVenir(sources({ chantiers: [jalon({ dateFin: '2026-12-22' }), jalon({ chantierId: 'fini', dateFin: '2026-12-22', statut: 'Terminé' })] }), new Date(2026, 11, 15, 9, 0), true)
    expect(r.map(x => [x.cle, x.a.getDate(), x.a.getHours(), x.titre])).toEqual([
      [expect.stringMatching(/^fin-chantier:c1:2026-12-22:1:[0-9a-z]+$/), 21, 8, '🏁 Fim da obra amanhã'],
    ])
    // À 6 h le 15/12, le rappel J-7 (15/12 à 8 h) est encore à venir.
    const tot = rappelsAVenir(sources({ chantiers: [jalon({ dateFin: '2026-12-22' })] }), new Date(2026, 11, 15, 6, 0), false)
    expect(tot.map(x => x.cle.split(':').slice(0, 4).join(':'))).toEqual(['fin-chantier:c1:2026-12-22:7', 'fin-chantier:c1:2026-12-22:1'])
  })

  it('rappels du jour (Tableau de bord final) : tous ceux d’aujourd’hui, même déjà sonnés, dans l’ordre des heures', () => {
    const r = rappelsDuJour(sources({
      agendasMasques: new Set(['a2']),
      evenements: [
        evt({ id: 'veille', heureDebut: '10:00', rappelMinutes: 1440 }), // mercredi 10 h, rappelé aujourd'hui à 10 h
        evt({ id: 'tot', date: '2026-12-15', heureDebut: '06:30', rappelMinutes: 30 }),
        evt({ id: 'demain', heureDebut: '11:00', rappelMinutes: 60 }),
        evt({ id: 'masque', agendaId: 'a2', date: '2026-12-15' }),
      ],
      chantiers: [
        jalon({ dateFin: '2026-12-16' }), jalon({ chantierId: 'c2', dateFin: '2026-12-22', statut: 'En attente' }),
        jalon({ chantierId: 'c3', dateFin: '2026-12-16', statut: 'Terminé' }), jalon({ chantierId: 'c4', dateFin: null }),
        jalon({ chantierId: 'c5', dateFin: '2026-12-20' }),
      ],
    }), MAINTENANT)
    expect(r.map(x => [x.a.getHours(), x.genre === 'evenement' ? x.evenement.id : `${x.chantier.chantierId} J-${x.jours}`])).toEqual([
      [6, 'tot'], [8, 'c1 J-1'], [8, 'c2 J-7'], [10, 'veille'],
    ])
  })

  it('montre dans le navigateur un rappel échu depuis moins de 15 min, une seule fois', () => {
    const [r] = rappelsAVenir(sources({ evenements: [evt({ heureDebut: '09:00', date: '2026-12-15', rappelMinutes: 60 })] }), MAINTENANT, false)
    expect(rappelsEchus([r], new Date(2026, 11, 15, 8, 5))).toEqual([r])
    expect(rappelsEchus([r], new Date(2026, 11, 15, 8, 20))).toEqual([])
    expect(marquerMontre(r.cle, new Date(2026, 11, 15, 8, 5))).toBe(true)
    expect(marquerMontre(r.cle, new Date(2026, 11, 15, 8, 6))).toBe(false)
  })

  it('navigateur ouvert 2 min après l’heure d’un rappel : encore montré (borne basse « depuis »)', () => {
    const evenements = [evt({ date: '2026-12-15', heureDebut: '09:00', rappelMinutes: 60 })]
    const a852 = new Date(2026, 11, 15, 8, 2)
    expect(rappelsAVenir(sources({ evenements }), a852, false)).toEqual([])
    const liste = rappelsAVenir(sources({ evenements }), a852, false, new Date(a852.getTime() - 15 * 60_000))
    expect(rappelsEchus(liste, a852)).toHaveLength(1)
  })

  it('retient sur l’appareil les agendas masqués de la société', () => {
    ecrireAgendasMasques('fiche-1', new Set(['a2', '__chantiers']))
    expect([...lireAgendasMasques('fiche-1')]).toEqual(['a2', '__chantiers'])
    expect(lireAgendasMasques('autre-fiche').size).toBe(0)
  })
})

describe('notifications du téléphone', () => {
  const outils = () => ({
    programmer: vi.fn<OutilsRappel['programmer']>(async () => true),
    annuler: vi.fn<OutilsRappel['annuler']>(async () => true),
    autorisation: vi.fn<OutilsRappel['autorisation']>(async () => true),
  })

  it('programme les nouveaux rappels, n’y revient pas, et annule ceux qui ne sont plus voulus (rendez-vous déplacé)', async () => {
    const o = outils()
    const avant = rappelsAVenir(sources({ evenements: [evt({ id: 'x', heureDebut: '09:00' })] }), MAINTENANT, false)
    expect(await synchroniserRappelsTelephone(avant, o)).toEqual({ programmes: 1, annules: 0, inchanges: 0 })
    expect(o.programmer).toHaveBeenCalledWith(expect.objectContaining({ cle: avant[0].cle, a: avant[0].a }))
    expect(await synchroniserRappelsTelephone(avant, o)).toEqual({ programmes: 0, annules: 0, inchanges: 1 })
    expect(o.autorisation).toHaveBeenCalledTimes(1)

    const apres = rappelsAVenir(sources({ evenements: [evt({ id: 'x', heureDebut: '10:00' })] }), MAINTENANT, false)
    expect(await synchroniserRappelsTelephone(apres, o)).toEqual({ programmes: 1, annules: 1, inchanges: 0 })
    expect(o.annuler).toHaveBeenCalledWith(avant[0].cle)
  })

  it('garde la trace d’une annulation en échec pour la refaire, et ne programme rien sans autorisation', async () => {
    const o = outils()
    const liste = rappelsAVenir(sources({ evenements: [evt({ id: 'x' })] }), MAINTENANT, false)
    await synchroniserRappelsTelephone(liste, o)
    o.annuler.mockResolvedValueOnce(false)
    expect((await synchroniserRappelsTelephone([], o)).annules).toBe(0)
    expect((await synchroniserRappelsTelephone([], o)).annules).toBe(1)

    const refus = outils()
    refus.autorisation.mockResolvedValue(false)
    expect((await synchroniserRappelsTelephone(liste, refus)).programmes).toBe(0)
    expect(refus.programmer).not.toHaveBeenCalled()
  })

  it('annule tout à la déconnexion', async () => {
    const o = outils()
    await synchroniserRappelsTelephone(rappelsAVenir(sources({ evenements: [evt({ id: 'x' }), evt({ id: 'y', heureDebut: '11:00' })] }), MAINTENANT, false), o)
    await annulerRappelsTelephone(o.annuler)
    expect(o.annuler).toHaveBeenCalledTimes(2)
    expect((await synchroniserRappelsTelephone([], o)).annules).toBe(0)
  })

  it('un rendez-vous modifié sans changer d’heure (sur place → téléphonique) remplace la notification', async () => {
    const o = outils()
    const avant = rappelsAVenir(sources({ evenements: [evt({ id: 'x', adresse: '1 rue A' })] }), MAINTENANT, false)
    await synchroniserRappelsTelephone(avant, o)
    const apres = rappelsAVenir(sources({ evenements: [evt({ id: 'x', type: 'rdv_telephone', telephone: '0611111111' })] }), MAINTENANT, false)
    expect(apres[0].a.getTime()).toBe(avant[0].a.getTime())
    expect(await synchroniserRappelsTelephone(apres, o)).toEqual({ programmes: 1, annules: 1, inchanges: 0 })
    expect(o.programmer).toHaveBeenLastCalledWith(expect.objectContaining({ corps: expect.stringContaining('appeler le 0611111111') }))
  })

  it('une déconnexion pendant un passage : rien n’est programmé après l’annulation', async () => {
    const o = outils()
    const generation = generationRappels()
    await annulerRappelsTelephone(o.annuler)
    const liste = rappelsAVenir(sources({ evenements: [evt({ id: 'x' })] }), MAINTENANT, false)
    expect(await synchroniserRappelsTelephone(liste, o, generation)).toEqual({ programmes: 0, annules: 0, inchanges: 0 })
    expect(o.programmer).not.toHaveBeenCalled()
  })
})
