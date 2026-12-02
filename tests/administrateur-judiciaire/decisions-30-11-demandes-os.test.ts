import { describe, expect, it } from 'vitest'
import { creerDemande, modeleDeNature, type Demande, type ModeleDemande, type SaisieDemande } from '@/lib/administrateur-judiciaire/domain/demandes'
import {
  REGLES_VISA_PAR_DEFAUT,
  ROLES_VISEURS_ADMIS,
  controlerAvantEnvoiOs,
  creerSortieOs,
  demanderVisa,
  donnerVisa,
  lienEntreprise,
  modifierSortieOs,
  motifsVisa,
  refuserVisa,
  revoirVisa,
  type ContexteEnvoiOs,
  type LienCabinetEntreprise,
  type OptionsMotifsVisa,
  type ReglesVisaOs,
  type SaisieEvenementVisa,
  type SaisieSortieOs,
  type SortieOrdreService,
} from '@/lib/administrateur-judiciaire/domain/envoi-ordre-service'
import type { DecisionAnnuelle } from '@/lib/administrateur-judiciaire/domain/decisions-annuelles-ag'
import {
  LIBELLE_LIEN_CABINET,
  LIBELLES_ETAT_LIEN_CABINET,
  declarerLienCabinet,
  entrepriseLieeSelonFiche,
  nouvelleFicheEntreprise,
  type LienCabinet,
} from '@/lib/administrateur-judiciaire/domain/fiche-entreprise'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import {
  creerCompteCoproprietaire,
  type CompteCoproprietaire,
  type MandataireCommunDate,
  type Position,
} from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { creerOrdreVirement, emettreOrdre } from '@/lib/administrateur-judiciaire/domain/ordres-banque'
import {
  LIBELLES_OBJET_REGLEMENT,
  OBJETS_REGLEMENT,
  STATUTS_REGLEMENT_FOURNISSEUR,
  alertesMandataireCommun,
  changerStatutReglementFournisseur,
  controlerBeneficiaireCompte,
  controlerBeneficiaireIndivisaire,
  creerReglementFournisseur,
  enregistrerOrdreEmis,
  mandataireCommunA,
  mettreDansOrdre,
  mouvementsReglement,
  objetDuReglement,
  traitementReglements,
  type BeneficiaireReglement,
  type ReglementFournisseur,
  type SaisieReglementFournisseur,
} from '@/lib/administrateur-judiciaire/domain/reglements-fournisseurs'
import type { RoleCabinet } from '@/lib/administrateur-judiciaire/domain/roles-cabinet'
import type { PiecesEntreprise } from '@/lib/administrateur-judiciaire/domain/vigilance-entreprises'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (questions produit, section C.10 : demandes, ordres de service, fiche entreprise et règlements) :
 * F78, F79, F80, F85, F86. F73 est dans demandes.test.ts, F75 dans fiche-entreprise.test.ts, F75 et F76 dans
 * relance-demandes.test.ts, F74 dans les tests de la base locale. Données fictives.
 */

const modele = (nature: string): ModeleDemande => {
  const trouve = modeleDeNature(nature)
  if (!trouve) throw new Error(`Modèle absent du test : ${nature}`)
  return trouve
}

const OS = modele('OS Copro')
const DEVIS = modele('Demande devis Copro')
const HUISSIER = modele('Huissier - exécution forcée')

const saisieDemande = (surcharge: Partial<SaisieDemande> = {}): SaisieDemande => ({
  id: 'dem-1',
  coproprieteId: 'copro-1',
  mandatId: 'mandat-1',
  prestataireId: 'ent-1',
  demandeLe: '2026-10-01',
  numero: '12.3.456',
  objet: 'Recherche de fuite colonne',
  prix: { montantTtcCentimes: 120_000, remiseCentimes: 0, tauxTvaPct: 10, baseHtCentimes: 109_091 },
  prevuLe: '2026-10-15',
  ...surcharge,
})

const demande = (surcharge: Partial<SaisieDemande> = {}, m: ModeleDemande = OS): Demande => creerDemande(saisieDemande(surcharge), m)
const huissier = (): Demande => demande({ dossier: creerRattachement('Contentieux', 'cx-1') }, HUISSIER)

/** Sortie prête : signataire, canal, fondement et lien de l'entreprise renseignés. */
const PRETE: SaisieSortieOs = { signataireId: 'col-signataire', canal: 'messagerie_vitfix', fondement: 'administration_courante', entrepriseLiee: false }

const sortie = (d: Demande = demande(), saisie: SaisieSortieOs = {}, options: OptionsMotifsVisa = {}): SortieOrdreService =>
  creerSortieOs(d, { ...PRETE, ...saisie }, options)

const evenement = (collaborateurId: string, role: RoleCabinet, heure: string, motif?: string): SaisieEvenementVisa => ({
  date: '2026-10-02',
  heure,
  collaborateurId,
  role,
  motif,
})

const DEMANDE_GESTION = evenement('col-gestion', 'Gestion', '09:00')
const VISA_DIRECTION = evenement('col-direction', 'Direction', '10:00')
const SEUIL_100: ReglesVisaOs = { ...REGLES_VISA_PAR_DEFAUT, seuilPrevuTtcCentimes: 100_000 }

const PIECES: PiecesEntreprise = {
  prestataireId: 'ent-1',
  etablieEnFrance: true,
  attestationUrssafLe: '2026-09-01',
  attestationUrssafVerifiee: true,
  immatriculation: { nature: 'kbis', le: '2026-09-01' },
}

const CONTEXTE: ContexteEnvoiOs = { date: '2026-10-03', pieces: PIECES, controle: { decennaleObligatoire: false }, prestataireAvecCompteVitfix: true }

const codes = (liste: readonly { code: string }[]) => liste.map((a) => a.code)

const enTeteEnvoi = () => {
  const { texte } = enTeteDuModule('envoi-ordre-service')
  return {
    texte,
    questions: texte.slice(texte.indexOf('🔴 Non établi'), texte.indexOf('Branchements à faire plus tard')),
    decisions: texte.slice(texte.indexOf('Décisions du 30/11/2026 (questions produit'), texte.indexOf('🔵 Déduit')),
  }
}

/** Seuil de l'art. 21 voté par l'assemblée (montant TTC, en centimes). */
const seuilVote = (type: 'seuil_consultation_cs' | 'seuil_mise_en_concurrence', montantCentimes: number): DecisionAnnuelle => ({
  id: `dec-${type}`,
  coproprieteId: 'copro-1',
  type,
  date: '2026-04-01',
  source: { origine: 'assemblee', agId: 'ag-1', resolutionId: `res-${type}` },
  exerciceId: null,
  montantCentimes,
  autorisee: null,
  delegataire: null,
  objet: null,
  autoriseDepenses: null,
  dureeMois: null,
  prendEffetLe: null,
  terme: null,
  designesIds: [],
})

describe('F78 — visa interne exigé dans quatre cas', () => {
  it('(1) un seuil de l’art. 21 voté est atteint : visa nécessaire (déjà codé)', () => {
    expect(sortie(demande(), {}, { decisionsAgEnVigueur: [seuilVote('seuil_consultation_cs', 100_000)] }).motifsVisa).toEqual(['consultation_conseil_syndical'])
  })

  it('(2) tout OS d’exécution forcée est soumis au visa d’office, sans réglage du cabinet', () => {
    expect(REGLES_VISA_PAR_DEFAUT.executionForceeSoumise).toBe(true)
    const d = huissier()
    const motifs = motifsVisa(d, sortie(d))
    expect(motifs.map((m) => [m.code, m.fondement])).toEqual([['execution_forcee', null]])
    expect(motifs[0].message).toContain('commissaire de justice')
    expect(motifs[0].message).toContain('Décision du 30/11/2026 (questions produit, F78)')
    expect(sortie(d).visa).toBe('Visa nécessaire')
    expect(codes(controlerAvantEnvoiOs(d, sortie(d), CONTEXTE))).toContain('visa_manquant')
    // un OS ordinaire reste en sortie libre
    expect(sortie().visa).toBe('Sortie libre')
  })

  it('(2) ce n’est pas un réglage : un cabinet ne peut pas sortir l’exécution forcée du visa', () => {
    const sansExecutionForcee: ReglesVisaOs = { ...REGLES_VISA_PAR_DEFAUT, executionForceeSoumise: false as never }
    for (const d of [huissier(), demande()])
      expect(() => motifsVisa(d, sortie(d), { regles: sansExecutionForcee })).toThrow(/Réglage du visa refusé.*exécution forcée.*F78/)
    expect(() => creerSortieOs(huissier(), PRETE, { regles: sansExecutionForcee })).toThrow(/Réglage du visa refusé/)
    // le réglage par défaut, et un réglage du cabinet qui le garde, passent
    const duCabinet: ReglesVisaOs = { ...SEUIL_100, executionForceeSoumise: true }
    expect(codes(motifsVisa(huissier(), sortie(huissier()), { regles: duCabinet }))).toContain('execution_forcee')
  })

  it('(3) toute convention avec une entreprise liée au cabinet : visa nécessaire (D. 1967 art. 39)', () => {
    const motifs = motifsVisa(demande(), sortie(demande(), { entrepriseLiee: true }))
    expect(codes(motifs)).toEqual(['convention_liee'])
    expect(motifs[0].fondement).toMatch(/D\. 1967 art\. 39/)
  })

  it('(4) au-delà d’un montant fixé par le cabinet : réglage vide par défaut, règle interne', () => {
    expect(REGLES_VISA_PAR_DEFAUT.seuilPrevuTtcCentimes).toBeNull()
    expect(REGLES_VISA_PAR_DEFAUT.naturesSoumises.size).toBe(0)
    expect(sortie(demande(), {}, { regles: SEUIL_100 }).motifsVisa).toEqual(['seuil_cabinet'])
  })

  it('une demande de devis d’un modèle ordinaire reste en sortie libre', () => {
    const devis = demande({ numero: '12.3.9' }, DEVIS)
    expect(sortie(devis).visa).toBe('Sortie libre')
  })
})

describe('F78 — qui vise : Direction par défaut, ou Juridique au choix du cabinet', () => {
  const demandee = () => {
    const d = demande()
    return { d, s: demanderVisa(sortie(d, {}, { regles: SEUIL_100 }), d, DEMANDE_GESTION) }
  }

  it('par défaut, seule la Direction vise', () => {
    expect([...REGLES_VISA_PAR_DEFAUT.rolesViseurs]).toEqual(['Direction'])
    expect([...ROLES_VISEURS_ADMIS]).toEqual(['Direction', 'Juridique'])
    const { d, s } = demandee()
    expect(donnerVisa(s, d, VISA_DIRECTION).visa).toBe('Visa donné')
    expect(() => donnerVisa(s, d, evenement('col-juriste', 'Juridique', '10:00'))).toThrow(/non habilité/)
  })

  it('au choix du cabinet, le rôle Juridique vise', () => {
    const { d, s } = demandee()
    const juridique: ReglesVisaOs = { ...SEUIL_100, rolesViseurs: new Set<RoleCabinet>(['Juridique']) }
    expect(donnerVisa(s, d, evenement('col-juriste', 'Juridique', '10:00'), juridique).visa).toBe('Visa donné')
    expect(() => donnerVisa(s, d, VISA_DIRECTION, juridique)).toThrow(/non habilité/)
    const lesDeux: ReglesVisaOs = { ...SEUIL_100, rolesViseurs: new Set<RoleCabinet>(['Direction', 'Juridique']) }
    expect(donnerVisa(s, d, VISA_DIRECTION, lesDeux).visa).toBe('Visa donné')
  })

  it('un autre rôle n’est pas un choix offert au cabinet : réglage refusé', () => {
    const { d, s } = demandee()
    const gestion: ReglesVisaOs = { ...SEUIL_100, rolesViseurs: new Set<RoleCabinet>(['Gestion']) }
    expect(() => donnerVisa(s, d, evenement('col-gestion-2', 'Gestion', '10:00'), gestion)).toThrow(/Direction.*Juridique/)
    const personne: ReglesVisaOs = { ...SEUIL_100, rolesViseurs: new Set<RoleCabinet>() }
    expect(() => donnerVisa(s, d, VISA_DIRECTION, personne)).toThrow(/Direction.*Juridique/)
  })
})

describe('F78 — ni le rédacteur ni le signataire ne visent leur propre pièce', () => {
  it('le signataire de l’OS ne donne ni ne refuse le visa', () => {
    const d = demande()
    const s = demanderVisa(sortie(d, { signataireId: 'col-direction' }, { regles: SEUIL_100 }), d, DEMANDE_GESTION)
    expect(() => donnerVisa(s, d, VISA_DIRECTION)).toThrow(/signataire.*F78/)
    expect(() => refuserVisa(s, d, evenement('col-direction', 'Direction', '10:00', 'Prix à renégocier'))).toThrow(/signataire/)
    expect(donnerVisa(s, d, evenement('col-direction-2', 'Direction', '10:00')).visa).toBe('Visa donné')
  })

  it('le rédacteur de l’OS, quand il est renseigné, ne vise pas ; non renseigné, celui qui demande le visa en tient lieu', () => {
    const d = demande()
    const redigee = demanderVisa(sortie(d, { redacteurId: 'col-direction' }, { regles: SEUIL_100 }), d, DEMANDE_GESTION)
    expect(redigee.redacteurId).toBe('col-direction')
    expect(() => donnerVisa(redigee, d, VISA_DIRECTION)).toThrow(/rédacteur.*F78/)
    expect(donnerVisa(redigee, d, evenement('col-direction-2', 'Direction', '10:00')).visa).toBe('Visa donné')
    // sans rédacteur renseigné : rien de plus sur la sortie, et le demandeur du visa reste exclu (déjà codé)
    expect('redacteurId' in sortie(d)).toBe(false)
    const parDirection = demanderVisa(sortie(d, {}, { regles: SEUIL_100 }), d, evenement('col-direction', 'Direction', '09:00'))
    expect(() => donnerVisa(parDirection, d, VISA_DIRECTION)).toThrow(/autre collaborateur/)
  })

  it('cabinet où une seule personne a le rôle Direction et signe les OS : personne ne vise l’OS d’exécution forcée, qui ne part pas (à confirmer par le référent métier)', () => {
    const d = huissier()
    const s = demanderVisa(sortie(d, { signataireId: 'col-direction' }), d, DEMANDE_GESTION)
    expect(() => donnerVisa(s, d, VISA_DIRECTION)).toThrow(/signataire.*F78/)
    expect(codes(controlerAvantEnvoiOs(d, s, CONTEXTE).filter((a) => a.gravite === 'bloquant'))).toContain('visa_manquant')
    // issues d'aujourd'hui : une seconde personne Direction, ou le rôle Juridique réglé par le cabinet
    expect(donnerVisa(s, d, evenement('col-direction-2', 'Direction', '10:00')).visa).toBe('Visa donné')
    const juridique: ReglesVisaOs = { ...REGLES_VISA_PAR_DEFAUT, rolesViseurs: new Set<RoleCabinet>(['Juridique']) }
    expect(donnerVisa(s, d, evenement('col-juriste', 'Juridique', '10:00'), juridique).visa).toBe('Visa donné')
    const { questions } = enTeteEnvoi()
    expect(questions).toContain('une seule personne a le rôle Direction et signe les OS')
    expect(questions).toMatch(/visa de l'ordre de service \(F78\)[^]*à confirmer par le référent métier/)
  })

  it('visa donné, puis le viseur devient signataire : l’envoi est bloqué, et la revue fait retomber le visa', () => {
    const d = demande()
    const visee = donnerVisa(demanderVisa(sortie(d, {}, { regles: SEUIL_100 }), d, DEMANDE_GESTION), d, VISA_DIRECTION)
    const contexte: ContexteEnvoiOs = { ...CONTEXTE, regles: SEUIL_100 }
    expect(controlerAvantEnvoiOs(d, visee, contexte)).toEqual([])
    const signeeParLeViseur = modifierSortieOs(visee, d, { signataireId: 'col-direction' })
    const anomalies = controlerAvantEnvoiOs(d, signeeParLeViseur, contexte)
    expect(anomalies.map((a) => [a.code, a.gravite])).toEqual([['visa_a_revoir', 'bloquant']])
    expect(anomalies[0].message).toMatch(/col-direction.*signataire.*F78/)
    const revue = revoirVisa(signeeParLeViseur, d, evenement('col-gestion', 'Gestion', '11:00'), { regles: SEUIL_100 })
    expect(revue.visa).toBe('Visa nécessaire')
    expect(revue.historiqueVisa.at(-1)?.action).toBe('revu')
    // sans changement de signataire, la revue garde le visa
    expect(revoirVisa(visee, d, evenement('col-gestion', 'Gestion', '11:00'), { regles: SEUIL_100 }).visa).toBe('Visa donné')
  })

  it('le visa tombe dès que l’OS change (déjà codé)', () => {
    const d = demande()
    const visee = donnerVisa(demanderVisa(sortie(d, {}, { regles: SEUIL_100 }), d, DEMANDE_GESTION), d, VISA_DIRECTION)
    const change: Demande = { ...d, objet: 'Remplacement complet de la colonne' }
    expect(codes(controlerAvantEnvoiOs(change, visee, { ...CONTEXTE, regles: SEUIL_100 }))).toEqual(['visa_a_revoir'])
  })
})

describe('F79 — seuils de l’art. 21 votés : visa automatique ; aucun seuil par défaut', () => {
  // la demande de test vaut 1 200,00 € TTC
  it('le visa se déclenche seul quand le montant prévu TTC atteint un seuil voté, montant égal compris', () => {
    const auSeuil = { decisionsAgEnVigueur: [seuilVote('seuil_consultation_cs', 120_000), seuilVote('seuil_mise_en_concurrence', 120_000)] }
    const s = sortie(demande(), {}, auSeuil)
    expect(s.visa).toBe('Visa nécessaire')
    expect(s.motifsVisa).toEqual(['consultation_conseil_syndical', 'mise_en_concurrence'])
    const motifs = motifsVisa(demande(), s, auSeuil)
    for (const m of motifs) {
      expect(m.fondement).toMatch(/L. 1965 art. 21, al. 2/)
      expect(m.message).toContain('TTC')
      expect(m.message).toContain('montant égal compris')
    }
    const sousLeSeuil = { decisionsAgEnVigueur: [seuilVote('seuil_consultation_cs', 120_001)] }
    expect(sortie(demande(), {}, sousLeSeuil).visa).toBe('Sortie libre')
  })

  it('sans montant voté : pas de seuil par défaut, sortie libre', () => {
    expect(REGLES_VISA_PAR_DEFAUT.seuilPrevuTtcCentimes).toBeNull()
    expect(sortie(demande(), {}, { decisionsAgEnVigueur: [] }).visa).toBe('Sortie libre')
    expect(sortie().visa).toBe('Sortie libre')
    const tresGros = demande({ prix: { montantTtcCentimes: 90_000_000, remiseCentimes: 0, tauxTvaPct: 10, baseHtCentimes: 81_818_182 } })
    expect(sortie(tresGros, {}, { decisionsAgEnVigueur: [] }).visa).toBe('Sortie libre')
  })

  it('seuil du cabinet, en option : désactivé par défaut, présenté comme une règle interne et jamais comme un texte', () => {
    const [motif, ...autres] = motifsVisa(demande(), sortie(), { regles: SEUIL_100 })
    expect(autres).toEqual([])
    expect(motif.code).toBe('seuil_cabinet')
    expect(motif.fondement).toBeNull()
    expect(motif.aConfirmer).toBe(false)
    expect(motif.message).toContain('seuil du cabinet')
    expect(motif.message).toContain('règle interne du cabinet')
    expect(motif.message).not.toMatch(/art.|L. 1965|D. 1967|loi|décret/i)
  })

  it('en-tête : la décision F79 remplace la question du déclenchement automatique', () => {
    const { questions, decisions } = enTeteEnvoi()
    expect(decisions).toContain('Décision du 30/11/2026 (questions produit, F79) :')
    expect(decisions).toContain('présenté comme une règle interne et jamais comme un texte')
    expect(questions).not.toContain('déclenchent-ils le visa automatiquement')
    expect(questions).not.toContain('faut-il un seuil par défaut du cabinet')
  })
})

describe('F80 — le lien d’une entreprise avec le cabinet, sur sa fiche', () => {
  const AUCUN: LienCabinet = { etat: 'aucun', declareLe: '2026-09-15', declarePar: 'col-direction' }
  const DECLARE: LienCabinet = {
    etat: 'lien_declare',
    nature: 'Un collaborateur du cabinet est associé de l’entreprise',
    declareLe: '2026-09-15',
    declarePar: 'col-direction',
  }
  const surFiche = (lienCabinet: LienCabinet | null | undefined, prestataireId = 'ent-1'): LienCabinetEntreprise => ({ prestataireId, lienCabinet })

  it('champ facultatif de la fiche : absent sur une fiche neuve (inconnu), « aucun » ou « lien déclaré » avec sa nature, sa date et son auteur', () => {
    expect(LIBELLE_LIEN_CABINET).toBe('lien avec le cabinet ou ses collaborateurs')
    expect(LIBELLES_ETAT_LIEN_CABINET).toEqual({ aucun: 'aucun', lien_declare: 'lien déclaré' })
    const neuve = nouvelleFicheEntreprise({ numero: '00001' })
    expect('lienCabinet' in neuve).toBe(false)
    expect(entrepriseLieeSelonFiche(neuve)).toBeNull()
    const sansLien = declarerLienCabinet(neuve, { etat: 'aucun', declareLe: '2026-09-15', declarePar: ' col-direction ' })
    expect(sansLien.lienCabinet).toEqual(AUCUN)
    expect(entrepriseLieeSelonFiche(sansLien)).toBe(false)
    const liee = declarerLienCabinet(neuve, { ...DECLARE, nature: `  ${DECLARE.nature} ` })
    expect(liee.lienCabinet).toEqual(DECLARE)
    expect(entrepriseLieeSelonFiche(liee)).toBe(true)
    // la fiche d'origine n'est pas modifiée, et le reste de la fiche est gardé
    expect('lienCabinet' in neuve).toBe(false)
    expect(liee.numero).toBe('00001')
  })

  it('déclaration refusée sans nature (lien déclaré), sans date valide ou sans auteur', () => {
    const neuve = nouvelleFicheEntreprise()
    expect(() => declarerLienCabinet(neuve, { ...DECLARE, nature: '  ' })).toThrow(/nature du lien/)
    expect(() => declarerLienCabinet(neuve, { ...AUCUN, declareLe: '15/09/2026' })).toThrow(/AAAA-MM-JJ/)
    expect(() => declarerLienCabinet(neuve, { ...AUCUN, declarePar: ' ' })).toThrow(/auteur/)
    expect(() => declarerLienCabinet(neuve, { ...AUCUN, etat: 'peut-être' as never })).toThrow(/aucun.*lien déclaré/)
    for (const etat of ['toString', 'constructor', 'hasOwnProperty'])
      expect(() => declarerLienCabinet(neuve, { ...AUCUN, etat: etat as never }), etat).toThrow(/inconnu \(« aucun » ou « lien déclaré » attendu\)/)
  })

  it('lecture prudente d’une fiche reprise d’ailleurs : « aucun » sans date ni auteur ne vaut pas réponse ; un lien déclaré incomplet reste un lien', () => {
    expect(entrepriseLieeSelonFiche({ lienCabinet: { ...AUCUN, declarePar: '' } })).toBeNull()
    expect(entrepriseLieeSelonFiche({ lienCabinet: { ...AUCUN, declareLe: '' } })).toBeNull()
    expect(entrepriseLieeSelonFiche({ lienCabinet: { ...DECLARE, nature: '' } })).toBe(true)
    expect(entrepriseLieeSelonFiche({ lienCabinet: null })).toBeNull()
  })

  it('chaque demande reprend la fiche : « aucun » lève l’alerte du lien inconnu, sans réponse saisie sur l’OS', () => {
    const d = demande()
    const s = sortie(d, { entrepriseLiee: null })
    expect(codes(controlerAvantEnvoiOs(d, s, CONTEXTE))).toEqual(['lien_entreprise_non_renseigne'])
    expect(controlerAvantEnvoiOs(d, s, { ...CONTEXTE, lienCabinetEntreprise: surFiche(AUCUN) })).toEqual([])
    expect(lienEntreprise(d, s, surFiche(AUCUN))).toBe(false)
    expect(lienEntreprise(d, s)).toBeNull()
  })

  it('« lien déclaré » sur la fiche : convention liée, donc visa nécessaire puis autorisation exigée, sans réponse saisie sur l’OS', () => {
    const d = demande()
    const options = { lienCabinetEntreprise: surFiche(DECLARE) }
    const s = sortie(d, { entrepriseLiee: null }, options)
    expect(s.motifsVisa).toEqual(['convention_liee'])
    expect(s.visa).toBe('Visa nécessaire')
    expect(lienEntreprise(d, s, surFiche(DECLARE))).toBe(true)
    const visee = donnerVisa(demanderVisa(s, d, DEMANDE_GESTION), d, VISA_DIRECTION)
    const anomalies = controlerAvantEnvoiOs(d, visee, { ...CONTEXTE, ...options })
    expect(anomalies.map((a) => [a.code, a.gravite])).toEqual([['convention_liee_non_autorisee', 'bloquant']])
    // la fiche prévaut sur un « non » saisi à la main sur l'OS
    const nonSaisi = sortie(d, { entrepriseLiee: false }, options)
    expect(nonSaisi.motifsVisa).toEqual(['convention_liee'])
  })

  it('le reste ne change pas : alerte tant que le lien est inconnu (fiche absente, ou fiche sans déclaration)', () => {
    const d = demande()
    const s = sortie(d, { entrepriseLiee: null })
    for (const lienCabinetEntreprise of [undefined, surFiche(undefined), surFiche(null)]) {
      const anomalies = controlerAvantEnvoiOs(d, s, { ...CONTEXTE, lienCabinetEntreprise })
      expect(anomalies.map((a) => [a.code, a.gravite])).toEqual([['lien_entreprise_non_renseigne', 'alerte']])
      expect(anomalies[0].message).toContain("fiche de l'entreprise")
    }
    // la réponse saisie à la main sur l'OS vaut toujours quand la fiche ne dit rien
    expect(controlerAvantEnvoiOs(d, sortie(d), { ...CONTEXTE, lienCabinetEntreprise: surFiche(undefined) })).toEqual([])
  })

  it('le reste ne change pas : blocage si l’entreprise a changé depuis la réponse, sauf si la fiche de la nouvelle entreprise répond', () => {
    const avant = demande()
    const s = sortie(avant)
    const apres: Demande = { ...avant, prestataireId: 'ent-2' }
    const contexte: ContexteEnvoiOs = { ...CONTEXTE, pieces: { ...PIECES, prestataireId: 'ent-2' } }
    expect(codes(controlerAvantEnvoiOs(apres, s, contexte))).toEqual(['lien_entreprise_perime'])
    // la fiche de l'ancienne entreprise ne répond pas pour la nouvelle
    expect(codes(controlerAvantEnvoiOs(apres, s, { ...contexte, lienCabinetEntreprise: surFiche(AUCUN, 'ent-1') }))).toEqual(['lien_entreprise_perime'])
    // la fiche de la nouvelle entreprise, sans déclaration : le blocage reste
    expect(codes(controlerAvantEnvoiOs(apres, s, { ...contexte, lienCabinetEntreprise: surFiche(undefined, 'ent-2') }))).toEqual(['lien_entreprise_perime'])
    // la fiche de la nouvelle entreprise répond : la demande la reprend
    expect(controlerAvantEnvoiOs(apres, s, { ...contexte, lienCabinetEntreprise: surFiche(AUCUN, 'ent-2') })).toEqual([])
    expect(lienEntreprise(apres, s, surFiche(DECLARE, 'ent-2'))).toBe(true)
  })

  it('« lié » saisi sur l’OS, « aucun » sur la fiche : par prudence la convention reste liée, et l’écart est signalé', () => {
    const d = demande()
    const options = { lienCabinetEntreprise: surFiche(AUCUN) }
    const s = sortie(d, { entrepriseLiee: true }, options)
    expect(s.motifsVisa).toEqual(['convention_liee'])
    expect(lienEntreprise(d, s, surFiche(AUCUN))).toBe(true)
    const visee = donnerVisa(demanderVisa(s, d, DEMANDE_GESTION), d, VISA_DIRECTION)
    const anomalies = controlerAvantEnvoiOs(d, visee, { ...CONTEXTE, ...options })
    expect(anomalies.map((a) => [a.code, a.gravite])).toEqual([
      ['lien_entreprise_contredit_fiche', 'alerte'],
      ['convention_liee_non_autorisee', 'bloquant'],
    ])
    expect(anomalies[0].message).toMatch(/fiche.*aucun.*15\/09\/2026/)
    // la réponse de l'OS effacée, la fiche est reprise : plus de convention liée ni d'écart (le visa déjà exigé reste à demander)
    const effacee = modifierSortieOs(s, d, { entrepriseLiee: null })
    expect(lienEntreprise(d, effacee, surFiche(AUCUN))).toBe(false)
    expect(codes(motifsVisa(d, effacee, options))).toEqual([])
    expect(codes(controlerAvantEnvoiOs(d, effacee, { ...CONTEXTE, ...options }))).toEqual(['visa_manquant'])
  })

  it('une demande de devis ne conclut aucun marché : le lien de la fiche ne déclenche rien', () => {
    const devis = demande({ numero: '12.3.9' }, DEVIS)
    expect(sortie(devis, { entrepriseLiee: null }, { lienCabinetEntreprise: surFiche(DECLARE) }).visa).toBe('Sortie libre')
  })

  it('en-têtes : la décision F80 remplace la question du lien sur la fiche', () => {
    const { questions, decisions, texte } = enTeteEnvoi()
    expect(decisions).toContain('Décision du 30/11/2026 (questions produit, F80) :')
    expect(decisions).toContain('« lien avec le cabinet ou ses collaborateurs »')
    expect(decisions).toContain('alerte tant que le lien est inconnu, blocage si l\'entreprise a changé depuis la réponse')
    expect(questions).not.toContain('la fiche entreprise portera-t-elle le lien')
    expect(texte).toContain('lienCabinetEntreprise')
    const fiche = enTeteDuModule('fiche-entreprise').texte
    expect(fiche).toContain('Décision du 30/11/2026 (questions produit, F80) :')
    expect(fiche).toContain('D. 1967 art. 39')
  })
})

describe('F78 — en-tête de envoi-ordre-service.ts', () => {
  it('la décision remplace la question du visa de gestion ; la question des courriers reste ouverte', () => {
    const { texte, questions, decisions } = enTeteEnvoi()
    expect(decisions).toContain('Décision du 30/11/2026 (questions produit, F78) :')
    for (const attendu of ['quatre cas', 'exécution forcée', 'D. 1967 art. 39', 'Direction par défaut, ou Juridique au choix du cabinet', 'Ni le rédacteur ni le signataire'])
      expect(decisions, attendu).toContain(attendu)
    expect(questions).not.toContain('quand un visa de gestion est-il nécessaire')
    expect(questions).not.toContain('le rédacteur ou le signataire peut-il viser')
    expect(questions).toContain('courriers (même circuit, décision 4) : quels motifs déclenchent leur visa')
    expect(texte).toContain('D. 1967 art. 39, version en vigueur depuis le 04/07/2020, relu sur Légifrance le 02/12/2026')
  })
})

// ─── Règlements (F85, F86) ────────────────────────────────────────────────────────────────────

const saisieReglement = (surcharge: Partial<SaisieReglementFournisseur> = {}): SaisieReglementFournisseur => ({
  id: 'r-1',
  coproprieteId: 'copro-tilleuls',
  mandatId: 'm-1',
  banqueId: 'b-courant',
  contrepartie512: 'TILL.51200.00001.0',
  beneficiaire: { type: 'fournisseur', prestataireId: 'p-plomberie', auxiliaire401: 'F0012' },
  factureId: 'f-1',
  echeance: '2026-10-31',
  libelle: 'Facture F-118 plomberie',
  montantCentimes: 120_000,
  mode: 'Chèque',
  ...surcharge,
})

const reglement = (surcharge: Partial<SaisieReglementFournisseur> = {}) => creerReglementFournisseur(saisieReglement(surcharge), { segmentSyndicat: 'TILL' })

const enTeteReglements = () => {
  const { texte } = enTeteDuModule('reglements-fournisseurs')
  return { texte, questions: texte.slice(texte.indexOf('🔴 Non établi')) }
}

describe('F85 — historique daté des mandataires communs d’une indivision', () => {
  const indivisaire = (identiteId: string, surcharge: Partial<Position> = {}): Position => ({
    id: `pos-${identiteId}`,
    identiteId,
    lotId: 'lot-14',
    compteId: 'cpt-14',
    qualite: 'Indivisaire',
    part: { numerateur: 1, denominateur: 2 },
    statut: 'En place',
    dateEntree: '2020-01-15',
    dateSortie: null,
    ...surcharge,
  })
  const POSITIONS = [indivisaire('id-7'), indivisaire('id-8')]
  /** id-7 du 10/01/2026 au 30/06/2026 (accord des indivisaires), puis id-8 depuis le 01/07/2026 (ordonnance du juge). */
  const PREMIER: MandataireCommunDate = { identiteId: 'id-7', origine: 'accord_indivisaires', debut: '2026-01-10', fin: '2026-06-30', documentId: 'doc-accord' }
  const SECOND: MandataireCommunDate = { identiteId: 'id-8', origine: 'ordonnance_juge', debut: '2026-07-01', fin: null, documentId: 'doc-ordonnance' }
  const compte = (surcharge: Partial<CompteCoproprietaire> = {}): CompteCoproprietaire =>
    creerCompteCoproprietaire({ id: 'cpt-14', coproprieteId: 'copro-tilleuls', serie: '14', libelle: 'Indivision du lot 14 (fictive)', ...surcharge })
  const DATE = compte({ mandatairesCommuns: [PREMIER, SECOND] })
  const versIndivisaire = (identiteId: string): BeneficiaireReglement => ({ type: 'indivisaire', compteCoproprietaireId: 'cpt-14', serie450: '00014', identiteId })
  const a7 = reglement({ beneficiaire: versIndivisaire('id-7'), factureId: null })
  const a8 = reglement({ id: 'r-2', beneficiaire: versIndivisaire('id-8'), factureId: null })
  const controle = (r: typeof a7, dateReglement: string, comptes = [DATE]) => controlerBeneficiaireIndivisaire(r, POSITIONS, dateReglement, comptes)
  const codesLe = (r: typeof a7, dateReglement: string, comptes = [DATE]) => controle(r, dateReglement, comptes).map((a) => a.code)

  it('le compte garde la liste de ses mandataires communs : début, origine, fin et pièce de chacun', () => {
    expect(DATE.mandatairesCommuns).toEqual([PREMIER, SECOND])
    expect(compte().mandatairesCommuns).toBeUndefined()
  })

  it('règlement avant le début du premier mandataire : refusé, personne n’est en place à cette date', () => {
    const anomalies = controle(a7, '2026-01-09')
    expect(anomalies).toEqual([expect.objectContaining({ code: 'indivisaire_sans_mandataire_commun', fondement: 'L. 1965 art. 23, al. 2' })])
    expect(anomalies[0].message).toMatch(/aucun mandataire commun en place le 2026-01-09/)
    expect(anomalies[0].message).toContain('Décision du 30/11/2026 (questions produit, F85)')
  })

  it('règlement pendant le mandat : admis, du premier au dernier jour', () => {
    for (const date of ['2026-01-10', '2026-03-15', '2026-06-30']) expect(codesLe(a7, date), date).toEqual([])
  })

  it('règlement après la fin : refusé pour l’ancien mandataire, le mandataire en place à cette date est nommé', () => {
    const anomalies = controle(a7, '2026-07-01')
    expect(anomalies.map((a) => a.code)).toEqual(['indivisaire_non_mandataire_commun'])
    expect(anomalies[0].message).toMatch(/mandataire commun en place le 2026-07-01 : id-8, depuis le 2026-07-01/)
  })

  it('deux mandataires successifs : chacun reçoit les règlements de sa période, et d’elle seule', () => {
    expect(codesLe(a8, '2026-10-29')).toEqual([])
    expect(codesLe(a8, '2026-07-01')).toEqual([])
    expect(codesLe(a8, '2026-03-15')).toEqual(['indivisaire_non_mandataire_commun'])
    expect(controle(a8, '2026-03-15')[0].message).toMatch(/id-7, depuis le 2026-01-10/)
  })

  it('on lit le mandataire en place à la date du règlement, et non à la date du contrôle : un ancien paiement régulier le reste', () => {
    // contrôlé après le changement de mandataire, le règlement du 15/03/2026 fait à l'ancien mandataire reste régulier
    expect(mandataireCommunA(DATE, '2026-10-29')?.identiteId).toBe('id-8')
    expect(codesLe(a7, '2026-03-15')).toEqual([])
    expect(codesLe(a7, '2026-10-29')).toEqual(['indivisaire_non_mandataire_commun'])
  })

  it('mandataireCommunA : la période en place à la date ; personne entre deux périodes ; au jour du changement, la désignation la plus récente', () => {
    expect(mandataireCommunA(DATE, '2026-03-15')).toEqual({ identiteId: 'id-7', periode: PREMIER, sansDates: false })
    expect(mandataireCommunA(DATE, '2026-07-01')).toEqual({ identiteId: 'id-8', periode: SECOND, sansDates: false })
    expect(mandataireCommunA(DATE, '2025-12-31')).toBeNull()
    const avecTrou = compte({ mandatairesCommuns: [PREMIER, { ...SECOND, debut: '2026-09-01' }] })
    expect(mandataireCommunA(avecTrou, '2026-08-01')).toBeNull()
    const memeJour = compte({ mandatairesCommuns: [PREMIER, { ...SECOND, debut: '2026-06-30' }] })
    expect(mandataireCommunA(memeJour, '2026-06-30')?.identiteId).toBe('id-8')
    expect(mandataireCommunA(memeJour, '2026-06-29')?.identiteId).toBe('id-7')
  })

  it('compte déjà enregistré avec l’ancien champ unique : lu comme un mandataire sans dates, en place à toute date, et signalé', () => {
    const ancien = compte({ mandataireCommunId: ' id-7 ' })
    for (const date of ['2020-01-01', '2026-03-15', '2030-12-31'])
      expect(mandataireCommunA(ancien, date)).toEqual({ identiteId: 'id-7', periode: null, sansDates: true })
    expect(codesLe(a7, '2026-10-29', [ancien])).toEqual([])
    expect(codesLe(a8, '2026-10-29', [ancien])).toEqual(['indivisaire_non_mandataire_commun'])
    expect(mandataireCommunA(compte(), '2026-10-29')).toBeNull()
    expect(mandataireCommunA(compte({ mandatairesCommuns: [] }), '2026-10-29')).toBeNull()
    expect(mandataireCommunA(compte({ mandataireCommunId: 'id-7', mandatairesCommuns: [] }), '2026-10-29')?.sansDates).toBe(true)
  })

  it('mandataire lu sans date de début : alerte non bloquante « à dater », en plus du contrôle, qui ne change pas', () => {
    const ancien = compte({ mandataireCommunId: 'id-7' })
    expect(codesLe(a7, '2026-10-29', [ancien])).toEqual([])
    const alertes = alertesMandataireCommun(a7, '2026-10-29', [ancien])
    expect(alertes.map((a) => [a.code, a.gravite, a.fondement])).toEqual([['mandataire_commun_non_date', 'alerte', null]])
    expect(alertes[0].message).toMatch(/id-7.*cpt-14.*ancien champ unique.*date de début/)
    expect(alertes[0].message).toContain('Décision du 30/11/2026 (questions produit, F85)')
    // mandataire repris dans la liste sans date de début : même alerte, tant qu'il est en place
    const repris: MandataireCommunDate = { identiteId: 'id-7', origine: null, debut: null, fin: '2026-06-30', documentId: null }
    const avecRepris = compte({ mandatairesCommuns: [repris, SECOND] })
    expect(alertesMandataireCommun(a7, '2026-03-15', [avecRepris]).map((a) => a.code)).toEqual(['mandataire_commun_non_date'])
    expect(alertesMandataireCommun(a7, '2026-03-15', [avecRepris])[0].message).toMatch(/reprise sans date de début/)
    expect(alertesMandataireCommun(a8, '2026-10-29', [avecRepris])).toEqual([])
    // liste datée, personne en place, ou règlement à un fournisseur : rien à signaler
    expect(alertesMandataireCommun(a7, '2026-03-15', [DATE])).toEqual([])
    expect(alertesMandataireCommun(a7, '2025-12-31', [DATE])).toEqual([])
    expect(alertesMandataireCommun(a7, '2026-10-29', [compte()])).toEqual([])
    expect(alertesMandataireCommun(reglement(), '2026-10-29', [])).toEqual([])
    // remboursement à un copropriétaire d'un compte en indivision : même lecture
    const rembourse = reglement({ beneficiaire: { type: 'coproprietaire', compteCoproprietaireId: 'cpt-14', serie450: '00014', identiteIds: ['id-7'] }, factureId: null })
    expect(alertesMandataireCommun(rembourse, '2026-10-29', [ancien]).map((a) => a.code)).toEqual(['mandataire_commun_non_date'])
    expect(() => alertesMandataireCommun(a7, '2026-10-29', [])).toThrow(/compte débité cpt-14 non fourni/)
    expect(() => alertesMandataireCommun(a7, '29/10/2026', [ancien])).toThrow(/AAAA-MM-JJ/)
    const { texte } = enTeteReglements()
    expect(texte).toContain('alerte non bloquante mandataire_commun_non_date')
  })

  it('la liste datée, dès qu’elle existe, prévaut sur l’ancien champ ; un mandataire repris sans date de début vaut jusqu’à sa fin', () => {
    const lesDeux = compte({ mandataireCommunId: 'id-7', mandatairesCommuns: [SECOND] })
    expect(mandataireCommunA(lesDeux, '2026-10-29')?.identiteId).toBe('id-8')
    expect(mandataireCommunA(lesDeux, '2026-03-15')).toBeNull()
    const repris: MandataireCommunDate = { identiteId: 'id-7', origine: null, debut: null, fin: '2026-06-30', documentId: null }
    const avecRepris = compte({ mandatairesCommuns: [repris, SECOND] })
    expect(mandataireCommunA(avecRepris, '2021-05-05')).toEqual({ identiteId: 'id-7', periode: repris, sansDates: true })
    expect(mandataireCommunA(avecRepris, '2026-10-29')?.identiteId).toBe('id-8')
    expect(codesLe(a7, '2021-05-05', [avecRepris])).toEqual([])
  })

  it('liste incohérente refusée : identité vide, date invalide, fin avant le début, deux mandataires qui commencent le même jour', () => {
    const lire = (liste: MandataireCommunDate[]) => () => mandataireCommunA(compte({ mandatairesCommuns: liste }), '2026-03-15')
    expect(lire([{ ...PREMIER, identiteId: ' ' }])).toThrow(/identité/)
    expect(lire([{ ...PREMIER, debut: '10/01/2026' }])).toThrow(/AAAA-MM-JJ/)
    expect(lire([{ ...PREMIER, fin: '2026-01-09' }])).toThrow(/fin .* antérieure au début/)
    expect(lire([PREMIER, { ...SECOND, debut: '2026-01-10' }])).toThrow(/même jour/)
    expect(() => mandataireCommunA(DATE, '15/03/2026')).toThrow(/AAAA-MM-JJ/)
  })

  it('remboursement d’un compte en indivision (bénéficiaire « copropriétaire ») : le mandataire en place à la date du règlement', () => {
    const rembourse = (identiteId: string) =>
      reglement({ beneficiaire: { type: 'coproprietaire', compteCoproprietaireId: 'cpt-14', serie450: '00014', identiteIds: [identiteId] }, factureId: null })
    const codesCompte = (identiteId: string, date: string) => controlerBeneficiaireCompte(rembourse(identiteId), POSITIONS, date, [DATE]).map((a) => a.code)
    expect(codesCompte('id-7', '2026-03-15')).toEqual([])
    expect(codesCompte('id-7', '2026-10-29')).toEqual(['paiement_indivision_hors_mandataire'])
    expect(codesCompte('id-8', '2026-10-29')).toEqual([])
    expect(codesCompte('id-8', '2026-03-15')).toEqual(['paiement_indivision_hors_mandataire'])
  })

  it('les deux refus liés à la position restent (gravité non tranchée) ; daté, le message cite la désignation au lieu de « non datée »', () => {
    const sorti = [indivisaire('id-7'), indivisaire('id-8', { dateSortie: '2026-08-31' })]
    const anomalies = controlerBeneficiaireIndivisaire(a8, sorti, '2026-10-29', [DATE])
    expect(anomalies.map((a) => a.code)).toEqual(['mandataire_commun_position_sortie'])
    expect(anomalies[0].message).toMatch(/désignation du 2026-07-01/)
    expect(anomalies[0].message).not.toMatch(/n'est pas datée/)
    expect(anomalies[0].message).toMatch(/vérifier que la désignation vaut encore/)
    expect(controlerBeneficiaireIndivisaire(a8, [], '2026-10-29', [DATE]).map((a) => a.code)).toEqual(['indivision_sans_indivisaire_en_place'])
  })

  it('en-tête de reglements-fournisseurs.ts : la décision F85 ferme la question de l’historique ; la gravité des deux refus reste ouverte', () => {
    const { texte, questions } = enTeteReglements()
    expect(texte).toContain('Décision du 30/11/2026 (questions produit, F85) :')
    expect(texte).toContain('à la date du règlement, et non à la date du contrôle')
    for (const attendu of ['C. civ. art. 1342-2', 'C. civ. art. 815-3', 'L. 1965 art. 23, al. 2', 'relus sur Légifrance le 02/12/2026']) expect(texte, attendu).toContain(attendu)
    expect(questions).not.toContain('sans historique des mandataires successifs')
    expect(questions).toMatch(/gravité de ces deux refus \(bloquants par prudence\) à confirmer par le référent métier/)
  })
})

describe('F86 — un seul objet « règlement », avec un champ « objet » : facture fournisseur ou remboursement de solde', () => {
  const IBAN = 'FR76 3000 6000 0112 3456 7890 189'
  const COPROPRIETAIRE: BeneficiaireReglement = { type: 'coproprietaire', compteCoproprietaireId: 'cpt-12', serie450: '00012', identiteIds: ['id-1'] }
  const remboursement = (surcharge: Partial<SaisieReglementFournisseur> = {}) =>
    reglement({ id: 'r-solde', beneficiaire: COPROPRIETAIRE, factureId: null, libelle: 'Remboursement du solde du compte 12', montantCentimes: 4_500, ...surcharge })

  it('le champ « objet » a deux valeurs, écrites à la création selon le bénéficiaire', () => {
    expect([...OBJETS_REGLEMENT]).toEqual(['facture_fournisseur', 'remboursement_solde'])
    expect(LIBELLES_OBJET_REGLEMENT).toEqual({ facture_fournisseur: 'facture fournisseur', remboursement_solde: 'remboursement de solde' })
    expect(reglement().objet).toBe('facture_fournisseur')
    expect(remboursement().objet).toBe('remboursement_solde')
    const aUnIndivisaire = remboursement({ beneficiaire: { type: 'indivisaire', compteCoproprietaireId: 'cpt-14', serie450: '00014', identiteId: 'id-7' } })
    expect(aUnIndivisaire.objet).toBe('remboursement_solde')
    // la rémunération du cabinet (F87) et l'acompte sur commande (F88) suivent le circuit des factures
    const remuneration = reglement({ beneficiaire: { type: 'administrateur_provisoire', cabinetId: 'cab-1', auxiliaire401: 'C0001', base: { nature: 'droit_fixe' } } })
    expect(remuneration.objet).toBe('facture_fournisseur')
    const acompte = reglement({ factureId: null, acompteSurCommande: { reference: 'OS 12.3.456', montantPrevuCentimes: 50_000 } })
    expect(acompte.objet).toBe('facture_fournisseur')
  })

  it('objet saisi : il doit correspondre au bénéficiaire, sinon le règlement est refusé', () => {
    expect(reglement({ objet: 'facture_fournisseur' }).objet).toBe('facture_fournisseur')
    expect(remboursement({ objet: 'remboursement_solde' }).objet).toBe('remboursement_solde')
    expect(() => reglement({ objet: 'remboursement_solde' })).toThrow(/Objet du règlement/)
    expect(() => remboursement({ objet: 'facture_fournisseur' })).toThrow(/Objet du règlement/)
    expect(() => reglement({ objet: 'avoir' as never })).toThrow(/Objet du règlement inconnu/)
  })

  it('règlement déjà enregistré, sans le champ : l’objet se déduit du bénéficiaire', () => {
    const sansChamp = (r: ReglementFournisseur): ReglementFournisseur => {
      const copie = { ...r }
      delete copie.objet
      return copie
    }
    const ancienneFacture = sansChamp(reglement())
    const ancienSolde = sansChamp(remboursement())
    expect('objet' in ancienneFacture).toBe(false)
    expect(objetDuReglement(ancienneFacture)).toBe('facture_fournisseur')
    expect(objetDuReglement(ancienSolde)).toBe('remboursement_solde')
    expect(objetDuReglement(reglement())).toBe('facture_fournisseur')
    // un objet qui contredit le bénéficiaire (repris d'ailleurs) n'est jamais lu en silence
    expect(() => objetDuReglement({ ...ancienSolde, objet: 'facture_fournisseur' })).toThrow(/Objet du règlement/)
  })

  it('le remboursement débite le compte 450 du copropriétaire, sans facture ni contrat', () => {
    const [debit, credit] = mouvementsReglement(remboursement())
    expect(debit).toEqual({ compte: 'TILL.45000.00012.0', sens: 'debit', montantCentimes: 4_500, liens: { compteCoproprietaireId: 'cpt-12' } })
    expect(credit).toEqual({ compte: 'TILL.51200.00001.0', sens: 'credit', montantCentimes: 4_500 })
    expect(() => remboursement({ factureId: 'f-1' })).toThrow(/aucune facture/)
    expect(() => remboursement({ contratId: 'ctr-1' })).toThrow(/aucun contrat/)
  })

  it('mêmes statuts et mêmes ordres de virement : Demandé → À régler → Enregistré, dans un ordre émis', () => {
    expect([...STATUTS_REGLEMENT_FOURNISSEUR]).toEqual(['Demandé', 'À régler', 'Enregistré', 'Rapproché', 'Annulé'])
    const demande = remboursement({ mode: 'Virement', iban: IBAN })
    expect(demande.statut).toBe('Demandé')
    const ordre = creerOrdreVirement({
      id: 'o-1',
      numero: 'OV-1',
      date: '2026-10-28',
      coproprieteId: 'copro-tilleuls',
      banqueId: 'b-courant',
      traitementId: 't-soldes-1',
      lignes: [{ reglementId: 'r-solde', beneficiaire: 'Copropriétaire du compte 12 (fictif)', iban: IBAN, bic: null, montantCentimes: 4_500, libelle: 'Remboursement solde' }],
    })
    const [aRegler] = mettreDansOrdre([demande], ordre)
    expect(aRegler).toMatchObject({ statut: 'À régler', ordreId: 'o-1', objet: 'remboursement_solde' })
    const [enregistre] = enregistrerOrdreEmis([aRegler], emettreOrdre(ordre, '2026-10-29'))
    expect(enregistre.statut).toBe('Enregistré')
    const { traitement, reglements } = traitementReglements([enregistre], { id: 't-soldes-1', date: '2026-10-29', ordre: emettreOrdre(ordre, '2026-10-29') })
    expect(traitement.famille).toBe('Règlement de soldes de compte')
    expect(reglements[0].impute).toBe(true)
  })

  it('un ordre, comme un traitement, ne mêle jamais les deux objets', () => {
    const facture: ReglementFournisseur = changerStatutReglementFournisseur(reglement({ mode: 'Prélèvement' }), 'Enregistré')
    const solde = changerStatutReglementFournisseur(remboursement({ mode: 'Prélèvement' }), 'Enregistré')
    expect(() => traitementReglements([facture, solde], { id: 't', date: '2026-10-29' })).toThrow(/mêler/)
    expect(traitementReglements([facture], { id: 't', date: '2026-10-29' }).traitement.famille).toBe('Règlement de factures')
  })

  it('en-tête de reglements-fournisseurs.ts : la décision F86 ferme la question du remboursement de solde', () => {
    const { texte, questions } = enTeteReglements()
    expect(texte).toContain('Décision du 30/11/2026 (questions produit, F86) :')
    expect(texte).toContain('un seul objet « règlement », avec un champ « objet » : facture fournisseur, ou remboursement de solde')
    expect(texte).toContain('arrêté du 14 mars 2005, art. 10')
    // art. 10 relu : il dit ce que le compte 450 enregistre, pas l'écriture du remboursement, dont le sens est déduit
    expect(texte).toContain('arrêté du 14 mars 2005, art. 10, version en vigueur depuis le 01/01/2017, relu sur Légifrance le 02/12/2026')
    expect(texte).toContain("l'article ne décrit pas l'écriture du remboursement")
    expect(questions).not.toContain('remboursement de solde (copropriétaire, indivisaire) dans ce même objet, ou dans un objet frère')
  })
})
