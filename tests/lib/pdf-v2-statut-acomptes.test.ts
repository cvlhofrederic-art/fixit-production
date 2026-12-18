// PDF artisan V2 (04/12/2026, « Fait au mieux méthode pro ») :
// - acomptes d'un document au rendu complet calculés sur le total que le PDF imprime (TTC quand la TVA s'applique),
//   comme le formulaire et le PDF BTP, et pourcentage imprimé dans l'échéancier (« Acompte 1 : 30% À la signature ») ;
//   avant, buildV2Input les calculait sur le HT sous un total TTC, et ne transmettait pas le pourcentage ;
// - un artisan en société (EURL, SARL, SAS, SA / Unipessoal, Lda, SA) imprime sa mention d'identification
//   (« Plomberie Exemple, SARL au capital de 5 000 €, RCS … ») au lieu de « Entrepreneur individuel (EI) » et du
//   suffixe « - EI » ; une entreprise individuelle (EI, auto-entrepreneur, ENI) garde son PDF ;
// - un document français d'avant le rendu complet garde son PDF à l'identique (lib/version-rendu.ts).
// Le texte est lu dans le PDF produit. Données fictives.
import { describe, it, expect } from 'vitest'
import { buildV2Input, type BuildV2InputParams } from '@/lib/pdf/build-v2-input'
import { generateDevisPdfV2 } from '@/lib/pdf/devis-generator-v2'

function parametres(surcharges: Partial<BuildV2InputParams> = {}): BuildV2InputParams {
  return {
    logoUrl: null, companyName: 'Plomberie Exemple', companySiret: '12345678901234', companyAddress: '1 rue Exemple, 13001 Marseille',
    companyPhone: '0600000000', companyEmail: 'contact@exemple.test', insuranceName: 'AXA', insuranceNumber: 'RC-1',
    insuranceCoverage: 'France', insuranceType: 'rc_pro', tvaEnabled: true, paymentMode: 'Virement bancaire', paymentCondition: '',
    clientName: 'Client Exemple', clientSiret: null, clientAddress: '2 rue Client, 13002 Marseille', clientPhone: null, clientEmail: null,
    interventionAddress: null, interventionBatiment: null, interventionEtage: null, interventionEspacesCommuns: null,
    interventionExterieur: null, docType: 'devis', docNumber: 'DEV-2026-050', docTitle: 'Remplacement', docDate: '2026-12-04',
    docValidity: 30, executionDelay: '3 jours ouvrés', prestationDate: '',
    lines: [{ id: 1, description: 'Remplacement du chauffe-eau', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }],
    materialLines: [], fraisAnnexes: [],
    acomptesEnabled: true, acomptes: [
      { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 30, declencheur: 'À la signature' },
      { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 70, declencheur: 'À la livraison' },
    ],
    notes: '', mediatorName: '', mediatorUrl: '', isHorsEtablissement: false,
    versionRendu: 2, tvaBreakdown: [{ rate: 10, base: 1000, amount: 100 }],
    ...surcharges,
  }
}

/**
 * Texte du PDF, une ligne par appel ; « € » et « — » (codes 0x80 et 0x97 de la police WinAnsi, lus en latin1) rendus
 * tels quels.
 */
async function texte(p: BuildV2InputParams): Promise<string> {
  const octets = (await generateDevisPdfV2(buildV2Input(p))).output('arraybuffer')
  return [...Buffer.from(octets).toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
    .map((m) => m[1].replace(/\\(.)/g, '$1').replace(/\u0080/g, '€').replace(/\u0097/g, '—')).join('\n')
}
/** Pied légal recollé : ses lignes sont coupées aux espaces. */
const enUneLigne = (t: string) => t.replace(/\n/g, ' ')
const montants = (p: BuildV2InputParams) => buildV2Input(p).acomptes?.map((a) => a.montant)

describe('échéancier d\'un document au rendu complet : acomptes sur le total imprimé, avec leur pourcentage', () => {
  it('TVA applicable : 30 % et 70 % de 1 100 € TTC, pourcentage imprimé', async () => {
    expect(montants(parametres())).toEqual([330, 770])
    const t = await texte(parametres())
    expect(t).toContain('TOTAL TTC')
    expect(t).toContain('1 100,00 €')
    expect(t).toContain('Acompte 1 : 30% À la signature')
    expect(t).toContain('330,00 €')
    expect(t).toContain('Acompte 2 : 70% À la livraison')
    expect(t).toContain('770,00 €')
  })

  it('sans TVA (franchise) : sur le total net, comme le PDF l\'imprime', () => {
    expect(montants(parametres({ tvaEnabled: false, tvaBreakdown: undefined }))).toEqual([300, 700])
  })

  it('remise commerciale : sur le TTC remisé (900 € HT + 90 € de TVA)', () => {
    const remise = parametres({ remiseGlobale: { type: 'montant', valeur: 100 }, tvaBreakdown: [{ rate: 10, base: 900, amount: 90 }] })
    expect(montants(remise)).toEqual([297, 693])
  })

  it('pourcentage décimal : virgule, deux décimales au plus ; le dernier acompte rattrape l\'arrondi', async () => {
    const tiers = parametres({
      acomptes: [
        { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 33.33, declencheur: 'À la signature' },
        { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 33.33, declencheur: 'Au démarrage des travaux' },
        { id: 'a3', ordre: 3, label: 'Acompte 3', pourcentage: 33.34, declencheur: 'À la livraison' },
      ],
    })
    expect(montants(tiers)).toEqual([366.63, 366.63, 366.74])
    const t = await texte(tiers)
    expect(t).toContain('Acompte 1 : 33,33% À la signature')
    expect(t).toContain('Acompte 3 : 33,34% À la livraison')
    expect(t).not.toContain('33.33')
  })

  it('portugais : « Adiantamento 1: 30% Na assinatura »', async () => {
    const t = await texte(parametres({ locale: 'pt' }))
    expect(t).toContain('Adiantamento 1: 30% Na assinatura')
  })
})

describe('document d\'avant le rendu complet : échéancier inchangé', () => {
  it('acomptes sur le HT, sans pourcentage (PDF identique à celui d\'avant)', async () => {
    const ancien = parametres({ versionRendu: undefined })
    expect(montants(ancien)).toEqual([300, 700])
    expect(buildV2Input(ancien).acomptes?.every((a) => a.pourcentage === undefined)).toBe(true)
    const t = await texte(ancien)
    expect(t).toContain('Acompte 1 : À la signature')
    expect(t).not.toContain('30%')
  })

  it('document portugais d\'avant (formulaire portugais sans la marque) : montants d\'avant aussi', () => {
    const ancien = parametres({ locale: 'pt', versionRendu: undefined, tvaBreakdown: [{ rate: 23, base: 1000, amount: 230 }] })
    expect(montants(ancien)).toEqual([300, 700])
    expect(buildV2Input(ancien).acomptes?.every((a) => a.pourcentage === undefined)).toBe(true)
  })
})

describe('statut juridique de l\'artisan', () => {
  it('SARL : dénomination, forme, capital et RCS ; ni « Entrepreneur individuel (EI) » ni « - EI »', async () => {
    const t = await texte(parametres({ companyStatus: 'sarl', companyCapital: '5 000', companyRCS: 'RCS Marseille 123 456 789' }))
    expect(enUneLigne(t)).toContain('Plomberie Exemple, SARL au capital de 5 000 €, RCS Marseille 123 456 789.')
    expect(t).toContain('Société : Plomberie Exemple')
    expect(t).not.toContain('Entrepreneur individuel')
    expect(t).not.toContain(' - EI')
  })

  it('saisies libres : devise du capital non doublée, « RCS » ajouté devant un numéro sans type, code en majuscules', () => {
    const entree = buildV2Input(parametres({ companyStatus: 'SARL', companyCapital: '5 000 €', companyRCS: 'Marseille 123 456 789.' }))
    expect(entree.artisan.mention_societe).toBe('Plomberie Exemple, SARL au capital de 5 000 €, RCS Marseille 123 456 789.')
    const rm = buildV2Input(parametres({ companyStatus: 'eurl', companyCapital: '1000 euros', companyRCS: 'RM 13 123 456 789' }))
    expect(rm.artisan.mention_societe).toBe('Plomberie Exemple, EURL au capital de 1000 €, RM 13 123 456 789.')
  })

  it('dénomination qui porte déjà sa forme : forme non répétée, un seul point final', () => {
    const fr = buildV2Input(parametres({ companyName: 'DUPONT SARL', companyStatus: 'sarl', companyCapital: '5 000', companyRCS: 'RCS Lyon 123' }))
    expect(fr.artisan.mention_societe).toBe('DUPONT SARL au capital de 5 000 €, RCS Lyon 123.')
    const pt = buildV2Input(parametres({
      locale: 'pt', companyName: 'Canalizações Silva, Lda.', companyStatus: 'lda', companyCapital: '5.000', companyRCS: 'CRC Porto 500000000',
    }))
    expect(pt.artisan.mention_societe).toBe('Canalizações Silva, Lda. com capital social de 5.000 € — CRC Porto 500000000.')
    const seule = buildV2Input(parametres({ locale: 'pt', companyName: 'Canalizações Silva, Lda.', companyStatus: 'lda' }))
    expect(seule.artisan.mention_societe).toBe('Canalizações Silva, Lda.')
    const sa = buildV2Input(parametres({ locale: 'pt', companyName: 'Obras Norte, S.A.', companyStatus: 'sa', companyCapital: '50.000' }))
    expect(sa.artisan.mention_societe).toBe('Obras Norte, S.A. com capital social de 50.000 €.')
  })

  it('document sans nom de société : la dénomination de la fiche, comme l\'en-tête du PDF', () => {
    const entree = buildV2Input(parametres({ companyName: '', artisanCompanyName: 'Plomberie Fiche', companyStatus: 'eurl', companyCapital: '1 000' }))
    expect(entree.artisan.nom).toBe('Plomberie Fiche')
    expect(entree.artisan.mention_societe).toBe('Plomberie Fiche, EURL au capital de 1 000 €.')
  })

  it('société sans capital ni immatriculation : rien d\'imprimé à leur place, jamais « non renseigné »', async () => {
    const t = await texte(parametres({ companyStatus: 'sas' }))
    expect(enUneLigne(t)).toContain('Plomberie Exemple, SAS.')
    expect(t).not.toContain('non renseigné')
    expect(t).not.toContain('Entrepreneur individuel')
  })

  it('société portugaise (Lda) : sa mention, plus « Trabalhador independente »', async () => {
    const t = await texte(parametres({
      locale: 'pt', companyName: 'Canalizações Exemplo', companyStatus: 'lda', companyCapital: '5.000', companyRCS: 'CRC Porto 500000000',
    }))
    expect(enUneLigne(t)).toContain('Canalizações Exemplo, Sociedade por Quotas (Lda.) com capital social de 5.000 € — CRC Porto 500000000.')
    expect(t).not.toContain('Trabalhador independente')
  })

  it('document portugais sans la marque du rendu complet (formulaire portugais) : mention quand même', () => {
    const entree = buildV2Input(parametres({ locale: 'pt', versionRendu: undefined, companyStatus: 'unipessoal', companyCapital: '1.000' }))
    expect(entree.artisan.mention_societe).toBe('Plomberie Exemple, Unipessoal Lda. com capital social de 1.000 €.')
  })

  it('document français d\'avant le rendu complet : PDF d\'avant, même pour une SARL', async () => {
    const t = await texte(parametres({ versionRendu: undefined, companyStatus: 'sarl', companyCapital: '5 000', companyRCS: 'RCS Marseille 123' }))
    expect(enUneLigne(t)).toContain('Entrepreneur individuel (EI). Loi n°2022-172 du 14 février 2022.')
    expect(t).toContain('Société : Plomberie Exemple - EI')
  })

  it('entreprise individuelle (EI, auto-entrepreneur, sans statut) : PDF d\'avant', async () => {
    for (const companyStatus of ['ei', 'ae', undefined]) {
      const t = await texte(parametres({ companyStatus }))
      expect(enUneLigne(t)).toContain('Entrepreneur individuel (EI). Loi n°2022-172 du 14 février 2022.')
      expect(t).toContain('Société : Plomberie Exemple - EI')
    }
    const eni = await texte(parametres({ locale: 'pt', companyStatus: 'eni' }))
    expect(enUneLigne(eni)).toContain('Trabalhador independente (Recibos Verdes).')
  })

  it('nom de propriété héritée comme statut : aucune mention, aucune erreur', () => {
    expect(buildV2Input(parametres({ companyStatus: 'constructor' })).artisan.mention_societe).toBeUndefined()
  })
})
