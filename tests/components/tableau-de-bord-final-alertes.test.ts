// Carte « Alertes chantier » du Tableau de bord final (23/12/2026) : textes des deux langues, ordre, et place laissée à
// chaque sorte d'alerte. Données fictives.
import { describe, expect, it } from 'vitest'
import { alertesDuTableauDeBord, clientOuPrestation, type EntreeAlertes } from '@/components/dashboard/final/tableau-de-bord/alertes'
import type { AlertesPainel } from '@/hooks/dashboard/usePainelBtp'
import { demandesSansDevis } from '@/lib/btp/accueil'
import type { EvenementEcran, JalonChantier } from '@/lib/btp/agenda-regles'
import type { ContexteSeguros, SeguroEcran } from '@/lib/btp/seguros-regles'
import type { Booking } from '@/lib/types'

const AUJOURDHUI = new Date(2026, 11, 23) // mercredi
const RIEN: AlertesPainel = {
  messages: null, enRetard: [], terminesSansFacture: [], devisBrouillon: [], demandesSansDevis: [], conformite: [],
}
const entree = (champs: Partial<EntreeAlertes> = {}): EntreeAlertes => ({
  aujourdhui: AUJOURDHUI, pays: 'PT', messages: { nombre: 0, de: [] }, rappels: [], numeros: new Map(), releve: RIEN, seguros: null, ouvre: () => true, ...champs,
})
const releve = (champs: Partial<AlertesPainel>) => entree({ releve: { ...RIEN, ...champs } })
const evenement = (champs: Partial<EvenementEcran>): EvenementEcran => ({
  id: 'e', agendaId: 'a', type: 'rdv_physique', titre: 'Visite technique', date: '2026-12-23', journeeEntiere: false, heureDebut: '16:00',
  heureFin: null, interlocuteur: null, telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: 60, statut: 'prevu', ...champs,
})
const seguro = (champs: Partial<SeguroEcran>): SeguroEcran => ({
  id: 's', categorie: 'societe', viaturaId: null, objet: null, typeAssurance: 'decennale', assureur: 'Seguradora Exemplo', numeroPolice: null,
  dateDebut: null, echeance: '2026-12-01', prime: null, periodicite: 'annuelle', intermediaire: null, notes: null, renouveleLe: null, ...champs,
})
const seguros = (...liste: SeguroEcran[]): ContexteSeguros => ({ disponible: true, gestion: true, aujourdhui: '2026-12-23', viaturas: [], seguros: liste })
const textes = (e: EntreeAlertes, isPt: boolean) => alertesDuTableauDeBord(e, isPt).map(({ titre, detail }) => `${titre} | ${detail}`)

describe('alertesDuTableauDeBord — textes', () => {
  it('messages non lus : le nombre, puis qui a écrit', () => {
    expect(textes(entree({ messages: { nombre: 7, de: ['Ana Dias', 'Bruno Reis'] } }), true)).toEqual(['7 mensagens não lidas | Ana Dias · Bruno Reis'])
    expect(textes(entree({ messages: { nombre: 1, de: ['Ana Dias'] } }), false)).toEqual(['1 message non lu | Ana Dias'])
  })

  it('chantier en retard : jours de travail perdus, au singulier et au pluriel', () => {
    const enRetard = [{ id: 'c1', titre: 'Moradia', dateFin: '2026-12-22' }, { id: 'c2', titre: 'Cobertura', dateFin: '2026-12-18' }]
    expect(textes(releve({ enRetard }), true)).toEqual([
      'Moradia | Atrasada 1 dia útil: validar como «Terminado» ou prolongar',
      'Cobertura | Atrasada 3 dias úteis: validar como «Terminado» ou prolongar',
    ])
    expect(textes(releve({ enRetard }), false)[1]).toBe('Cobertura | En retard de 3 jours ouvrés\u00a0: à valider comme « Terminé » ou à prolonger')
  })

  it('facture à envoyer, devis en brouillon et devis à faire', () => {
    const e = releve({
      terminesSansFacture: [{ id: 'c1', titre: 'Terraço' }],
      devisBrouillon: [{ id: 'd1', docTitle: 'Cozinha', clientName: 'Ana Dias', clientCity: 'Maia' }, { id: 'd2', client: 'Bruno Reis' }] as AlertesPainel['devisBrouillon'],
      demandesSansDevis: [{ id: 'b1', artisan_id: 'a', status: 'pending', booking_date: '2026-12-24', services: { name: 'Pintura' }, notes: 'Client: Carla Lima | Tél: 0' } as Booking],
    })
    expect(textes(e, true)).toEqual([
      'Terraço | obra terminada, fatura não enviada',
      'Orçamento em rascunho, por enviar: Cozinha | Ana Dias · Maia',
      'Orçamento em rascunho, por enviar: sem título | Bruno Reis',
      'Orçamento a fazer | Pintura · Carla Lima · Qui 24/12',
    ])
    expect(textes(e, false).slice(1)).toEqual([
      'Devis en brouillon, à envoyer\u00a0: Cozinha | Ana Dias · Maia',
      'Devis en brouillon, à envoyer\u00a0: sans titre | Bruno Reis',
      'Devis à faire | Pintura · Carla Lima · Jeu 24/12',
    ])
  })

  it('demande d’un client : son nom entier ; sans nom, la prestation n’est pas écrite deux fois', () => {
    const demande = (plus: Partial<Booking>) =>
      releve({ demandesSansDevis: [{ id: 'b1', artisan_id: 'a', status: 'pending', services: { name: 'Pintura' }, ...plus } as Booking] })
    expect(textes(demande({ notes: 'Client: Sr. Exemplo | Tel: 0' }), true)).toEqual(['Orçamento a fazer | Pintura · Sr. Exemplo'])
    for (const notes of [undefined, 'Client: N/C | Tel: 0']) expect(textes(demande({ notes }), true)).toEqual(['Orçamento a fazer | Pintura'])
  })

  it('demande sans aucun nom : elle attend quand même son devis, reconnue à sa prestation', () => {
    const demande = { id: 'b1', artisan_id: 'a', status: 'pending', services: { name: 'Pintura' } } as Booking
    expect(demandesSansDevis([demande], [], clientOuPrestation)).toEqual([demande])
  })

  it('conformité : expiré, dernier jour et bientôt', () => {
    const e = releve({ conformite: [
      { cle: 'rc_pro', echeance: '2026-12-11', jours: -12, expire: true },
      { cle: 'kbis', echeance: '2026-12-23', jours: 0, expire: true },
      { cle: 'document_inconnu', echeance: '2026-12-24', jours: 1, expire: false },
    ] })
    expect(textes({ ...e, pays: 'FR' }, false)).toEqual([
      'RC Professionnelle | Expiré le 11/12/2026', "Extrait Kbis / RNE | Expire aujourd'hui", 'document inconnu | Expire le 24/12/2026, dans 1 jour',
    ])
    expect(textes(e, true).map(t => t.split(' | ')[1])).toEqual(['Expirou a 11/12/2026', 'Expira hoje', 'Expira a 24/12/2026, dentro de 1 dia'])
    expect(alertesDuTableauDeBord(e, true).map(a => a.couleur)).toEqual(['red', 'orange', 'orange'])
  })

  it('conformité : le papier du pays de la société, nommé dans la langue de l’écran', () => {
    const noms = (cle: string, pays: 'PT' | 'FR') => [true, false].map(isPt =>
      alertesDuTableauDeBord({ ...releve({ conformite: [{ cle, echeance: '2027-01-10', jours: 18, expire: false }] }), pays }, isPt)[0].titre)
    // Même identifiant dans les deux pays, deux papiers différents.
    expect(noms('urssaf', 'PT')).toEqual(['Declaração de situação contributiva (Segurança Social)', 'Attestation de régularité Sécurité sociale'])
    expect(noms('urssaf', 'FR')).toEqual(['Attestation de vigilance URSSAF', 'Attestation de vigilance URSSAF'])
    // Un papier que ce pays ne connaît pas garde le nom que lui donne l'autre.
    expect(noms('plano_seguranca_saude', 'FR')).toEqual(['Plano de segurança e saúde (PSS)', 'Plan de sécurité et de santé (PSS)'])
    expect(noms('decennale', 'PT')).toEqual(['Assurance Décennale', 'Assurance Décennale'])
  })

  it('assurances : échue en rouge, à renouveler en orange, à jour absente', () => {
    const e = entree({ seguros: seguros(seguro({ id: 's2', echeance: '2027-01-06', typeAssurance: 'flotte' }), seguro({}), seguro({ id: 's3', echeance: '2027-06-01' })) })
    expect(alertesDuTableauDeBord(e, true).map(a => [a.couleur, a.vers, a.titre, a.detail])).toEqual([
      ['red', 'seguros', 'Seguro decenal', 'Seguro vencido a 01/12/2026 · Seguradora Exemplo'],
      ['orange', 'seguros', 'Seguro de frota', 'Seguro a renovar até 06/01/2027, dentro de 14 dias · Seguradora Exemplo'],
    ])
    expect(textes(e, false)).toEqual([
      'Garantie décennale | Assurance échue le 01/12/2026 · Seguradora Exemplo',
      'Flotte automobile | Assurance à renouveler avant le 06/01/2027, dans 14 jours · Seguradora Exemplo',
    ])
  })

  it('plusieurs assurances : une ligne par état, leur nombre, puis la première échéance', () => {
    const e = entree({ seguros: seguros(
      seguro({ id: 's2', echeance: '2026-12-10', typeAssurance: 'flotte' }), seguro({}),
      seguro({ id: 's3', echeance: '2027-01-06', typeAssurance: 'flotte' }), seguro({ id: 's4', echeance: '2026-12-23' }), seguro({ id: 's5', echeance: '2027-01-02' }),
    ) })
    expect(textes(e, true)).toEqual([
      '2 seguros vencidos | entre eles Seguro decenal, vencido a 01/12/2026', '3 seguros a renovar | o próximo: Seguro decenal, até 23/12/2026',
    ])
    expect(textes(e, false)).toEqual([
      '2 assurances échues | dont Garantie décennale, échue le 01/12/2026', '3 assurances à renouveler | la prochaine\u00a0: Garantie décennale, avant le 23/12/2026',
    ])
    const plusTard = entree({ seguros: seguros(seguro({ id: 's3', echeance: '2027-01-06' }), seguro({ id: 's5', echeance: '2027-01-02' })) })
    expect(textes(plusTard, true)).toEqual(['2 seguros a renovar | o próximo: Seguro decenal, até 02/01/2027, dentro de 10 dias'])
  })

  it('rappels du jour : rendez-vous sur place, appel, réunion, fin de chantier', () => {
    const a = new Date(2026, 11, 23, 15, 0)
    const chantier: JalonChantier = { chantierId: 'c7', titre: 'Fachada', client: 'Ana Dias', adresse: null, dateDebut: null, dateFin: '2026-12-24', statut: 'En cours' }
    const e = entree({
      numeros: new Map([['c7', 'CH-007']]),
      rappels: [
        { a, genre: 'evenement', evenement: evenement({ adresse: 'Rua Exemplo 2', interlocuteur: 'Ana Dias' }) },
        { a: new Date(2026, 11, 23, 8), genre: 'fin-chantier', chantier, jours: 1 },
      ],
    })
    expect(textes(e, true)).toEqual([
      'Lembrete 15:00 · 16:00 · reunião presencial, Rua Exemplo 2 · com Ana Dias | Visite technique · aviso 1 h antes',
      'Lembrete 08:00 · Fim da obra amanhã: CH-007 · Ana Dias | Fachada · termina a 24/12/2026',
    ])
    expect(textes(e, false)).toEqual([
      'Rappel 15:00 · 16:00 · réunion sur place, Rua Exemplo 2 · avec Ana Dias | Visite technique · alerte 1 h avant',
      'Rappel 08:00 · Fin du chantier demain\u00a0: CH-007 · Ana Dias | Fachada · se termine le 24/12/2026',
    ])
    const autres = entree({ rappels: [
      { a, genre: 'evenement', evenement: evenement({ id: 'tel', type: 'rdv_telephone', telephone: '900 000 000', rappelMinutes: 1440 }) },
      { a, genre: 'evenement', evenement: evenement({ id: 'jour', type: 'reunion', journeeEntiere: true }) },
    ] })
    expect(textes(autres, false)).toEqual([
      'Rappel 15:00 · 16:00 · appel téléphonique à contact à indiquer (900 000 000) | Visite technique · alerte la veille',
      'Rappel 15:00 · réunion avec participants à indiquer | Visite technique · alerte 1 h avant',
    ])
    // « Autre » n'a que son titre : il n'est pas répété en dessous.
    const autre = entree({ rappels: [{ a, genre: 'evenement', evenement: evenement({ type: 'autre' }) }] })
    expect([textes(autre, true), textes(autre, false)]).toEqual([
      ['Lembrete 15:00 · 16:00 · Visite technique | aviso 1 h antes'], ['Rappel 15:00 · 16:00 · Visite technique | alerte 1 h avant'],
    ])
    const dansSept = entree({ rappels: [{ a, genre: 'fin-chantier', chantier: { ...chantier, client: null, dateFin: '2026-12-30' }, jours: 7 }] })
    expect(textes(dansSept, false)).toEqual(['Rappel 15:00 · Fin du chantier dans 7 jours\u00a0: Fachada | se termine le 30/12/2026'])
  })
})

describe('alertesDuTableauDeBord — ordre et nombre', () => {
  it('messages, assurance, rouge, puis orange, puis le reste', () => {
    const e = entree({
      messages: { nombre: 2, de: ['Ana Dias'] },
      rappels: [{ a: new Date(2026, 11, 23, 9), genre: 'evenement', evenement: evenement({}) }],
      releve: { ...RIEN, enRetard: [{ id: 'c1', titre: 'Moradia', dateFin: '2026-12-18' }], terminesSansFacture: [{ id: 'c2', titre: 'Terraço' }] },
      seguros: seguros(seguro({})),
    })
    expect(alertesDuTableauDeBord(e, true).map(a => a.genre)).toEqual(['messages', 'assurance', 'retard', 'a-facturer', 'rappel'])
  })

  it('six lignes au plus : dix chantiers en retard ne cachent ni l’assurance échue ni le devis à envoyer', () => {
    const e = entree({
      releve: {
        ...RIEN, enRetard: Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, titre: `Obra ${i}`, dateFin: '2026-12-18' })),
        devisBrouillon: [{ id: 'd1' }],
      },
      seguros: seguros(seguro({})),
    })
    const genres = alertesDuTableauDeBord(e, true).map(a => a.genre)
    expect(genres).toEqual(['assurance', 'retard', 'retard', 'retard', 'retard', 'brouillon'])
  })

  it('quatre retards et quatre factures à envoyer : le devis à faire garde sa place', () => {
    const quatre = Array.from({ length: 4 }, (_, i) => ({ id: `c${i}`, titre: `Obra ${i}`, dateFin: '2026-12-18' }))
    const demandes = [{ id: 'b1', artisan_id: 'a', status: 'pending', services: { name: 'Pintura' } } as Booking]
    expect(alertesDuTableauDeBord(releve({ enRetard: quatre, terminesSansFacture: quatre, demandesSansDevis: demandes }), true).map(a => a.genre))
      .toEqual(['retard', 'retard', 'retard', 'a-facturer', 'a-facturer', 'devis-a-faire'])
  })

  it('assurance à renouveler : toujours affichée, même quand tout le reste presse', () => {
    const deux = [{ id: '1', titre: 'Obra 1', dateFin: '2026-12-18' }, { id: '2', titre: 'Obra 2', dateFin: '2026-12-18' }]
    const e = entree({
      messages: { nombre: 2, de: ['Ana Dias'] },
      releve: { ...RIEN, enRetard: deux, terminesSansFacture: deux, devisBrouillon: [{ id: 'd1' }, { id: 'd2' }] },
      seguros: seguros(seguro({ echeance: '2026-12-26' })),
    })
    expect(alertesDuTableauDeBord(e, true).map(a => a.genre)).toEqual(['messages', 'assurance', 'retard', 'retard', 'a-facturer', 'a-facturer'])
  })

  it('un écran fermé à ce compte ne lui envoie pas d’alerte', () => {
    const e = releve({ enRetard: [{ id: 'c1', titre: 'Moradia', dateFin: '2026-12-18' }], devisBrouillon: [{ id: 'd1' }] })
    expect(alertesDuTableauDeBord({ ...e, ouvre: ecran => ecran !== 'chantiers' }, true).map(a => a.vers)).toEqual(['devis'])
  })

  it('rien à signaler : aucune ligne', () => {
    expect(alertesDuTableauDeBord(entree(), true)).toEqual([])
  })
})
