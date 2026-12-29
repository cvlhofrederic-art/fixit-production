// Début du chantier sur un devis BTP (demande de Frédéric du 01/12/2026 : « Dans les devis il faut pouvoir marquer
// quand commence le chantier aussi. On n'a pas cette option, on n'a que le délai. »).
// La date se saisit dans le formulaire BTP (champ « Début du chantier » / « Início da obra », enregistré comme
// prestationDate, déjà repris par Obras comme date de début de l'obra importée). Le modèle BTP par défaut
// (lib/pdf/devis-pdf-v3.ts) l'imprime dans sa propre case, à côté du délai ; une facture garde « DATE PRESTATION ».
// Données fictives uniquement.
import { describe, it, expect, beforeAll, vi } from 'vitest'
import type { PdfV3Input } from '@/lib/pdf/devis-pdf-v3'
import { entreePdfV3, textesPdfV3, traductionPt } from './helpers/entree-pdf-v3'

beforeAll(() => {
  vi.stubGlobal('open', vi.fn())
})

const texte = async (input: PdfV3Input): Promise<string[]> => textesPdfV3(input)

const entreePt = (surcharge: Partial<PdfV3Input> = {}): PdfV3Input => entreePdfV3({
  t: traductionPt, locale: 'pt', docDate: '2026-12-01', companyStatus: 'lda', companyName: 'CONSTRUCOES EXEMPLO, LDA',
  localeFormats: { currencyFormat: (n: number) => `${n.toFixed(2).replace('.', ',')} €`, taxLabel: 'IVA' },
  executionDelay: '15 jours ouvrés', ...surcharge,
})

describe('Devis BTP au modèle par défaut : case du début du chantier', () => {
  it('français : « DÉBUT DES TRAVAUX » avec la date saisie, à côté du délai', async () => {
    const t = await texte(entreePdfV3({ executionDelay: '15 jours ouvrés', prestationDate: '2026-12-10' }))
    expect(t).toContain('DÉLAI D\'EXÉCUTION')
    expect(t).toContain('15 jours ouvrés')
    expect(t).toContain('DÉBUT DES TRAVAUX')
    expect(t).toContain('10/12/2026')
    expect(t).not.toContain('DATE PRESTATION')
  })

  it('portugais : « INÍCIO DA OBRA » avec la date saisie, à côté du prazo', async () => {
    const t = await texte(entreePt({ prestationDate: '2026-12-10' }))
    expect(t).toContain('PRAZO DE EXECUÇÃO')
    expect(t).toContain('15 dias úteis')
    expect(t).toContain('INÍCIO DA OBRA')
    expect(t).toContain('10/12/2026')
    expect(t).not.toContain('DATA PRESTAÇÃO')
  })

  it('sans date : « À convenir » / « A combinar », comme avant', async () => {
    const fr = await texte(entreePdfV3({ executionDelay: '15 jours ouvrés', prestationDate: '' }))
    expect(fr).toContain('DÉBUT DES TRAVAUX')
    expect(fr).toContain('À convenir')
    const pt = await texte(entreePt({ prestationDate: '' }))
    expect(pt).toContain('INÍCIO DA OBRA')
    expect(pt).toContain('A combinar')
  })

  it('facture : la case reste « DATE PRESTATION » / « DATA PRESTAÇÃO » (date de la prestation, pas un début)', async () => {
    const fr = await texte(entreePdfV3({ docType: 'facture', docNumber: 'FACT-2026-001', prestationDate: '2026-12-10' }))
    expect(fr).toContain('DATE PRESTATION')
    expect(fr).not.toContain('DÉBUT DES TRAVAUX')
    const pt = await texte(entreePt({ docType: 'facture', docNumber: 'FT-2026-001', prestationDate: '2026-12-10' }))
    expect(pt).toContain('DATA PRESTAÇÃO')
    expect(pt).not.toContain('INÍCIO DA OBRA')
  })
})
