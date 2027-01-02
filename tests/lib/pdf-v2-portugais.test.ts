// PDF artisan V2 en portugais (04/12/2026, « Oui, fais-le ») : le PDF d'un artisan ne recevait jamais la langue et
// sortait en français même sur /pt. buildV2Input transmet maintenant `locale` (langue de la fiche, à défaut de
// l'écran : formulaire, liste, ZIP), et le PDF traduit ce qui reste écrit en français (lib/pdf/textes-artisan-pt.ts,
// replis de lib/pdf/build-v2-input.ts) : délai, « À convenir », titre et numéro de brouillon, échéance et libellé
// d'acompte et mode de paiement d'un document créé sur /fr, remise, unités ; typographie portugaise (« Nome: ») ; pas
// de « - EI » français ; mention d'isenção d'un artisan sans IVA. Le texte est lu dans le PDF produit. Données fictives.
import { describe, it, expect } from 'vitest'
import { buildV2Input, type BuildV2InputParams } from '@/lib/pdf/build-v2-input'
import { generateDevisPdfV2 } from '@/lib/pdf/devis-generator-v2'
import type { ProductLine } from '@/lib/devis-types'
import { delaiArtisanPt, echeanceAcompteArtisanPt, libelleAcompteArtisanPt, modePaiementArtisanPt } from '@/lib/pdf/textes-artisan-pt'

const LIGNE: ProductLine = { id: 1, description: 'Reparação de canalização', qty: 2, unit: 'h', priceHT: 40, tvaRate: 23, totalHT: 80 }

/** Devis d'un artisan portugais : délai tel que le formulaire l'enregistre (en français), acompte d'un document créé sur /fr. */
function parametres(surcharges: Partial<BuildV2InputParams> = {}): BuildV2InputParams {
  return {
    logoUrl: null, companyName: 'Canalizações Exemplo', companySiret: '123456789', companyAddress: 'Rua Exemplo 1, 4000-000 Porto',
    companyPhone: '+351 900 000 000', companyEmail: 'geral@example.com', insuranceName: 'Seguradora Exemplo', insuranceNumber: 'AP-1',
    insuranceCoverage: 'Portugal continental', insuranceType: 'rc_pro', tvaEnabled: true, paymentMode: 'Virement bancaire', paymentCondition: '',
    clientName: 'Cliente Exemplo', clientSiret: null, clientAddress: 'Rua Cliente 2, 4000-000 Porto', clientPhone: null, clientEmail: null,
    interventionAddress: 'Rua Obra 3, 4000-000 Porto', interventionBatiment: null, interventionEtage: null, interventionEspacesCommuns: null,
    interventionExterieur: null, docType: 'devis', docNumber: 'ORC-2026-001', docTitle: 'Reparação', docDate: '2026-12-04',
    docValidity: 30, executionDelay: '3 jours ouvrés', prestationDate: '2026-12-10',
    lines: [LIGNE], materialLines: [], fraisAnnexes: [],
    acomptesEnabled: true, acomptes: [{ id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 30, declencheur: 'À la signature' }],
    notes: '', mediatorName: 'Centro de Arbitragem Exemplo', mediatorUrl: '', isHorsEtablissement: true,
    paymentDue: '30 jours', versionRendu: 2, tvaBreakdown: [{ rate: 23, base: 80, amount: 18.4 }],
    locale: 'pt',
    ...surcharges,
  }
}

/** Tout le texte dessiné, une chaîne par appel de texte (jsPDF ne compresse pas le contenu). */
async function textes(p: BuildV2InputParams): Promise<string[]> {
  const octets = (await generateDevisPdfV2(buildV2Input(p))).output('arraybuffer')
  return [...Buffer.from(octets).toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1'))
}

/** Restes français vus sur le PDF d'un artisan portugais avant la correction. */
const FRANCAIS = [
  'ÉMETTEUR', 'DESTINATAIRE', 'Société', 'SIRET', 'jours', 'À la signature', 'Acompte', ' - EI', 'Devis', 'Facture', 'TVA',
  'BON POUR ACCORD', 'À convenir', 'Remise', 'Prestation', 'DRAFT-',
]
/** Restes français, casse ignorée (« DEVIS », « FACTURE »). */
const restesFrancais = (lignes: string[]) => {
  const tout = lignes.join('\n').toLowerCase()
  return FRANCAIS.filter((f) => tout.includes(f.toLowerCase()))
}

describe('valeurs écrites en français → portugais', () => {
  it('délai, échéance et libellé d\'acompte, mode de paiement ; une valeur inconnue ou absente reste telle quelle', () => {
    expect(delaiArtisanPt('3 jours ouvrés')).toBe('3 dias úteis')
    expect(delaiArtisanPt('1 jour ouvré')).toBe('1 dia útil')
    expect(delaiArtisanPt('10 jours calendaires')).toBe('10 dias de calendário')
    expect(delaiArtisanPt('À convenir')).toBe('A combinar')
    expect(delaiArtisanPt('Até ao fim de janeiro')).toBe('Até ao fim de janeiro')
    expect(echeanceAcompteArtisanPt('À la signature')).toBe('Na assinatura')
    expect(echeanceAcompteArtisanPt('À la livraison')).toBe('Na entrega')
    expect(echeanceAcompteArtisanPt('Na assinatura')).toBe('Na assinatura')
    expect(libelleAcompteArtisanPt('Acompte 2')).toBe('Adiantamento 2')
    expect(libelleAcompteArtisanPt('Sinal')).toBe('Sinal')
    expect(modePaiementArtisanPt('Virement bancaire')).toBe('Transferência bancária')
    expect(modePaiementArtisanPt('Virement bancaire + Chèque')).toBe('Transferência bancária + Cheque')
    expect(modePaiementArtisanPt('MB WAY')).toBe('MB WAY')
    // Valeur absente ou nom de propriété héritée : jamais d'erreur ni de code imprimé.
    expect(echeanceAcompteArtisanPt(undefined)).toBe('')
    expect(libelleAcompteArtisanPt(undefined)).toBe('')
    expect(modePaiementArtisanPt('constructor')).toBe('constructor')
  })
})

describe('PDF V2 d\'un artisan portugais', () => {
  it('devis : en-têtes, valeurs et typographie portugais, aucun reste français', async () => {
    const t = await textes(parametres())
    for (const attendu of [
      'EMITENTE', 'DESTINATÁRIO', 'Nome: Canalizações Exemplo', 'NIF: 123456789', 'PRAZO DE EXECUÇÃO', '3 dias úteis',
      'INÍCIO DOS TRABALHOS', 'Prazo de execução: 3 dias úteis.', 'Modo de pagamento: Transferência bancária.',
      'ACEITAÇÃO', 'PLANO DE PAGAMENTO', 'Adiantamento 1: 30% Na assinatura', 'Data: ___ / ___ / ______', 'Assinatura:',
      'DIREITO DE LIVRE RESOLUÇÃO',
    ]) expect(t).toContain(attendu)
    expect(restesFrancais(t)).toEqual([])
    // Typographie portugaise : jamais d'espace avant les deux-points.
    expect(t.filter((ligne) => / :(\s|$)/.test(ligne))).toEqual([])
  })

  it('artisan sans IVA (regime do artigo 53.º) : mention d\'isenção', async () => {
    const tout = (await textes(parametres({ tvaEnabled: false, tvaBreakdown: [] }))).join(' ')
    expect(tout).toContain('Isento de IVA ao abrigo do artigo 53.º do Código do IVA.')
    expect(tout).not.toContain('293 B')
  })

  it('fatura : en-têtes portugais, aucun reste français', async () => {
    const t = await textes(parametres({ docType: 'facture', docNumber: 'FT-2026-001', acomptesEnabled: false }))
    for (const attendu of ['VENCIMENTO', 'DATA DA PRESTAÇÃO', 'N.º FATURA', 'TOTAL A PAGAR', 'PAGAMENTO']) expect(t).toContain(attendu)
    expect(restesFrancais(t)).toEqual([])
  })

  it('sans titre, numéro ni délai : « ORÇAMENTO », « ORC-DRAFT », « A combinar » ; fatura : « FATURA », « FT-DRAFT »', async () => {
    const t = await textes(parametres({ docTitle: '', docNumber: '', executionDelay: '' }))
    expect(t).toContain('ORÇAMENTO')
    expect(t).toContain('ORC-DRAFT')
    expect(t).toContain('A combinar')
    expect(t).toContain('Prazo de execução: A combinar.')
    expect(restesFrancais(t)).toEqual([])
    const fatura = await textes(parametres({ docType: 'facture', docTitle: '', docNumber: '', acomptesEnabled: false }))
    expect(fatura).toContain('FATURA')
    expect(fatura).toContain('FT-DRAFT')
  })

  it('rendu d\'origine (document créé sur /pt avant le 04/12/2026) ; remise, unités et « Virement + Chèque » d\'un document créé sur /fr', async () => {
    const t = await textes(parametres({
      versionRendu: undefined, tvaBreakdown: undefined, paymentMode: 'Virement bancaire + Chèque',
      remiseGlobale: { type: 'pourcentage', valeur: 5 },
      lines: [{ ...LIGNE, unit: 'j' }, { id: 2, description: 'Contentor', qty: 1, unit: 'benne', priceHT: 100, tvaRate: 23, totalHT: 100 }],
    }))
    expect(t).toContain('Modo de pagamento: Transferência bancária + Cheque.')
    expect(t).toContain('dia')
    expect(t).toContain('cont.')
    expect(restesFrancais(t)).toEqual([])
  })

  it('acompte sans échéance ni libellé : le PDF sort quand même', async () => {
    const t = await textes(parametres({ acomptes: [{ id: 'a1', ordre: 1, pourcentage: 30 } as never] }))
    expect(t).toContain('PLANO DE PAGAMENTO')
  })

  it('sans langue (ancien appel) ou en français : PDF français, « - EI » et « Nom : » comme avant', async () => {
    for (const locale of [undefined, 'fr' as const]) {
      const t = await textes(parametres({ locale, companyName: 'Plomberie Exemple', paymentMode: 'Virement bancaire' }))
      expect(t).toContain('Société : Plomberie Exemple - EI')
      expect(t).toContain('BON POUR ACCORD')
      expect(t).toContain('Mode de règlement : Virement bancaire.')
      expect(t).toContain('Délai d\'exécution : 3 jours ouvrés.')
    }
  })
})
