import { describe, expect, it } from 'vitest'
import {
  contenuAvisAppel,
  type ContenuAvisAppel,
  type ContenuAvisCompte,
  type CopieDecisionReliee,
  type DecisionAdministrateurEcheance,
  type OptionsContenuAvis,
} from '@/lib/administrateur-judiciaire/domain/avis-appel'
import { NATURES_COMPTE_BANCAIRE, type CompteEncaissement } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import {
  CHAMPS_PAR_CONTEXTE,
  CLES_GABARITS_COURRIER,
  controlerContexteFusion,
  gabaritCourrier,
  modeleCourrierDepuisGabarit,
  verifierRegistreGabarits,
} from '@/lib/administrateur-judiciaire/domain/gabarits-courrier'
import { creerCompteCoproprietaire, creerPosition } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { avisDAppel, creerCleRepartition, type EcheanceAppel } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (questions produit, section C.14), thème « écran des appels de fonds », côté avis d'appel.
 * - F117 : gabarit « Copie de la décision de l'administrateur provisoire » (date, numéro au registre des décisions,
 *   ordonnance), relié à l'avis ; l'avertissement « décision à joindre » reste tant que le courrier n'est pas relié.
 * Textes relus sur Légifrance le 02/12/2026 : D. 1967 art. 62-8 et 62-9. Données fictives :
 * syndicat « Parc Bois Fictif », lots 1 et 2 (400 et 600 millièmes), comptes cpt-A et cpt-B.
 */

const cle = creerCleRepartition({
  id: 'cle-001',
  coproprieteId: 'copro-bois',
  code: '001',
  libelle: 'Charges communes générales',
  lots: [
    { lotId: 'lot-1', tantiemes: 400 },
    { lotId: 'lot-2', tantiemes: 600 },
  ],
})
const comptes = [
  creerCompteCoproprietaire({ id: 'cpt-A', coproprieteId: 'copro-bois', serie: '1', libelle: 'Copropriétaire A (fictif)' }),
  creerCompteCoproprietaire({ id: 'cpt-B', coproprieteId: 'copro-bois', serie: '2', libelle: 'Copropriétaire B (fictif)' }),
]
const position = (id: string, lotId: string, compteId: string) =>
  creerPosition({ id, identiteId: `i-${compteId}`, lotId, compteId, qualite: 'Copropriétaire', part: { numerateur: 1, denominateur: 1 }, statut: 'En place', dateEntree: '2020-01-01', dateSortie: null })
const positions = [position('p1', 'lot-1', 'cpt-A'), position('p2', 'lot-2', 'cpt-B')]
const echeances: EcheanceAppel[] = [
  { id: 'B-2027-1', coproprieteId: 'copro-bois', cleId: 'cle-001', exigibilite: '2027-01-01', libelle: 'Budget 2027 — provision 1/4', montantCentimes: 100_000, nature: 'budget' },
  { id: '00042-T1', coproprieteId: 'copro-bois', cleId: 'cle-001', exigibilite: '2027-01-01', libelle: 'Ravalement — appel n° 1 (30 %)', montantCentimes: 30_000, nature: 'travaux' },
]
const avis = avisDAppel({ echeances, cles: [cle], positions, comptes })

const COMPTE_COURANT: CompteEncaissement = {
  designe: true,
  banqueId: 'banque-courant',
  nature: 'courant',
  libelle: NATURES_COMPTE_BANCAIRE.courant.libelle,
  iban: 'FR1420041010050500013M02606',
  auNomDuSyndicat: true,
}
const options = (surcharge: Partial<OptionsContenuAvis> = {}): OptionsContenuAvis => ({
  cles: [cle],
  comptes,
  segmentSyndicat: 'BOIS',
  syndicat: { nom: 'SDC Parc Bois Fictif', adresse: '1 rue de l’Exemple, 75000 Paris' },
  compteEncaissement: COMPTE_COURANT,
  ics: null,
  dateEmission: '2026-12-15',
  reglements: [
    { compteId: 'cpt-A', mode: 'Virement' },
    { compteId: 'cpt-B', mode: 'Virement' },
  ],
  ...surcharge,
})
const compteDe = (contenu: ContenuAvisAppel, compteId: string): ContenuAvisCompte => contenu.parCompte.find((c) => c.compteId === compteId) as ContenuAvisCompte

describe('F117 — gabarit « Copie de la décision de l’administrateur provisoire », relié à l’avis d’appel', () => {
  it('le gabarit est au registre, conforme à ses invariants : décision (date, numéro au registre), ordonnance, avis joint', () => {
    expect(verifierRegistreGabarits()).toEqual([])
    expect(CLES_GABARITS_COURRIER).toContain('copie_decision_administrateur_provisoire')
    const g = gabaritCourrier('copie_decision_administrateur_provisoire')
    expect(g).toMatchObject({
      objet: "Copie de la décision de l'administrateur provisoire",
      contexte: 'appel_coproprietaire',
      formeLegale: 'libre',
      libelleGesteam: null,
      sansTexte: null,
      champsPropres: ['decision.date', 'decision.numeroRegistre', 'decision.ordonnance'],
    })
    expect(g.fondements).toEqual(expect.arrayContaining(['D. 1967 art. 62-9', 'D. 1967 art. 62-8']))
    expect(g.mentions.join(' | ')).toMatch(/date de la décision.*registre des décisions.*ordonnance.*avis d'appel de fonds.*joint/i)
    expect(modeleCourrierDepuisGabarit('copie_decision_administrateur_provisoire')).toMatchObject({ libelle: "Copie de la décision de l'administrateur provisoire", contexte: 'appel_coproprietaire' })
  })

  it('champs de fusion : date de la décision, numéro au registre des décisions, ordonnance qui fonde les pouvoirs', () => {
    const champs = new Map(CHAMPS_PAR_CONTEXTE.appel_coproprietaire.map((c) => [c.cle, c]))
    expect(champs.get('decision.date')).toMatchObject({ type: 'date' })
    expect(champs.get('decision.numeroRegistre')?.libelle).toMatch(/registre des décisions.*D\. 1967 art\. 62-8/)
    expect(champs.get('decision.ordonnance')?.libelle).toMatch(/ordonnance qui fonde les pouvoirs/i)
    const socle = {
      'copropriete.nom': 'Parc Bois Fictif',
      'copropriete.adresse': '1 rue de l’Exemple, 75000 Paris',
      'mandat.fondement': 'L. 1965 art. 29-1',
      'mandat.tribunal': 'Tribunal judiciaire (fictif)',
      'mandat.ordonnance': '2026-03-02',
      'mandat.rg': '26/00001',
      'destinataire.nom': 'Madame Titulaire (fictive)',
      'destinataire.adresse': '1 rue Fictive, 75000 Paris',
    }
    const valeurs = { ...socle, 'decision.date': '2026-10-02', 'decision.numeroRegistre': '3', 'decision.ordonnance': 'Tribunal judiciaire (fictif), ordonnance du 02/03/2026, RG 26/00001' }
    expect(controlerContexteFusion('copie_decision_administrateur_provisoire', valeurs)).toMatchObject({ complet: true, manquants: [], invalides: [], inconnus: [] })
    const sansNumero = controlerContexteFusion('copie_decision_administrateur_provisoire', { ...valeurs, 'decision.numeroRegistre': null })
    expect(sansNumero.complet).toBe(false)
    expect(sansNumero.manquants.map((c) => c.cle)).toEqual(['decision.numeroRegistre'])
    expect(controlerContexteFusion('copie_decision_administrateur_provisoire', { ...valeurs, 'decision.date': '02/10/2026' }).invalides).toEqual([{ cle: 'decision.date', motif: 'date AAAA-MM-JJ attendue' }])
    // L'avis d'appel, lui, ne demande aucun de ces champs.
    expect(gabaritCourrier('avis_appel_fonds').champsPropres).not.toContain('decision.date')
  })

  const decision = { echeanceId: '00042-T1', decision: 'Décision n° 3 du 02/10/2026 (fictive)' }
  const avecCopies = (copiesReliees?: DecisionAdministrateurEcheance['copiesReliees']) =>
    contenuAvisAppel(avis, options({ administrateurProvisoire: 'ap291', decisionsAdministrateur: [{ ...decision, copiesReliees }] }))
  const copie = (compteId: string, courrierId = 'courrier-copie-3'): CopieDecisionReliee => ({ compteId, courrierId, gabarit: 'copie_decision_administrateur_provisoire' })
  const aJoindre = (contenu: ContenuAvisAppel, compteId: string) => compteDe(contenu, compteId).anomalies.filter((a) => a.code === 'decision_a_joindre')

  it('l’avertissement « décision à joindre » reste tant que le courrier n’est pas relié à l’avis, et disparaît quand il l’est', () => {
    const sansLien = avecCopies()
    const relie = avecCopies([copie('cpt-A'), copie('cpt-B')])
    for (const compteId of ['cpt-A', 'cpt-B']) {
      expect(aJoindre(sansLien, compteId)).toHaveLength(1)
      expect(aJoindre(avecCopies([]), compteId)).toHaveLength(1)
      expect(aJoindre(relie, compteId)).toEqual([])
    }
    // La mention de l'avis ne dépend pas du lien : l'appel accompagne toujours la copie de la décision.
    const mention = (contenu: ContenuAvisAppel) => compteDe(contenu, 'cpt-A').mentions.find((m) => m.cle === 'decision_administrateur')?.texte
    expect(mention(relie)).toBe(mention(sansLien))
    expect(mention(relie)).toMatch(/Décision n° 3 du 02\/10\/2026 \(fictive\)/)
  })

  it('la lettre du compte A ne vaut que pour le compte A : l’avertissement reste pour B', () => {
    const contenu = avecCopies([copie('cpt-A')])
    expect(aJoindre(contenu, 'cpt-A')).toEqual([])
    expect(aJoindre(contenu, 'cpt-B')).toHaveLength(1)
    // Une lettre reliée à un compte absent de l'avis n'en dispense aucun autre.
    const autre = avecCopies([copie('cpt-Z')])
    expect(aJoindre(autre, 'cpt-A')).toHaveLength(1)
    expect(aJoindre(autre, 'cpt-B')).toHaveLength(1)
  })

  it('un identifiant vide ou un courrier d’un autre modèle ne vaut pas lien', () => {
    expect(aJoindre(avecCopies([copie('cpt-A', '  ')]), 'cpt-A')).toHaveLength(1)
    const autreModele: CopieDecisionReliee = { ...copie('cpt-A'), gabarit: 'avis_appel_fonds' }
    expect(aJoindre(avecCopies([autreModele]), 'cpt-A')).toHaveLength(1)
    // Plusieurs courriers pour un compte : il suffit qu'un seul soit du bon modèle.
    expect(aJoindre(avecCopies([autreModele, copie('cpt-A')]), 'cpt-A')).toEqual([])
  })

  it('deux décisions sur le même avis : seule celle dont le courrier n’est pas relié reste à joindre', () => {
    const decisions = [{ echeanceId: 'B-2027-1', decision: 'Décision n° 2 du 01/10/2026 (fictive)', copiesReliees: [copie('cpt-A', 'courrier-copie-2')] }, decision]
    const a = compteDe(contenuAvisAppel(avis, options({ administrateurProvisoire: 'ap291', decisionsAdministrateur: decisions })), 'cpt-A')
    const restantes = a.anomalies.filter((x) => x.code === 'decision_a_joindre')
    expect(restantes).toHaveLength(1)
    expect(restantes[0].message).toMatch(/Décision n° 3/)
    expect(restantes[0].message).not.toMatch(/Décision n° 2/)
    expect(a.mentions.find((m) => m.cle === 'decision_administrateur')?.texte).toMatch(/Décision n° 2.*Décision n° 3/)
  })

  it('en-têtes : la question n’est plus en 🔴 ; la décision est citée, art. 62-9 relu le 02/12/2026', () => {
    const { texte, item } = enTeteDuModule('avis-appel')
    const ouvert = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(ouvert).not.toMatch(/faut-il un gabarit de courrier propre/)
    const decision = item('- Décision du 30/11/2026 (questions produit, F117)')
    expect(decision).toMatch(/« Copie de la décision de l'administrateur provisoire ».*date, numéro au registre des décisions.*ordonnance.*avis d'appel/)
    expect(decision).toMatch(/decision_a_joindre.*tant que le courrier n'est pas relié à l'avis/)
    expect(decision).toMatch(/art\. 62-9.*relu sur Légifrance le 02\/12\/2026/)
    expect(decision).toMatch(/compte par compte.*copiesReliees.*à confirmer.*par compte, non par personne/)
    expect(enTeteDuModule('gabarits-courrier').texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F117\).*copie_decision_administrateur_provisoire/)
  })
})
