import { describe, expect, it } from 'vitest'
import {
  changerStatutEnvoi,
  creerEnvoiSignatureElectronique,
  proposerPvSigne,
  type EnvoiSignatureElectronique,
  type SignatairePv,
} from '@/lib/administrateur-judiciaire/domain/envois-electroniques'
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
