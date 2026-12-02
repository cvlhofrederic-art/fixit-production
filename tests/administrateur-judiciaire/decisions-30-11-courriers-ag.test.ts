import { describe, expect, it } from 'vitest'
import { MODES_NOTIFICATION, preparerCourrier, proposerModeNotification } from '@/lib/administrateur-judiciaire/domain/courriers'
import {
  OBJETS_DESIGNATION_CS,
  avertissementsObjetDesignationCs,
  creerDecisionAnnuelle,
  decisionsEnVigueur,
  echeancesMandatsEtDelegations,
  type DecisionAnnuelle,
  type SaisieDecisionAnnuelle,
} from '@/lib/administrateur-judiciaire/domain/decisions-annuelles-ag'
import {
  LIBELLE_ENVOI_ABANDONNE,
  STATUTS_NOTIFICATION_ELECTRONIQUE,
  abandonnerEnvoi,
  changerStatutEnvoi,
  creerEnvoiNotificationElectronique,
  creerEnvoiSignatureElectronique,
  estEnvoiAbandonne,
  lireNotificationElectronique,
  proposerPvSigne,
  transitionsPermises,
  type EnvoiNotificationElectronique,
  type EnvoiSignatureElectronique,
  type SignatairePv,
} from '@/lib/administrateur-judiciaire/domain/envois-electroniques'
import {
  QUALITES_POSITION,
  TOUS_LES_SYNDICATS,
  adresseDeNotification,
  adressePourCourrierSimple,
  controlerAdresseDeCourrierSimple,
  controlerAdresseDeNotification,
  controlerAdresses,
  controlerDroitsLot,
  creerAdresseDatee,
  creerIdentite,
  creerPosition,
  estQualiteCopropriete,
  participationsIdentite,
  syndicatsDUneAdresseSaisie,
  type AdresseDatee,
} from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { creerDemandeVoiePostale, voieDeNotification } from '@/lib/administrateur-judiciaire/domain/voie-notification'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (questions produit, sections C.2 et C.3 : courriers, envois électroniques, identités,
 * assemblées). Domaine sans écran, données fictives. Textes relus sur Légifrance le 02/12/2026 : D. 1967 art. 17, 19, 64,
 * 64-1, 64-5 et 65 ; L. 1965 art. 21, 23, 25-1, 26-1, 42 et 42-1.
 */

// ─── F8 — signature terminée : jamais de « PV signé » automatique ────────────────────────────────────────────────

/** AG fictive tenue le 12/11/2026 ; son procès-verbal est le courrier PV-1. */
const AG = { id: 'ag-1', date: '2026-11-12', pvCourrierId: 'PV-1' } as const

/** Horodatage au fuseau de Paris (heure d'hiver). */
const aParis = (jour: string, heure = '10:00') => `${jour}T${heure}:00+01:00`

function signatureDuPv(statuts: string[], surcharge: Partial<Parameters<typeof creerEnvoiSignatureElectronique>[0]> = {}): EnvoiSignatureElectronique {
  const envoi = creerEnvoiSignatureElectronique({ id: 'S1', courrierId: 'PV-1', horodatage: aParis('2026-11-12', '18:00'), ...surcharge })
  return statuts.reduce((e, statut, i) => changerStatutEnvoi(e, { statut, horodatage: aParis('2026-11-12', `19:${String(i).padStart(2, '0')}`) }), envoi)
}

const signataires = (dernierJour: string, surcharge: Partial<Record<'president' | 'secretaire' | 'scrutateur', string | null>> = {}): SignatairePv[] => [
  { role: 'president_de_seance', identiteId: 'ID-1', signeLe: 'president' in surcharge ? (surcharge.president ?? null) : aParis('2026-11-12', '19:00') },
  { role: 'secretaire', identiteId: 'ID-2', signeLe: 'secretaire' in surcharge ? (surcharge.secretaire ?? null) : aParis('2026-11-12', '19:05') },
  { role: 'scrutateur', identiteId: 'ID-3', signeLe: 'scrutateur' in surcharge ? (surcharge.scrutateur ?? null) : aParis(dernierJour) },
]

const SIGNE = ['En cours', 'Signé']

describe('F8 — proposerPvSigne : une proposition à confirmer, jamais un statut écrit', () => {
  it('document signé rattaché au PV, tous les signataires prévus ont signé : « PV signé » proposé à la date de la dernière signature', () => {
    const envoi = signatureDuPv(SIGNE, { niveauSignature: 'avancee' })
    const proposition = proposerPvSigne(envoi, AG, signataires('2026-11-14'))
    expect(proposition).toMatchObject({
      etat: 'proposee',
      agId: 'ag-1',
      statut: 'PV signé',
      dateEffet: '2026-11-14',
      aConfirmer: true,
      niveauSignature: 'avancee',
      avertissements: [],
    })
    if (proposition.etat !== 'proposee') throw new Error('proposition attendue')
    // le niveau de signature s'affiche à côté (J67, R16)
    expect(proposition.valeurProbante.valeur).toBe('recevable_a_prouver')
    expect(proposition.justification).toMatch(/à confirmer par un collaborateur/)
    expect(proposition.justification).toMatch(/D\. 1967 art\. 17, al\. 1/)
    // rien n'est écrit : l'envoi reçu n'est pas modifié et ne porte aucun statut d'assemblée
    expect(envoi.statut).toBe('Signé')
    expect(Object.keys(envoi)).not.toContain('statutAssemblee')
  })

  it('« Stocké, signé » ouvre la même proposition ; niveau absent : « inconnu », affiché tel quel', () => {
    const proposition = proposerPvSigne(signatureDuPv([...SIGNE, 'Stocké, signé']), AG, signataires('2026-11-12', { scrutateur: aParis('2026-11-12', '19:10') }))
    expect(proposition).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-12', niveauSignature: 'inconnu' })
  })

  it('bornes : veille de l’AG refusée ; jour de l’AG et 8e jour sans avertissement ; 9e jour averti, sans blocage', () => {
    const veille = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-11', { president: aParis('2026-11-11', '09:00'), secretaire: aParis('2026-11-11', '09:05') }))
    expect(veille.etat).toBe('aucune')
    if (veille.etat !== 'aucune') throw new Error('refus attendu')
    expect(veille.motifs.map((m) => m.code)).toEqual(['date_avant_assemblee'])
    expect(veille.motifs[0].message).toMatch(/11\/11\/2026.*avant la tenue de l'assemblée \(12\/11\/2026\)/)

    expect(proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-12'))).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-12', avertissements: [] })
    expect(proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-20'))).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-20', avertissements: [] })

    const neuvieme = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-21'))
    expect(neuvieme).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-21' })
    if (neuvieme.etat !== 'proposee') throw new Error('proposition attendue')
    expect(neuvieme.avertissements).toHaveLength(1)
    expect(neuvieme.avertissements[0]).toMatch(/21\/11\/2026.*huit jours suivant la tenue de l'assemblée \(jusqu'au 20\/11\/2026\).*D\. 1967 art\. 17, al\. 1/)
  })

  it('la date est le jour, à Paris, de la dernière signature lue dans l’historique', () => {
    // 23:30 UTC le 13/11 : déjà le 14/11 à Paris
    const proposition = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-13', { scrutateur: '2026-11-13T23:30:00Z' }))
    expect(proposition).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-14' })
  })

  it('« À relever » ne suffit pas, ni une signature en cours', () => {
    for (const statuts of [['En cours', 'À relever'], ['En cours'], []]) {
      const proposition = proposerPvSigne(signatureDuPv(statuts), AG, signataires('2026-11-13'))
      expect(proposition.etat).toBe('aucune')
      if (proposition.etat !== 'aucune') throw new Error('refus attendu')
      expect(proposition.motifs.map((m) => m.code)).toEqual(['signature_non_terminee'])
    }
    const aRelever = proposerPvSigne(signatureDuPv(['En cours', 'À relever']), AG, signataires('2026-11-13'))
    if (aRelever.etat !== 'aucune') throw new Error('refus attendu')
    expect(aRelever.motifs[0].message).toMatch(/« À relever » ne suffit pas/)
  })

  it('signataire manquant : pas de proposition (président de séance, secrétaire, scrutateurs prévus)', () => {
    const sansSignatureDuScrutateur = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-13', { scrutateur: null }))
    expect(sansSignatureDuScrutateur.etat).toBe('aucune')
    if (sansSignatureDuScrutateur.etat !== 'aucune') throw new Error('refus attendu')
    expect(sansSignatureDuScrutateur.motifs.map((m) => m.code)).toEqual(['signature_manquante'])
    expect(sansSignatureDuScrutateur.motifs[0].message).toMatch(/scrutateur \(identité ID-3\)/)

    const sansSecretaire = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-13').filter((s) => s.role !== 'secretaire'))
    if (sansSecretaire.etat !== 'aucune') throw new Error('refus attendu')
    expect(sansSecretaire.motifs.map((m) => m.code)).toEqual(['signataire_non_prevu'])
    expect(sansSecretaire.motifs[0].message).toMatch(/secrétaire/)

    // sans scrutateur prévu (l'assemblée n'en a pas désigné) : le président et le secrétaire suffisent
    const sansScrutateur = proposerPvSigne(signatureDuPv(SIGNE), AG, signataires('2026-11-13').filter((s) => s.role !== 'scrutateur'))
    expect(sansScrutateur).toMatchObject({ etat: 'proposee', dateEffet: '2026-11-12' })
  })

  it('document signé non rattaché au procès-verbal de cette assemblée : pas de proposition', () => {
    for (const ag of [{ ...AG, pvCourrierId: 'PV-2' }, { ...AG, pvCourrierId: null }]) {
      const proposition = proposerPvSigne(signatureDuPv(SIGNE), ag, signataires('2026-11-13'))
      expect(proposition.etat).toBe('aucune')
      if (proposition.etat !== 'aucune') throw new Error('refus attendu')
      expect(proposition.motifs.map((m) => m.code)).toEqual(['document_non_rattache'])
    }
  })

  it('les motifs se cumulent ; le niveau de signature reste affiché sans proposition', () => {
    const proposition = proposerPvSigne(signatureDuPv(['En cours'], { niveauSignature: 'qualifiee' }), { ...AG, pvCourrierId: null }, [])
    expect(proposition).toMatchObject({ etat: 'aucune', niveauSignature: 'qualifiee' })
    if (proposition.etat !== 'aucune') throw new Error('refus attendu')
    expect(proposition.motifs.map((m) => m.code)).toEqual(['signature_non_terminee', 'document_non_rattache', 'signataire_non_prevu'])
  })

  it('données invalides : erreur (date de l’AG, horodatage d’une signature, signataire en double, rôle inconnu)', () => {
    const envoi = signatureDuPv(SIGNE)
    expect(() => proposerPvSigne(envoi, { ...AG, date: '12/11/2026' }, signataires('2026-11-13'))).toThrow(/AAAA-MM-JJ/)
    expect(() => proposerPvSigne(envoi, AG, signataires('2026-11-13', { scrutateur: '2026-11-13 10:00' }))).toThrow(/Horodatage invalide/)
    const [president] = signataires('2026-11-13')
    expect(() => proposerPvSigne(envoi, AG, [president, { ...president, role: 'secretaire' }])).toThrow(/en double/)
    expect(() => proposerPvSigne(envoi, AG, [{ ...president, role: 'syndic' as SignatairePv['role'] }])).toThrow(/Rôle/)
  })

  it('en-tête : la décision F8 remplace la marque 🔴 de la signature', () => {
    const { texte, item } = enTeteDuModule('envois-electroniques')
    expect(texte).not.toContain('🔴 Signature électronique et procès-verbal')
    const f8 = item('- Décision du 30/11/2026 (questions produit, F8)')
    expect(f8).toMatch(/ne pose jamais seul le statut d'AG « PV signé »/)
    expect(f8).toMatch(/proposerPvSigne/)
    expect(f8).toMatch(/D\. 1967 art\. 17, al\. 1, lu sur Légifrance le 02\/12\/2026/)
    expect(f8).toMatch(/« À relever » ne suffit pas/)
  })
})

// ─── F9 — sortie « Abandonné », propre à VitFix, pour un envoi jamais parti ──────────────────────────────────────

const H = (heure: string) => `2026-11-17T${heure}:00Z`
const courrierLre = { id: 'C1', formeEnvoi: 'Email', modeNotification: 'lre', dateDepot: null } as const

const notification = (surcharge: Partial<Parameters<typeof creerEnvoiNotificationElectronique>[0]> = {}): EnvoiNotificationElectronique =>
  creerEnvoiNotificationElectronique({ id: 'E1', courrier: courrierLre, horodatage: H('08:00'), ...surcharge })

const abandon = { motif: ' Destinataire   changé avant l’envoi ', auteur: 'collab-1', horodatage: H('09:30') }

const enchainer = (envoi: EnvoiNotificationElectronique, statuts: string[]): EnvoiNotificationElectronique =>
  statuts.reduce((e, statut, i) => changerStatutEnvoi(e, { statut, horodatage: H(`09:0${i}`) }), envoi)

describe('F9 — abandonnerEnvoi : clore un envoi jamais parti, avec un motif', () => {
  it('depuis « Préparation » : l’envoi est abandonné, avec motif, auteur et date ; son statut Gestéam ne change pas', () => {
    const depart = notification()
    const abandonne = abandonnerEnvoi(depart, abandon)
    expect(abandonne.abandon).toEqual({ motif: 'Destinataire changé avant l’envoi', auteur: 'collab-1', horodatage: H('09:30') })
    expect(abandonne.statut).toBe('Préparation')
    expect(abandonne.historique).toEqual(depart.historique)
    expect(estEnvoiAbandonne(abandonne)).toBe(true)
    // l'envoi reçu n'est pas modifié
    expect(depart.abandon).toBeUndefined()
    expect(estEnvoiAbandonne(depart)).toBe(false)
  })

  it('depuis « Attente d’envoi » aussi ; refusé une fois l’envoi « En cours », parti ou final', () => {
    const attente = enchainer(notification(), ["Attente d'envoi"])
    expect(estEnvoiAbandonne(abandonnerEnvoi(attente, abandon))).toBe(true)
    const enCours = enchainer(notification(), ["Attente d'envoi", 'En cours'])
    expect(() => abandonnerEnvoi(enCours, abandon)).toThrow(
      /Abandon refusé : l'envoi E1 est au statut « En cours ».*seulement depuis « Préparation » ou « Attente d'envoi »/,
    )
    expect(() => abandonnerEnvoi(enchainer(notification(), ["Attente d'envoi", 'En cours', 'Échec']), abandon)).toThrow(/Abandon refusé/)
  })

  it('motif écrit obligatoire, auteur obligatoire, date valide et non antérieure au dernier changement', () => {
    expect(() => abandonnerEnvoi(notification(), { ...abandon, motif: '   ' })).toThrow(/motif écrit obligatoire/)
    expect(() => abandonnerEnvoi(notification(), { ...abandon, auteur: '' })).toThrow(/auteur/)
    expect(() => abandonnerEnvoi(notification(), { ...abandon, horodatage: '2026-11-17' })).toThrow(/Horodatage invalide/)
    expect(() => abandonnerEnvoi(notification(), { ...abandon, horodatage: H('07:59') })).toThrow(/antérieur au dernier changement de statut/)
    expect(() => abandonnerEnvoi(abandonnerEnvoi(notification(), abandon), abandon)).toThrow(/déjà abandonné/)
  })

  it('« Abandonné » n’est pas un statut de la liste Gestéam, ni un « Échec »', () => {
    expect(STATUTS_NOTIFICATION_ELECTRONIQUE).toEqual(['Préparation', "Attente d'envoi", 'En cours', 'Envoyé OK', 'Échec', 'Reçu', 'Reçu en erreur'])
    expect(STATUTS_NOTIFICATION_ELECTRONIQUE as readonly string[]).not.toContain(LIBELLE_ENVOI_ABANDONNE)
    const abandonne = abandonnerEnvoi(notification(), abandon)
    expect(abandonne.statut).not.toBe('Échec')
    expect(abandonne.historique.map((e) => e.statut)).toEqual(['Préparation'])
  })

  it('un envoi abandonné ne change plus de statut et n’ouvre aucune transition', () => {
    const abandonne = abandonnerEnvoi(notification(), abandon)
    expect(transitionsPermises(abandonne)).toEqual({ sansMotif: [], avecMotif: [] })
    expect(() => changerStatutEnvoi(abandonne, { statut: "Attente d'envoi", horodatage: H('10:00') })).toThrow(
      /Envoi électronique E1 : abandonné le 2026-11-17T09:30:00Z \(motif : Destinataire changé avant l’envoi\), plus aucun changement/,
    )
  })

  it('le même courrier repart après un abandon s’il n’a aucune date de dépôt ; sinon, nouveau courrier', () => {
    const abandonne = abandonnerEnvoi(notification(), abandon)
    const nouveau = notification({ id: 'E2', horodatage: H('10:00'), envoisExistants: [abandonne] })
    expect(nouveau).toMatchObject({ id: 'E2', courrierId: 'C1', statut: 'Préparation' })
    expect(() =>
      notification({ id: 'E2', horodatage: H('10:00'), courrier: { ...courrierLre, dateDepot: '2026-11-16' }, envoisExistants: [abandonne] }),
    ).toThrow(/l'envoi E1 du courrier C1 est abandonné et le courrier a une date de dépôt \(16\/11\/2026\) : pour un nouvel envoi, créer un nouveau courrier/)
    // date de dépôt non fournie par l'appelant : défaut prudent, refus
    expect(() =>
      notification({ id: 'E2', horodatage: H('10:00'), courrier: { id: 'C1', formeEnvoi: 'Email', modeNotification: 'lre' }, envoisExistants: [abandonne] }),
    ).toThrow(/date de dépôt du courrier C1 non fournie/)
    // la nouvelle tentative ne remonte pas avant l'abandon
    expect(() => notification({ id: 'E2', horodatage: H('09:29'), envoisExistants: [abandonne] })).toThrow(/antérieur à l'abandon de l'envoi E1/)
  })

  it('sans abandon, rien ne change : « Préparation » bloque toujours une nouvelle tentative ; un « Échec » impose un nouveau courrier (J58)', () => {
    expect(() => notification({ id: 'E2', envoisExistants: [notification()] })).toThrow(/encore au statut « Préparation »/)
    const echec = enchainer(notification(), ["Attente d'envoi", 'Échec'])
    expect(() => notification({ id: 'E2', horodatage: H('11:00'), envoisExistants: [echec] })).toThrow(/J58/)
  })

  it('un envoi reçu avec un abandon incohérent est refusé (statut parti, motif vide)', () => {
    const enCours = enchainer(notification(), ["Attente d'envoi", 'En cours'])
    expect(() => transitionsPermises({ ...enCours, abandon: { motif: 'x', auteur: 'collab-1', horodatage: H('09:30') } })).toThrow(
      /abandon incohérent : statut « En cours »/,
    )
    expect(() => transitionsPermises({ ...notification(), abandon: { motif: ' ', auteur: 'collab-1', horodatage: H('09:30') } })).toThrow(
      /abandon incohérent : motif/,
    )
  })

  it('la lecture d’un envoi abandonné reste celle du courrier : aucune notification, aucune alerte de plus', () => {
    const lecture = lireNotificationElectronique(abandonnerEnvoi(notification(), abandon), {
      id: 'C1',
      formeEnvoi: 'Email',
      modeNotification: 'lre',
      dateDepot: null,
      datePremierePresentation: null,
      dateAccuseReception: null,
      dateAvisElectronique: null,
    })
    expect(lecture).toMatchObject({ statut: 'Préparation', etatCourrier: 'non_envoye', alertes: [] })
  })

  it('une demande de signature ne s’abandonne pas : elle s’annule (statut « Annulé » de la console eSignature)', () => {
    const demande = creerEnvoiSignatureElectronique({ id: 'S9', courrierId: 'C1', horodatage: H('08:00') })
    expect(() => abandonnerEnvoi(demande as never, abandon)).toThrow(/pas une notification électronique/)
  })

  it('en-tête : la décision F9 remplace la question ; les transitions déduites restent une question ouverte', () => {
    const { texte, item } = enTeteDuModule('envois-electroniques')
    expect(texte).not.toMatch(/faut-il un motif, ou un abandon propre à VitFix/)
    const f9 = item('- Décision du 30/11/2026 (questions produit, F9)')
    expect(f9).toMatch(/« Abandonné » \(abandonnerEnvoi\)/)
    expect(f9).toMatch(/seulement depuis « Préparation » ou « Attente d'envoi »/)
    expect(f9).toMatch(/pas un statut de la liste Gestéam/)
    expect(f9).toMatch(/aucune date de dépôt/)
    expect(item('🔴 Questions au référent métier')).toMatch(/sont-ils ceux du prestataire retenu \?$/)
  })
})

// ─── F10 — ni écran ni table des envois électroniques tant qu'aucun prestataire n'est choisi ─────────────────────

describe('F10 — envois électroniques et signature : rien à construire avant le choix d’un prestataire', () => {
  it('en-tête : la décision F10 remplace la marque 🔴 des écrans et des tables, sans prénom', () => {
    const { texte, item } = enTeteDuModule('envois-electroniques')
    expect(texte).not.toMatch(/🔴 [^:]* : écrans \(console des envois/)
    const f10 = item('- Décision du 30/11/2026 (questions produit, F10)')
    expect(f10).toMatch(/ne rien construire \(ni écran, ni table\) tant qu'aucun prestataire n'est choisi/)
    expect(f10).toMatch(/écran en lecture seule \(liste des envois d'un courrier : statut, historique horodaté, alertes/)
    expect(f10).toMatch(/sans bouton d'envoi\), puis l'envoi ; même ordre pour la signature, avec le niveau de signature affiché/)
    expect(f10).toMatch(/référent métier/)
    // le module reste sans table : seules les deux questions ouvertes gardent leur marque
    expect(texte.slice(texte.indexOf('Non établi :')).match(/🔴/g)).toHaveLength(2)
  })
})

// ─── F12 — mode du courrier proposé d'après la voie du destinataire, puis figé ───────────────────────────────────

describe('F12 — proposerModeNotification : un choix entre trois modes, proposé d’après la voie du destinataire', () => {
  it('voie postale demandée : LRAR proposée ; les trois modes restent au choix', () => {
    const proposition = proposerModeNotification({ voie: 'postale' })
    expect(proposition.famille).toBe('postale')
    expect(proposition.modesProposes).toEqual(['lrar'])
    expect(proposition.modes).toEqual(MODES_NOTIFICATION)
    expect(proposition.motif).toMatch(/Voie postale demandée.*lettre recommandée avec avis de réception.*D\. 1967 art\. 64-1/)
  })

  it('sinon, voie électronique : LRE ou prestataire qualifié proposés (voie de principe)', () => {
    for (const voie of [{ voie: 'electronique' } as const, { voie: null }, null, undefined]) {
      const proposition = proposerModeNotification(voie)
      expect(proposition.famille).toBe('electronique')
      expect(proposition.modesProposes).toEqual(['lre', 'prestataire_qualifie'])
      expect(proposition.modes).toEqual(MODES_NOTIFICATION)
      expect(proposition.motif).toMatch(/D\. 1967 art\. 64/)
    }
  })

  it('lit le résultat de voieDeNotification (voie-notification.ts), sans le modifier', () => {
    const demande = creerDemandeVoiePostale({ identiteId: 'ID-1', recueLe: '2026-10-01', origine: 'courrier' })
    const postale = voieDeNotification({ identiteId: 'ID-1', date: '2026-11-17', demandes: [demande] })
    expect(postale.voie).toBe('postale')
    expect(proposerModeNotification(postale).modesProposes).toEqual(['lrar'])
    const electronique = voieDeNotification({ identiteId: 'ID-2', date: '2026-11-17', demandes: [demande] })
    expect(proposerModeNotification(electronique).modesProposes).toEqual(['lre', 'prestataire_qualifie'])
  })

  it('le mode proposé n’est qu’une proposition : preparerCourrier garde le mode choisi, cohérent avec la forme d’envoi', () => {
    const [propose] = proposerModeNotification({ voie: 'postale' }).modesProposes
    expect(preparerCourrier({ id: 'M1', formeEnvoi: 'AR' }, { objet: 'Notification du PV', modeNotification: propose }).modeNotification).toBe('lrar')
    expect(() => preparerCourrier({ id: 'M2', formeEnvoi: 'Email' }, { objet: 'Notification du PV', modeNotification: propose })).toThrow(/Mode « lrar » refusé/)
  })

  it('en-tête de courriers.ts : la décision F12 remplace la marque 🔴 ; l’écran reste à faire après maquette', () => {
    const { texte } = enTeteDuModule('courriers')
    expect(texte).not.toContain('🔴 Écrans (choix du mode, saisie de l\'avis)')
    expect(texte).not.toMatch(/Frédéric/)
    const f12 = texte.slice(texte.indexOf('Décision du 30/11/2026 (questions produit, F12)'))
    expect(f12).toMatch(/^Décision du 30\/11\/2026 \(questions produit, F12\) : /)
    expect(f12).toMatch(/proposerModeNotification/)
    expect(f12).toMatch(/puis figé : la couche d'enregistrement refuse de le changer/)
    expect(f12).toMatch(/pièce justificative obligatoire/)
    expect(f12).toMatch(/enregistrerAvisElectronique/)
    expect(f12).toMatch(/Écrans \(choix du mode, saisie de l'avis\) : non faits, après une maquette validée/)
  })
})

// ─── F13 — une adresse est rattachée au syndicat pour lequel elle a été donnée ───────────────────────────────────

const adresse = (surcharge: Partial<AdresseDatee> = {}): AdresseDatee =>
  creerAdresseDatee({
    id: 'adr-1',
    lignes: ['12 rue des Tilleuls'],
    codePostal: '13001',
    ville: 'Marseille',
    pays: 'France',
    usage: null,
    du: '2026-01-05',
    au: null,
    communiqueeLe: '2026-01-05',
    origine: 'coproprietaire',
    ...surcharge,
  })

const fiche = (adresses: AdresseDatee[]) =>
  creerIdentite({ id: 'id-1', nature: 'physique', civilite: 'Madame', nom: 'Durand', prenom: null, telecoms: [], adresses })

const JOUR = '2026-11-17'

describe('F13 — adresse rattachée au syndicat pour lequel le copropriétaire l’a donnée', () => {
  it('une adresse porte un ou plusieurs syndicats, ou « tous » ; absent : inconnu (adresse d’avant la décision)', () => {
    expect(adresse({ syndicats: [' SDC-A ', 'SDC-B'] }).syndicats).toEqual(['SDC-A', 'SDC-B'])
    expect(adresse({ syndicats: TOUS_LES_SYNDICATS }).syndicats).toBe('tous')
    expect(adresse()).not.toHaveProperty('syndicats')
    expect(adresse({ syndicats: null }).syndicats).toBeNull()
    expect(() => adresse({ syndicats: [] })).toThrow(/au moins un syndicat/)
    expect(() => adresse({ syndicats: ['SDC-A', ' '] })).toThrow(/identifiant de syndicat vide/)
    expect(() => adresse({ syndicats: ['SDC-A', 'SDC-A'] })).toThrow(/en double/)
    expect(() => adresse({ syndicats: ['SDC-A', 'tous'] })).toThrow(/« tous » ne se mêle pas/)
    expect(() => adresse({ syndicats: 'SDC-A' as never })).toThrow(/liste de syndicats ou « tous »/)
  })

  it('à la saisie : par défaut le syndicat du dossier en cours ; « tous les syndicats » seulement à la demande du copropriétaire', () => {
    expect(syndicatsDUneAdresseSaisie('SDC-A')).toEqual(['SDC-A'])
    expect(syndicatsDUneAdresseSaisie(' SDC-A ', { tousLesSyndicats: false })).toEqual(['SDC-A'])
    expect(syndicatsDUneAdresseSaisie('SDC-A', { tousLesSyndicats: true })).toBe('tous')
    expect(() => syndicatsDUneAdresseSaisie(' ')).toThrow(/syndicat du dossier en cours attendu/)
  })

  it('une notification n’utilise que les adresses données pour ce syndicat ou pour « tous »', () => {
    const pourA = adresse({ id: 'adr-a', syndicats: ['SDC-A'], du: '2026-03-01', communiqueeLe: '2026-03-01' })
    const pourB = adresse({ id: 'adr-b', syndicats: ['SDC-B'], du: '2026-06-01', communiqueeLe: '2026-06-01' })
    const identite = fiche([pourA, pourB])
    expect(adresseDeNotification(identite, JOUR, 'SDC-A')?.id).toBe('adr-a')
    expect(adresseDeNotification(identite, JOUR, 'SDC-B')?.id).toBe('adr-b')
    expect(adresseDeNotification(identite, JOUR, 'SDC-C')).toBeNull()
    expect(controlerAdresseDeNotification(identite, JOUR, 'SDC-A')).toEqual([])
    const [sansAdresse, ...autres] = controlerAdresseDeNotification(identite, JOUR, 'SDC-C')
    expect(autres).toEqual([])
    expect(sansAdresse.code).toBe('sans_adresse')
    expect(sansAdresse.message).toMatch(/Aucune adresse postale communiquée au 2026-11-17 pour le syndicat SDC-C/)
    expect(sansAdresse.message).toMatch(/« adr-a », « adr-b » \(données pour un autre syndicat\).*D\. 1967 art\. 65.*F13/)
    // « tous les syndicats » : l'adresse vaut pour chacun, la dernière à prendre effet l'emporte
    const pourTous = adresse({ id: 'adr-tous', syndicats: TOUS_LES_SYNDICATS, du: '2026-09-01', communiqueeLe: '2026-09-01' })
    const avecTous = fiche([pourA, pourB, pourTous])
    for (const syndicat of ['SDC-A', 'SDC-B', 'SDC-C']) expect(adresseDeNotification(avecTous, JOUR, syndicat)?.id).toBe('adr-tous')
    expect(controlerAdresseDeNotification(avecTous, JOUR, 'SDC-C')).toEqual([])
  })

  it('adresse déjà enregistrée sans syndicat : effet gardé, avec l’alerte « syndicat de communication à vérifier »', () => {
    const ancienne = adresse({ id: 'adr-ancienne' })
    const identite = fiche([ancienne])
    expect(adresseDeNotification(identite, JOUR, 'SDC-A')?.id).toBe('adr-ancienne')
    const alertes = controlerAdresseDeNotification(identite, JOUR, 'SDC-A')
    expect(alertes.map((a) => a.code)).toEqual(['syndicat_a_verifier'])
    expect(alertes[0].message).toMatch(/Adresse « adr-ancienne » : syndicat de communication à vérifier/)
    expect(alertes[0].message).toMatch(/D\. 1967 art\. 65.*décision du 30\/11\/2026, F13/)
    // origine inconnue et syndicat inconnu : les deux alertes
    const reprise = fiche([adresse({ id: 'adr-reprise', origine: null })])
    expect(controlerAdresseDeNotification(reprise, JOUR, 'SDC-A').map((a) => a.code)).toEqual(['origine_a_verifier', 'syndicat_a_verifier'])
    // une adresse donnée depuis pour ce syndicat prend le pas : plus d'alerte
    const depuis = fiche([ancienne, adresse({ id: 'adr-a', syndicats: ['SDC-A'], du: '2026-10-01', communiqueeLe: '2026-10-01' })])
    expect(adresseDeNotification(depuis, JOUR, 'SDC-A')?.id).toBe('adr-a')
    expect(controlerAdresseDeNotification(depuis, JOUR, 'SDC-A')).toEqual([])
    // pour un autre syndicat, l'adresse sans syndicat garde son effet, avec l'alerte
    expect(adresseDeNotification(depuis, JOUR, 'SDC-B')?.id).toBe('adr-ancienne')
    expect(controlerAdresseDeNotification(depuis, JOUR, 'SDC-B').map((a) => a.code)).toEqual(['syndicat_a_verifier'])
  })

  it('sans syndicat fourni par l’appelant, rien ne change : ni filtre, ni alerte (écran des appels de fonds inchangé)', () => {
    const pourA = adresse({ id: 'adr-a', syndicats: ['SDC-A'], du: '2026-03-01', communiqueeLe: '2026-03-01' })
    const ancienne = adresse({ id: 'adr-ancienne', du: '2026-06-01', communiqueeLe: '2026-06-01' })
    const identite = fiche([pourA, ancienne])
    expect(adresseDeNotification(identite, JOUR)?.id).toBe('adr-ancienne')
    expect(controlerAdresseDeNotification(identite, JOUR)).toEqual([])
    expect(controlerAdresses(identite, JOUR)).toEqual([])
    // le courrier simple (avis d'appel de fonds) n'est pas une notification : inchangé
    expect(adressePourCourrierSimple(identite, JOUR)?.id).toBe('adr-ancienne')
    expect(controlerAdresseDeCourrierSimple(identite, JOUR)).toEqual([])
    expect(() => adresseDeNotification(identite, JOUR, ' ')).toThrow(/Syndicat attendu/)
  })

  it('adresses concurrentes et adresse échue se jugent parmi les adresses du syndicat', () => {
    const a1 = adresse({ id: 'adr-a1', syndicats: ['SDC-A'] })
    const b1 = adresse({ id: 'adr-b1', syndicats: ['SDC-B'] })
    // même prise d'effet, deux syndicats différents : pas de concurrence pour chacun d'eux
    expect(controlerAdresseDeNotification(fiche([a1, b1]), JOUR, 'SDC-A')).toEqual([])
    expect(controlerAdresses(fiche([a1, b1]), JOUR).map((a) => a.code)).toEqual(['adresses_concurrentes'])
    const close = adresse({ id: 'adr-close', syndicats: ['SDC-A'], au: '2026-06-30' })
    expect(controlerAdresseDeNotification(fiche([close, b1]), JOUR, 'SDC-A').map((a) => a.code)).toEqual(['adresse_echue'])
  })

  it('en-tête : la décision F13 remplace la question du jeu de coordonnées ; la règle de reprise y est écrite', () => {
    const { texte } = enTeteDuModule('identites-positions')
    const nonEtabli = texte.slice(texte.indexOf('🔴 Non établi'), texte.indexOf('Décision du 30/11/2026 (questions produit, F13)'))
    expect(nonEtabli).toMatch(/l'usage de l'adresse reste libre/)
    expect(nonEtabli).not.toMatch(/jeu de coordonnées par compte ou par syndicat/)
    const f13 = texte.slice(texte.indexOf('Décision du 30/11/2026 (questions produit, F13)'))
    expect(f13).toMatch(/une adresse est rattachée au syndicat pour lequel le copropriétaire l'a donnée/)
    expect(f13).toMatch(/« tous les syndicats » seulement à sa demande/)
    expect(f13).toMatch(/gardent leur effet actuel.*« syndicat de communication à vérifier »/)
    expect(f13).toMatch(/À la reprise de Gestéam, on suit le jeu de coordonnées que la fiche client désigne pour ce syndicat/)
    expect(f13).toMatch(/D\. 1967 art\. 65, relu sur Légifrance le 02\/12\/2026/)
  })
})

// ─── F14 — parts sociales d'un associé de SCI : hors champ ───────────────────────────────────────────────────────

describe('F14 — parts sociales : hors champ ; le cas de L. 1965 art. 23, al. 1 est couvert par la position « Associé(e) »', () => {
  it('en-tête : la décision F14 remplace la question ; seul l’usage de l’adresse reste non établi', () => {
    const { texte } = enTeteDuModule('identites-positions')
    const nonEtabli = texte.slice(texte.indexOf('🔴 Non établi'), texte.indexOf('Décision du 30/11/2026 (questions produit, F13)'))
    expect(nonEtabli).toBe("🔴 Non établi : l'usage de l'adresse reste libre, valeurs Gestéam du champ « Usage » non relevées. ")
    const f14 = texte.slice(texte.indexOf('Décision du 30/11/2026 (questions produit, F14)'))
    expect(f14).toMatch(/^Décision du 30\/11\/2026 \(questions produit, F14\) : les parts sociales d'un associé de SCI restent hors champ : pas de suivi des parts sociales/)
    expect(f14).toMatch(/L\. 1965 art\. 23, al\. 1 \(relu sur Légifrance le 02\/12\/2026\)/)
    expect(f14).toMatch(/« chaque associé participe néanmoins à l'assemblée du syndicat »/)
    expect(f14).toMatch(/vérifier que chaque associé a sa position « Associé\(e\) » sur le lot dont il a la jouissance/)
  })

  it('le code va déjà dans ce sens : « Associé(e) » est une qualité de copropriété, comptée dans les participations', () => {
    expect(QUALITES_POSITION).toContain('Associé(e)')
    expect(estQualiteCopropriete('Associé(e)')).toBe(true)
    const associe = creerPosition({
      id: 'p-1',
      identiteId: 'id-associe',
      lotId: 'lot-12',
      compteId: 'cpt-12',
      qualite: 'Associé(e)',
      part: { numerateur: 1, denominateur: 1 },
      statut: 'En place',
      dateEntree: '2026-01-05',
      dateSortie: null,
    })
    // rangée en pleine propriété : seule sur le lot avec sa part entière, le contrôle des droits ne signale rien
    expect(controlerDroitsLot([associe])).toEqual([])
    // comptée dans les participations, même avec sa part entière (à la différence d'un plein propriétaire seul)
    expect(participationsIdentite([associe], [], 'id-associe', JOUR)).toMatchObject([{ lotId: 'lot-12', qualite: 'Associé(e)', statut: 'En place' }])
  })
})

// ─── F16 — objet de la désignation du conseil syndical : renouvellement ou élection complémentaire ──────────────

const designationCs = (surcharge: Partial<SaisieDecisionAnnuelle> = {}): DecisionAnnuelle =>
  creerDecisionAnnuelle({
    id: 'cs-1',
    coproprieteId: 'copro-1',
    type: 'mandat_cs',
    date: '2026-05-20',
    source: { origine: 'assemblee', agId: 'ag-1', resolutionId: 'res-1' },
    exerciceId: null,
    dureeMois: 36,
    designesIds: ['p1', 'p2', 'p3'],
    ...surcharge,
  })

const echeancesCloses = (liste: DecisionAnnuelle[]) => Object.fromEntries(echeancesMandatsEtDelegations(liste).map((e) => [e.objetId, e.accomplie]))

describe('F16 — désignation du conseil syndical : champ facultatif « objet »', () => {
  // conseil désigné le 20/05/2026 pour 36 mois : terme le 19/05/2029, fenêtre de six mois ouverte le 19/11/2028
  const conseil = designationCs()
  const horsFenetre = (surcharge: Partial<SaisieDecisionAnnuelle> = {}) => designationCs({ id: 'cs-2', date: '2027-05-20', designesIds: ['p4'], ...surcharge })
  const dansLaFenetre = (surcharge: Partial<SaisieDecisionAnnuelle> = {}) => designationCs({ id: 'cs-3', date: '2028-11-20', designesIds: ['p5'], ...surcharge })

  it('le champ est facultatif, propre à la désignation du conseil syndical, à deux valeurs', () => {
    expect(OBJETS_DESIGNATION_CS).toEqual(['renouvellement', 'election_complementaire'])
    expect(conseil.terme).toBe('2029-05-19')
    expect(conseil).not.toHaveProperty('objetDesignationCs')
    expect(designationCs({ objetDesignationCs: null })).not.toHaveProperty('objetDesignationCs')
    expect(designationCs({ objetDesignationCs: 'renouvellement' }).objetDesignationCs).toBe('renouvellement')
    expect(designationCs({ objetDesignationCs: 'election_complementaire' }).objetDesignationCs).toBe('election_complementaire')
    expect(() => designationCs({ objetDesignationCs: 'autre' as never })).toThrow(/objet de la désignation.*renouvellement du conseil.*élection complémentaire/)
    // le champ « objet » en texte libre des autres types reste refusé pour le conseil syndical, et inversement
    expect(() => designationCs({ objet: 'Renouvellement' })).toThrow(/champ « objet » est sans objet/)
    expect(() => designationCs({ type: 'mandat_syndic', designesIds: [], objetDesignationCs: 'renouvellement' })).toThrow(
      /champ « objet de la désignation » est sans objet pour ce type de décision/,
    )
  })

  it('vide : la fenêtre de six mois s’applique, comme avant', () => {
    expect(echeancesCloses([conseil, horsFenetre()])).toEqual({ 'cs-1': false, 'cs-2': false })
    expect(echeancesCloses([conseil, dansLaFenetre()])).toEqual({ 'cs-1': true, 'cs-3': false })
    expect(echeancesCloses([conseil, designationCs({ id: 'cs-4', date: '2028-11-19', designesIds: ['p5'] })])['cs-1']).toBe(false)
  })

  it('rempli, il l’emporte sur la fenêtre : « renouvellement » hors fenêtre clôt l’échéance du conseil', () => {
    expect(echeancesCloses([conseil, horsFenetre({ objetDesignationCs: 'renouvellement' })])).toEqual({ 'cs-1': true, 'cs-2': false })
    // AG tardive : désignation après le terme, déjà reconnue par la fenêtre, confirmée par l'objet
    const tardive = designationCs({ id: 'cs-5', date: '2029-09-15', designesIds: ['p5'], objetDesignationCs: 'renouvellement' })
    expect(echeancesCloses([conseil, tardive])['cs-1']).toBe(true)
  })

  it('rempli, il l’emporte sur la fenêtre : « élection complémentaire » dans la fenêtre ne renouvelle pas le conseil', () => {
    expect(echeancesCloses([conseil, dansLaFenetre({ objetDesignationCs: 'election_complementaire' })])).toEqual({ 'cs-1': false, 'cs-3': false })
    // une autre désignation, sans objet et dans la fenêtre, renouvelle toujours le conseil
    const renouvelle = designationCs({ id: 'cs-6', date: '2029-05-10', designesIds: ['p6'] })
    expect(echeancesCloses([conseil, dansLaFenetre({ objetDesignationCs: 'election_complementaire' }), renouvelle])['cs-1']).toBe(true)
  })

  it('J67, R23 inchangée : chaque membre désigné de nouveau, l’échéance est close quel que soit l’objet', () => {
    const tous = horsFenetre({ designesIds: ['p1', 'p2', 'p3'], objetDesignationCs: 'election_complementaire' })
    expect(echeancesCloses([conseil, tous])['cs-1']).toBe(true)
  })

  it('vide et hors fenêtre, au-delà du terme : avertissement « renouvellement ou élection complémentaire ? à préciser »', () => {
    const avertissements = avertissementsObjetDesignationCs([conseil, horsFenetre()])
    expect(avertissements).toHaveLength(1)
    expect(avertissements[0]).toMatchObject({ code: 'objet_designation_cs_a_preciser', decisionId: 'cs-2', designationPrecedenteId: 'cs-1' })
    expect(avertissements[0].message).toMatch(/Désignation du conseil syndical du 20\/05\/2027 \(terme le 19\/05\/2030\)/)
    expect(avertissements[0].message).toMatch(/au-delà du terme du conseil désigné le 20\/05\/2026 \(19\/05\/2029\)/)
    expect(avertissements[0].message).toMatch(/renouvellement ou élection complémentaire \? à préciser/)
    expect(avertissements[0].message).toMatch(/décision du 30\/11\/2026, F16/)
  })

  it('aucun avertissement : objet rempli, désignation dans la fenêtre, terme aligné, ou tous les membres désignés de nouveau', () => {
    expect(avertissementsObjetDesignationCs([conseil])).toEqual([])
    expect(avertissementsObjetDesignationCs([conseil, horsFenetre({ objetDesignationCs: 'renouvellement' })])).toEqual([])
    expect(avertissementsObjetDesignationCs([conseil, horsFenetre({ objetDesignationCs: 'election_complementaire' })])).toEqual([])
    expect(avertissementsObjetDesignationCs([conseil, dansLaFenetre()])).toEqual([])
    // élection complémentaire alignée sur le terme en cours : elle ne porte personne au-delà du terme
    expect(avertissementsObjetDesignationCs([conseil, horsFenetre({ dureeMois: 24 })])).toEqual([])
    // J67, R23 : chaque membre désigné de nouveau, l'ancienne désignation est close
    expect(avertissementsObjetDesignationCs([conseil, horsFenetre({ designesIds: ['p1', 'p2', 'p3'] })])).toEqual([])
    // la limite de la fenêtre : veille de son ouverture avertie, jour suivant non
    expect(avertissementsObjetDesignationCs([conseil, designationCs({ id: 'cs-4', date: '2028-11-19', designesIds: ['p5'] })])).toHaveLength(1)
  })

  it('les décisions en vigueur ne changent pas : l’objet ne joue que sur l’échéance suivie', () => {
    const avec = decisionsEnVigueur([conseil, horsFenetre({ objetDesignationCs: 'renouvellement' })], '2027-06-01')
    const sans = decisionsEnVigueur([conseil, horsFenetre()], '2027-06-01')
    expect(avec.map((d) => [d.id, d.designesIds])).toEqual(sans.map((d) => [d.id, d.designesIds]))
  })

  it('en-tête : la décision F16 remplace la question ; la fenêtre reste la règle par défaut', () => {
    const { texte } = enTeteDuModule('decisions-annuelles-ag')
    const nonEtabli = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(nonEtabli).not.toMatch(/la fenêtre de six mois avant le terme suffit-elle/)
    const f16 = texte.slice(texte.indexOf('Décision du 30/11/2026 (questions produit, F16)'), texte.indexOf('🔴 Non établi'))
    expect(f16).toMatch(/^Décision du 30\/11\/2026 \(questions produit, F16\) : /)
    expect(f16).toMatch(/La fenêtre de six mois avant le terme reste la règle par défaut/)
    expect(f16).toMatch(/« renouvellement du conseil » ou « élection complémentaire »\. Rempli, il l'emporte sur la fenêtre/)
    expect(f16).toMatch(/« renouvellement ou élection complémentaire \? à préciser »/)
  })
})
