import { describe, expect, it } from 'vitest'
import { creerDemande, modeleDeNature, type Demande, type ModeleDemande, type SaisieDemande } from '@/lib/administrateur-judiciaire/domain/demandes'
import {
  REGLES_VISA_PAR_DEFAUT,
  ROLES_VISEURS_ADMIS,
  controlerAvantEnvoiOs,
  creerSortieOs,
  demanderVisa,
  donnerVisa,
  modifierSortieOs,
  motifsVisa,
  refuserVisa,
  revoirVisa,
  type ContexteEnvoiOs,
  type OptionsMotifsVisa,
  type ReglesVisaOs,
  type SaisieEvenementVisa,
  type SaisieSortieOs,
  type SortieOrdreService,
} from '@/lib/administrateur-judiciaire/domain/envoi-ordre-service'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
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

describe('F78 — visa interne exigé dans quatre cas', () => {
  it('(1) un seuil de l’art. 21 voté est atteint : visa nécessaire (déjà codé)', () => {
    const seuil = {
      id: 'dec-seuil',
      coproprieteId: 'copro-1',
      type: 'seuil_consultation_cs' as const,
      date: '2026-04-01',
      source: { origine: 'assemblee' as const, agId: 'ag-1', resolutionId: 'res-1' },
      exerciceId: null,
      montantCentimes: 100_000,
      autorisee: null,
      delegataire: null,
      objet: null,
      autoriseDepenses: null,
      dureeMois: null,
      prendEffetLe: null,
      terme: null,
      designesIds: [],
    }
    expect(sortie(demande(), {}, { decisionsAgEnVigueur: [seuil] }).motifsVisa).toEqual(['consultation_conseil_syndical'])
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
