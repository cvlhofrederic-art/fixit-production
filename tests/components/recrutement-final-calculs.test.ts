/** Recruter des sous-traitants (design final) : ce qui se calcule sans écran, annonces lues, bilans et contrôle de la saisie. */
import { describe, expect, it } from 'vitest'
import { fauteDeLOffre, offreAEnvoyer, offreVide, type TextesDeLOffre } from '@/components/dashboard/final/recrutar/saisie'
import { avecCandidatures, bilanDesCandidats, bilanDesOffres, estVisible, lireCandidats, lireOffres, peutSAttribuer } from '@/lib/marches/offres-publiees'

const JOUR = '2030-05-10'
const offres = (...lignes: Record<string, unknown>[]) => lireOffres(lignes.map((ligne, i) => ({ id: `o${i}`, title: `Annonce ${i}`, status: 'open', deadline: '2030-05-20', ...ligne })), JOUR)
const candidats = (...lignes: Record<string, unknown>[]) => lireCandidats(lignes.map((ligne, i) => ({ id: `c${i}`, artisan_id: `f${i}`, status: 'pending', ...ligne })), false)

describe('annonces lues', () => {
  it('une liste ou une ligne abîmée ne casse rien, et ce qui manque reste vide', () => {
    expect([lireOffres(null, JOUR), lireOffres({}, JOUR)]).toEqual([[], []])
    const [seule, ...autres] = lireOffres([null, 'texte', { titre: 'sans id' }, { id: 'o', deadline: '2030-02-31', budget_min: 'x', candidatures_count: -4, status: 'inconnu', title: 12 }], JOUR)
    expect(autres).toEqual([])
    expect(seule).toMatchObject({ titre: '', limite: '', jours: null, budgetMin: null, recues: 0, personnes: null, statut: null, exigences: [] })
  })
  it('visible dans la Bourse : ouverte, et date limite non passée', () => {
    const vues = offres({ deadline: JOUR }, { deadline: '2030-05-09' }, { deadline: null }, { status: 'in_review' }, { status: 'awarded' }, { status: 'closed' }, { status: 'cancelled' }).map(estVisible)
    expect(vues).toEqual([true, false, false, false, false, false, false])
  })
  it("s'attribue une seule fois, et jamais une annonce annulée", () => {
    const attente = candidats({})
    const possibles = offres({}, { status: 'in_review' }, { status: 'closed' }, { status: 'awarded' }, { status: 'cancelled' }).map((offre) => peutSAttribuer(offre, attente))
    expect(possibles).toEqual([true, true, true, false, false])
    expect(peutSAttribuer(offres({})[0], candidats({}, { status: 'accepted' }))).toBe(false)
  })
})

describe('bilans', () => {
  it('compte les annonces en cours et celles que la Bourse montre, et range par statut puis par date limite', () => {
    const bilan = bilanDesOffres(offres(
      { status: 'cancelled', candidatures_count: 5 }, { deadline: '2030-05-25', candidatures_count: 1 }, { status: 'in_review', deadline: '2030-05-12' }, { deadline: '2030-05-01' }, { status: 'awarded', candidatures_count: 2 },
    ))
    expect([bilan.enCours, bilan.visibles, bilan.recues]).toEqual([3, 1, 8])
    expect(bilan.parStatut.map(({ id }) => id)).toEqual(['o1', 'o3', 'o2', 'o4', 'o0'])
    expect(bilan.avecCandidatures.map(({ id }) => id)).toEqual(['o1', 'o4', 'o0'])
    expect(bilan.prochaines.map(({ id }) => id)).toEqual(['o2', 'o1'])
  })
  it('à étudier : en attente, sur une annonce qui peut encore être attribuée', () => {
    const [ouverte, attribuee] = offres({}, { status: 'awarded' })
    expect(bilanDesCandidats([{ offre: ouverte, candidats: candidats({}, {}, { status: 'rejected' }) }, { offre: attribuee, candidats: candidats({}) }]).aEtudier).toBe(2)
  })
  it('la note est la moyenne des seuls candidats notés ; personne de noté, pas de note', () => {
    const [offre] = offres({})
    const lus = candidats({ artisan_company_name: 'A', profile: { rating_avg: 4 } }, { artisan_company_name: 'B', artisan_rating: 5 }, { artisan_company_name: 'C', profile: { rating_avg: 0 } }, { profile: null })
    expect(bilanDesCandidats([{ offre, candidats: lus }])).toMatchObject({ note: 4.5, meilleur: 'B' })
    expect(bilanDesCandidats([{ offre, candidats: candidats({}) }])).toMatchObject({ note: null, meilleur: '' })
    expect(avecCandidatures(offres({}))).toEqual([])
  })
  it('une assurance ne se lit que si elle est validée, et une photo que si elle vient du web', () => {
    const [un] = candidats({ profile: { rc_pro_valid: true, decennale_valid: 'oui', qualibat_valid: false, photo_url: 'javascript:alert(1)' } })
    expect([un.certifications, un.photo]).toEqual([['rc'], ''])
  })
})

describe('contrôle avant envoi', () => {
  const COMPLETE: TextesDeLOffre = {
    ...offreVide().textes, title: 'Peinture', description: 'Peinture de deux étages', category: 'pintura', mission_type: 'renfort_equipe', location_city: 'Nice', deadline: '2030-05-20',
  }
  const faute = (plus: Partial<TextesDeLOffre> = {}, illisibles: string[] = [], isPt = false) => fauteDeLOffre({ ...COMPLETE, ...plus }, (champ) => illisibles.includes(champ), JOUR, isPt)

  it('une saisie complète passe, chiffres et dates compris', () => {
    expect([faute(), faute({ deadline: JOUR, budget_min: '100', budget_max: '100', nb_intervenants_souhaite: '100', start_date: '2030-06-01' })]).toEqual([undefined, undefined])
  })
  it.each([
    [{ title: ' ' }, 'title', 'Indiquez le titre de la mission'],
    [{ title: 'Mur' }, 'title', 'Le titre doit compter au moins 5 caractères'],
    [{ description: 'Trop court' }, 'description', 'La description doit compter au moins 20 caractères'],
    [{ category: '' }, 'category', 'Indiquez la spécialité'],
    [{ mission_type: '' }, 'mission_type', 'Indiquez le type de mission'],
    [{ location_city: '' }, 'location_city', 'Indiquez la ville du chantier'],
    [{ location_city: 'X' }, 'location_city', 'Vérifiez la ville du chantier'],
    [{ deadline: '' }, 'deadline', 'Indiquez la date limite de candidature'],
    [{ deadline: '2030-05-09' }, 'deadline', 'La date limite de candidature est déjà passée'],
    [{ deadline: '12030-05-20' }, 'deadline', 'Vérifiez la date limite de candidature'],
    [{ start_date: '2030-02-31' }, 'start_date', 'Vérifiez la date de début'],
    [{ nb_intervenants_souhaite: '1.5' }, 'nb_intervenants_souhaite', 'Vérifiez le nombre de professionnels'],
    [{ nb_intervenants_souhaite: '101' }, 'nb_intervenants_souhaite', 'Vérifiez le nombre de professionnels'],
    [{ budget_min: '-1' }, 'budget_min', 'Vérifiez le montant minimum'],
    [{ budget_max: '10000001' }, 'budget_max', 'Vérifiez le montant maximum'],
    [{ budget_min: '900', budget_max: '100' }, 'budget_min', 'La valeur minimale est supérieure à la maximale'],
  ])('%j : le champ et la raison', (plus, champ, message) => {
    expect(faute(plus)).toEqual({ champ, message })
  })
  it('« 12e » ou une date à moitié tapée : illisible, et non pas vide', () => {
    expect([faute({ budget_max: '' }, ['budget_max'])?.message, faute({ deadline: '' }, ['deadline'], true)?.message]).toEqual(['Vérifiez le montant maximum', 'Verifique a data limite de candidatura'])
  })
  it("ce qui part est sans espaces autour, et Qualibat ne part que d'une société en France", () => {
    const saisie = { textes: { ...COMPLETE, title: '  Peinture  ' }, certifications: new Set(['rc', 'qualibat'] as const) }
    expect(offreAEnvoyer(saisie, true)).toMatchObject({ title: 'Peinture', require_rc_pro: true, require_decennale: false, require_qualibat: true })
    expect(offreAEnvoyer(saisie, false).require_qualibat).toBe(false)
  })
})
