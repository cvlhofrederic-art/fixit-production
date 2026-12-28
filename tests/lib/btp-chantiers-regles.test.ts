// tests/lib/btp-chantiers-regles.test.ts — règles pures de l'écran Chantiers sorties le 26/12/2026 (lib/btp/{liste-chantiers,
// documents-chantier,saisie-chantier,import-devis-chantier,saisie-depense-obra,journee-equipe}.ts). L'écran actuel les couvre
// déjà bouton par bouton (tests/components/btp-chantiers-serveur.test.tsx…) : ici surtout ce que le design final ajoute.

import { describe, expect, it } from 'vitest'
import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import { detaillerDocumentsLies, devisALier, effetDeLaSuppression, grouperDocumentsLies, messageRattachementImporte, statutDocumentPt } from '@/lib/btp/documents-chantier'
import { importerDevis, type DevisAImporter } from '@/lib/btp/import-devis-chantier'
import { basculerPresence, choixDuJour, journeeDeLEquipe, joursRetouches, nomsCourts, type PlanningParJour } from '@/lib/btp/journee-equipe'
import { chefDuChantier, compterChantiers, filtrerChantiers, libelleStatut, premierEmploye } from '@/lib/btp/liste-chantiers'
import { SAISIE_VIERGE, avecDebut, avecDuree, saisieAEnregistrer, saisieDuChantier, type ChantierLu } from '@/lib/btp/saisie-chantier'
import { coutSaisi, depenseSaisie, lireMontantSaisi, modeApresCategorie, modesIva, resumeDepenses } from '@/lib/btp/saisie-depense-obra'

const enSemaine = (jour: string) => ![0, 6].includes(new Date(`${jour}T00:00:00Z`).getUTCDay())
const calendrierDe = () => enSemaine
const chantier = (champs: Partial<ChantierLu>): ChantierLu => ({ ...SAISIE_VIERGE, id: 'c-1', ...champs })
const employe = (id: string, prenom: string, type_compte?: string): EmployeChiffre =>
  ({ id, prenom, nom: 'Silva', role: 'Ouvrier', type_compte, daily_cost: 100, cout_heure: 10, indemnite_jour: 0, actif: true })

describe('liste des chantiers', () => {
  const liste = [
    chantier({ id: 'a', titre: 'Villa', client: 'Rosa', statut: 'En cours' }), chantier({ id: 'b', titre: 'Cave', adresse: 'rua da Villa', statut: 'Terminé' }),
    chantier({ id: 'c', titre: 'Toit', statut: 'Annulé' }),
  ]
  it('filtre par statut, puis cherche dans le titre, le client et l’adresse', () => {
    expect(filtrerChantiers(liste, 'Tous', 'VILLA').map(c => c.id)).toEqual(['a', 'b'])
    expect(filtrerChantiers(liste, 'Terminés', 'villa').map(c => c.id)).toEqual(['b'])
    expect(filtrerChantiers(liste, 'En attente', ' ')).toEqual([])
  })
  it('compte les trois statuts ; un chantier annulé n’est dans aucun', () => {
    expect(compterChantiers(liste)).toEqual({ enCours: 1, enAttente: 0, termines: 1 })
    expect([libelleStatut('Annulé', true), libelleStatut('Annulé', false), libelleStatut('autre', true)]).toEqual(['Anulada', 'Annulé', 'autre'])
  })
  it('chef : la fonction de la fiche, dans l’ordre du chantier ; premier employé : la position seule', () => {
    const employes = [employe('m-1', 'Ana', 'ouvrier'), employe('m-2', 'Rui', 'chef_chantier'), employe('m-3', 'Eva', 'chef_chantier')]
    expect(chefDuChantier(['m-1', 'm-3', 'm-2'], employes)?.id).toBe('m-3')
    expect([chefDuChantier(['m-1'], employes), chefDuChantier(undefined, employes)]).toEqual([null, null])
    expect([premierEmploye(['m-1', 'm-2'], employes), premierEmploye([], employes)]).toEqual(['A. Silva', '—'])
  })
})

describe('documents rattachés', () => {
  const devis = { id: 'd-1', numero: 'D-1', client_name: 'Rosa', total_ht_cents: 12_345, status: 'sent', chantier_id: 'c-1' }
  const facture = { id: 'f-1', numero: null, client_name: null, total_ht_cents: null, status: 'paid', chantier_id: 'c-2' }
  const groupes = grouperDocumentsLies([devis, { ...devis, id: 'd-2', chantier_id: null }], [facture])

  it('rangés par chantier, montant en euros, inconnu gardé inconnu', () => {
    expect(groupes).toEqual({
      'c-1': [{ id: 'd-1', numero: 'D-1', client_name: 'Rosa', total_ht: 123.45, status: 'sent', type: 'devis' }],
      'c-2': [{ id: 'f-1', numero: '', client_name: '', total_ht: null, status: 'paid', type: 'facture' }],
    })
    expect(devisALier(Array.from({ length: 60 }, () => devis))).toHaveLength(50)
  })
  it('effet de la suppression, su d’avance : une facture la fait refuser, un devis se délie', () => {
    expect(effetDeLaSuppression([...groupes['c-1'], ...groupes['c-2']])).toBe('facture')
    expect(effetDeLaSuppression(groupes['c-1'])).toBe('devis')
    expect([effetDeLaSuppression([]), effetDeLaSuppression(undefined)]).toEqual([null, null])
  })
  it('titre, date et genre pris dans les documents du tableau de bord ; vides s’il n’a pas le document', () => {
    const lus = [{ id: 'd-1', docTitle: 'Muro', docDate: '2026-12-01', factureSubType: undefined }]
    expect(detaillerDocumentsLies(groupes['c-1'], lus)[0]).toMatchObject({ id: 'd-1', titre: 'Muro', date: '2026-12-01', genre: '' })
    expect(detaillerDocumentsLies(groupes['c-2'], lus)[0]).toMatchObject({ id: 'f-1', titre: '', date: '', genre: '' })
  })
  it('messages d’un rattachement et statut au genre du document', () => {
    expect(messageRattachementImporte({ etat: 'lie' }, '', true)).toBe('Orçamento associado à obra')
    expect(messageRattachementImporte({ etat: 'refuse', motif: 'Motif.' }, 'D-1', false)).toBe('Chantier créé, mais le devis D-1 n’a pas été lié. Motif.')
    expect([statutDocumentPt('sent', 'devis'), statutDocumentPt('sent', 'facture'), statutDocumentPt('x', 'devis')]).toEqual(['Enviado', 'Enviada', 'x'])
  })
})

describe('fiche', () => {
  it('ouvrir puis enregistrer sans rien toucher rend la même saisie', () => {
    const { saisie, repere } = saisieDuChantier(chantier({ titre: 'Villa', membres_ids: ['m-1'] }), calendrierDe)
    expect(saisieAEnregistrer(saisie, calendrierDe)).toEqual(repere)
  })
  it('début déplacé, même effacé entre-temps : la durée en jours de travail reste', () => {
    const fiche = { ...SAISIE_VIERGE, dateDebut: '2027-02-01', dateFin: '2027-02-05' }
    const efface = avecDebut(fiche, '', 0, calendrierDe)
    expect(efface).toMatchObject({ dureeRetenue: 5, saisie: { dateDebut: '', dateFin: '2027-02-05' } })
    expect(avecDebut(efface.saisie, '2027-02-03', efface.dureeRetenue, calendrierDe).saisie.dateFin).toBe('2027-02-09')
  })
  it('durée tapée : la fin en découle ; un texte illisible ne change rien', () => {
    const fiche = { ...SAISIE_VIERGE, dateDebut: '2027-02-01' }
    expect(avecDuree(fiche, '6', calendrierDe).dateFin).toBe('2027-02-08')
    expect(avecDuree(fiche, 'x', calendrierDe)).toBe(fiche)
  })
  it('devis importé : lieu, délai en jours de travail et description', () => {
    const devis: DevisAImporter = {
      id: 'd-1', numero: 'D-1', client_name: 'Rosa', client_address: '', total_ht_cents: 12_345, items: [{ description: 'Muro' }], created_at: '',
      status: 'sent', delai_execution: 3, unite_delai: 'ouvres', date_prestation: '2027-02-05', lieu_intervention: 'Rua Nova 1, 4000-001 Porto',
    }
    const importe = importerDevis({ devis, fiche: SAISIE_VIERGE, adresseImportee: null, paysSociete: 'PT', calendrierDe, isPt: true })
    expect(importe.champs).toMatchObject({
      titre: 'Muro', client: 'Rosa', budget: '123.45', devis_id: 'd-1', codePostal: '4000-001', ville: 'Porto', dateDebut: '2027-02-05', dateFin: '2027-02-09',
      description: 'Ref. orçamento: D-1\n• Muro',
    })
    expect(importe.adresseChangee).toBe(true)
    expect(importe.messageDates).toContain('09/02/2027')
  })
})

describe('dépense', () => {
  it('montant tapé à la française, à la portugaise ou avec un point', () => {
    expect(['1 234,56', '1.234,56 €', '1234.56'].map(lireMontantSaisi)).toEqual([1234.56, 1234.56, 1234.56])
    expect(['', 'abc', '-3'].map(lireMontantSaisi)).toEqual([Number.NaN, Number.NaN, Number.NaN])
  })
  it('l’IVA d’une catégorie particulière se pose au Portugal seulement, et repart avec elle', () => {
    expect(modeApresCategorie('PT', 'materiaux', 'carburant')).toBe('23-50')
    expect(modeApresCategorie('PT', 'peage', 'autre')).toBe('23')
    expect([modeApresCategorie('PT', 'materiaux', 'autre'), modeApresCategorie('FR', 'materiaux', 'carburant')]).toEqual([undefined, undefined])
  })
  it('enregistrée hors IVA, le montant payé en note ; sans description, le nom de la catégorie', () => {
    const [mode] = modesIva('PT')
    const saisie = { categorie: 'materiaux', libelle: ' ', montant: '123', mode, date: '2026-12-01' } as const
    expect(depenseSaisie(saisie, true)).toEqual({ label: 'Materiais', amount: 100, category: 'materiaux', date: '2026-12-01', notes: 'Valor pago (com IVA 23%): 123,00 €' })
    expect(coutSaisi({ ...saisie, date: '' })).toMatchObject({ valide: false, horsIva: 0 })
  })
  it('résumé : postes saisis, et matériaux absents de la fiche', () => {
    const resume = resumeDepenses([{ id: 'x', category: 'peage', amount: 12, date: '2026-12-01' }])
    expect(resume).toMatchObject({ aucunMateriau: true, materiauxDesContas: false })
    expect(resume.postesSaisis).toHaveLength(1)
  })
})

describe('équipe d’une journée', () => {
  const planning: PlanningParJour = {
    jours: ['2027-02-05', '2027-02-06'], tronque: false, aujourdhui: '2027-02-01', ouvre: enSemaine, ferie: () => null,
    compositions: new Map(), noms: new Map([['nom:rui', 'Rui']]),
    membres: [{ id: 'M-1', prenom: 'Ana', nom: 'Silva' }], membresTous: [{ id: 'M-1', prenom: 'Ana', nom: 'Silva' }], membresIds: ['m-1'], equipeParJour: {},
  }
  it('équipe habituelle en semaine, personne le week-end', () => {
    expect(journeeDeLEquipe('2027-02-05', planning)).toMatchObject({ presents: ['m-1'], retouche: false, ouvre: true })
    expect(journeeDeLEquipe('2027-02-06', planning)).toMatchObject({ presents: [], ouvre: false })
  })
  it('une case cochée retouche ce jour seul ; la recocher rend l’équipe habituelle', () => {
    const retire = { ...planning, equipeParJour: basculerPresence('2027-02-05', 'M-1', planning) }
    expect(retire.equipeParJour).toEqual({ '2027-02-05': [] })
    expect(joursRetouches(retire)).toBe(1)
    expect(joursRetouches({ ...planning, equipeParJour: basculerPresence('2027-02-05', 'M-1', retire) })).toBe(0)
  })
  it('noms : employé, pointé sans fiche, fiche supprimée ; un ancien employé présent reste proposé', () => {
    const nom = nomsCourts(planning, true)
    expect(['m-1', 'nom:rui', 'parti'].map(nom)).toEqual(['Ana S.', 'Rui', 'Colaborador removido'])
    expect(choixDuJour(planning.membres, ['m-1', 'parti'], nom).map(m => m.id)).toEqual(['M-1', 'parti'])
  })
})
