// PDF artisan (V2) d'un document au rendu complet (lib/version-rendu.ts) : matériaux et frais annexes
// imprimés et comptés, en-têtes « PRIX U. HT / TOTAL HT », lignes de TVA qui ne chevauchent plus leur
// montant, nombres à virgule. Un document sans marque garde le PDF d'origine (paramètres identiques).
// Le texte est lu dans le PDF produit (jsPDF n'en compresse pas le contenu).
import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { buildV2Input, type BuildV2InputParams } from '@/lib/pdf/build-v2-input'
import { generateDevisPdfV2 } from '@/lib/pdf/devis-generator-v2'
import { buildSubTypeLabel } from '@/lib/pdf/subtype-label'
import { dateIsoLocale } from '@/lib/pdf/payment-due'
import { ventilationTvaDocumentArtisan } from '@/lib/totaux-artisan'
import type { FraisAnnexeItem, ProductLine } from '@/lib/devis-types'
import { lirePdf, lu, type Texte } from '../helpers/lecture-pdf'

const texte = (octets: ArrayBuffer): string => Buffer.from(octets).toString('latin1')
const mmEnPt = (mm: number): number => (mm * 72) / 25.4

const PRESTATION: ProductLine = { id: 1, description: 'Pose carrelage', qty: 1.5, unit: 'm2', priceHT: 400, tvaRate: 10, totalHT: 600 }
const MATERIAU: ProductLine = { id: 2, description: 'Carrelage grès', qty: 10, unit: 'm2', priceHT: 30, tvaRate: 20, totalHT: 300 }
const DEPLACEMENT: FraisAnnexeItem = {
  id: 3, designation: 'Déplacement', categorie: 'deplacement', quantite: 1, unite: 'forfait', prix_unitaire_ht: 45, tva_applicable: 20, total_ht: 45,
}
const ISOLATION: ProductLine = { id: 4, description: 'Isolant', qty: 1, unit: 'u', priceHT: 200, tvaRate: 5.5, totalHT: 200 }

function parametres(surcharges: Partial<BuildV2InputParams> = {}): BuildV2InputParams {
  return {
    logoUrl: null, companyName: 'Test EI', companySiret: '12345678901234', companyAddress: '1 rue test',
    companyPhone: '0600000000', companyEmail: 'test@example.com', insuranceName: 'AXA', insuranceNumber: 'RC-1',
    insuranceCoverage: 'France', insuranceType: 'rc_pro', tvaEnabled: true, paymentMode: 'Virement', paymentCondition: '',
    clientName: 'Client', clientSiret: null, clientAddress: null, clientPhone: null, clientEmail: null,
    interventionAddress: null, interventionBatiment: null, interventionEtage: null, interventionEspacesCommuns: null,
    interventionExterieur: null, docType: 'devis', docNumber: 'DEV-2026-080', docTitle: 'Salle de bain', docDate: '2026-11-13',
    docValidity: 30, executionDelay: '3 jours', prestationDate: '',
    lines: [PRESTATION], materialLines: [MATERIAU], fraisAnnexes: [DEPLACEMENT],
    acomptesEnabled: false, acomptes: [], notes: '', mediatorName: '', mediatorUrl: '', isHorsEtablissement: false,
    ...surcharges,
  }
}

// Ventilation du formulaire pour ces lignes (prestation à 10 %, matériau et déplacement à 20 %).
const VENTILATION = ventilationTvaDocumentArtisan({ lines: [PRESTATION], materialLines: [MATERIAU], fraisAnnexes: [DEPLACEMENT] }, true)

describe('buildV2Input — document au rendu complet', () => {
  it('matériaux et frais annexes imprimés, chacun dans sa section, dans l ordre du formulaire', () => {
    const entree = buildV2Input(parametres({ versionRendu: 2, customTables: [{ id: 't1', name: 'Isolation', lines: [ISOLATION] }] }))
    expect(entree.mode_affichage).toBe('sections')
    expect(entree.lignes.map((l) => [l.designation, l.section, l.total])).toEqual([
      ['Pose carrelage', 'labor', 600],
      ['Carrelage grès', 'materiaux', 300],
      ['Déplacement', 'frais_annexes', 45],
      ['Isolant', 'custom_t1', 200],
    ])
    // Frais au forfait : unité « f » (imprimée « Forfait », comme une prestation).
    expect(entree.lignes[2]).toMatchObject({ quantite: 1, unite: 'f', prix_unitaire: 45 })
    expect(entree.versionRendu).toBe(2)
  })

  it('sans matériaux, frais ni table : un seul tableau, comme avant', () => {
    const entree = buildV2Input(parametres({ versionRendu: 2, materialLines: [], fraisAnnexes: [] }))
    expect(entree.mode_affichage).toBe('bloc')
    expect(entree.lignes.map((l) => l.section)).toEqual([null])
  })

  it('ligne chiffrée sans désignation : imprimée sous un libellé de repli (comptée partout ailleurs)', () => {
    const entree = buildV2Input(parametres({
      versionRendu: 2,
      lines: [{ ...PRESTATION, description: '' }, { id: 9, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: 10, totalHT: 0 }],
      materialLines: [{ ...MATERIAU, description: '  ' }],
      fraisAnnexes: [{ ...DEPLACEMENT, designation: '', categorie: 'peage' }],
    }))
    // La ligne vide à 0 € (ligne de saisie restée vierge) n'est pas imprimée.
    expect(entree.lignes.map((l) => [l.designation, l.total])).toEqual([['Prestation', 600], ['Matériau', 300], ['Péage', 45]])
  })

  it('document d avant : ligne sans désignation omise, comme avant', () => {
    const entree = buildV2Input(parametres({ lines: [{ ...PRESTATION, description: '' }, { ...ISOLATION }] }))
    expect(entree.lignes.map((l) => l.designation)).toEqual(['Isolant'])
  })

  it('document d avant la correction : ni matériaux ni frais, aucun champ ajouté (PDF d origine)', () => {
    const entree = buildV2Input(parametres())
    expect(entree.mode_affichage).toBe('bloc')
    expect(entree.lignes.map((l) => l.designation)).toEqual(['Pose carrelage'])
    expect('versionRendu' in entree).toBe(false)
  })
})

describe('PDF V2 — document au rendu complet', () => {
  it('sections Matériaux et Frais annexes, total qui les compte (TTC = HT + TVA de toutes les lignes)', async () => {
    const entree = buildV2Input(parametres({ versionRendu: 2, tvaBreakdown: VENTILATION }))
    const contenu = texte((await generateDevisPdfV2(entree)).output('arraybuffer'))
    expect(contenu).toContain('RIAUX)') // MATÉRIAUX
    expect(contenu).toContain('(FRAIS ANNEXES)')
    expect(contenu).toContain('(Forfait)')
    // HT 945 (600 + 300 + 45), TVA 60 + 69 = 129, TTC 1 074.
    expect(contenu).toContain('(945,00')
    expect(contenu).toContain('(1 074,00')
  })

  it('artisan à TVA : en-têtes hors taxe ; document d avant : en-têtes d origine', async () => {
    const complet = texte((await generateDevisPdfV2(buildV2Input(parametres({ versionRendu: 2, tvaBreakdown: VENTILATION })))).output('arraybuffer'))
    expect(complet).toContain('(PRIX U. HT)')
    expect(complet).toContain('(TOTAL HT)')
    expect(complet).not.toContain('PRIX U. TTC')
    const ancien = texte((await generateDevisPdfV2(buildV2Input(parametres({ tvaBreakdown: VENTILATION })))).output('arraybuffer'))
    expect(ancien).toContain('(PRIX U. TTC)')
    expect(ancien).not.toContain('PRIX U. HT')
  })

  // Les devis tirés d'une intervention avant le 22/12/2026 gardent ces étiquettes dans leur ligne.
  it('étiquettes du catalogue restées dans une ligne : jamais imprimées', async () => {
    const lignes = [{ ...PRESTATION, description: 'Pose carrelage\nSur chape [unit:m2|min:30|max:40] [scope:mo]' }]
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({ lines: lignes })))).output('arraybuffer'))
    expect(contenu).toContain('(Sur chape)')
    expect(contenu).not.toContain('scope')
  })

  it('franchise en base : en-têtes « PRIX U. / TOTAL » inchangés', async () => {
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({ versionRendu: 2, tvaEnabled: false })))).output('arraybuffer'))
    expect(contenu).toContain('(PRIX U.)')
    expect(contenu).not.toContain('PRIX U. HT')
  })

  it('lignes de TVA : libellé à 118 mm et taux à virgule ; quantité à virgule', async () => {
    const lignes = [{ ...PRESTATION, tvaRate: 5.5 }]
    const tva = ventilationTvaDocumentArtisan({ lines: lignes }, true)
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({
      versionRendu: 2, lines: lignes, materialLines: [], fraisAnnexes: [], tvaBreakdown: tva,
    })))).output('arraybuffer'))
    const position = /([\d.]+) [\d.]+ Td\s*\(TVA 5,5 % sur 600,00/.exec(contenu)
    expect(position).not.toBeNull()
    expect(Number(position![1])).toBeCloseTo(mmEnPt(118), 1)
    expect(contenu).toContain('(1,5)')
    expect(contenu).not.toContain('(1.5)')
  })

  it('document d avant : libellé TVA et quantité d origine', async () => {
    const lignes = [{ ...PRESTATION, tvaRate: 5.5 }]
    const tva = ventilationTvaDocumentArtisan({ lines: lignes }, true)
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({
      lines: lignes, materialLines: [], fraisAnnexes: [], tvaBreakdown: tva,
    })))).output('arraybuffer'))
    const position = /([\d.]+) [\d.]+ Td\s*\(TVA 5\.5% sur 600,00/.exec(contenu)
    expect(position).not.toBeNull()
    expect(Number(position![1])).toBeCloseTo(mmEnPt(148.15), 1)
    expect(contenu).toContain('(1.5)')
  })

  it('le libellé TVA ne touche plus le montant, même à six chiffres', () => {
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
    const libelle = pdf.getTextWidth('TVA 5,5 % sur 999 999,99 €')
    pdf.setFont('helvetica', 'bold')
    const montant = pdf.getTextWidth('55 000,00 €')
    expect(118 + libelle).toBeLessThan(188.71 - montant)
    // Avant (libellé à 148,15 mm) : chevauchement dès « TVA 20% sur 1 000,00 € ».
    pdf.setFont('helvetica', 'normal')
    const ancien = pdf.getTextWidth('TVA 20% sur 1 000,00 €')
    pdf.setFont('helvetica', 'bold')
    expect(148.15 + ancien).toBeGreaterThan(188.71 - pdf.getTextWidth('200,00 €'))
  })
})

describe('échéance « fin de mois » : date du calendrier local (dateIsoLocale)', () => {
  it('en heure de Paris, le 31/12 reste le 31/12 (toISOString donnait la veille)', () => {
    const fuseau = process.env.TZ
    process.env.TZ = 'Europe/Paris'
    try {
      const finDeMois = new Date(2026, 11, 31)
      expect(finDeMois.toISOString().slice(0, 10)).toBe('2026-12-30')
      expect(dateIsoLocale(finDeMois)).toBe('2026-12-31')
      expect(dateIsoLocale(new Date(2026, 0, 5))).toBe('2026-01-05')
    } finally {
      process.env.TZ = fuseau
    }
  })
})

describe('libellé de sous-type : pourcentages à virgule pour un document au rendu complet', () => {
  const acompte = { docType: 'facture' as const, factureSubType: 'acompte' as const, acompteOrdre: 1, acompteTotal: 3, acomptePourcentage: 33.33 }
  it('rendu complet : « 33,33 % »', () => {
    expect(buildSubTypeLabel(acompte, false, (n) => String(n).replace('.', ','))).toBe('FACTURE D\'ACOMPTE N°1 sur 3 — 33,33 %')
  })
  it('document d avant : libellé d origine', () => {
    expect(buildSubTypeLabel(acompte, false)).toBe('FACTURE D\'ACOMPTE N°1 sur 3 — 33.33%')
  })
})

describe('PDF V2 portugais — livre resolução (28/11/2026)', () => {
  it('plus de délai de 7 jours sans paiement (règle française) : paiement proportionnel, art. 15.º du DL 24/2014', async () => {
    const entree = { ...buildV2Input(parametres({ isHorsEtablissement: true })), locale: 'pt' as const }
    const contenu = texte((await generateDevisPdfV2(entree)).output('arraybuffer'))
    expect(contenu).not.toContain('7 dias')
    expect(contenu).toContain('art. 15.')
    expect(contenu).toContain('proporcional')
  })
})

// Devis artisan (03/12/2026, « Corrige côté artisan ») : la date saisie dans « Date début prestation » / « Início dos
// trabalhos » est le début des travaux ; la case du PDF le dit. Une facture garde « DATE PRESTATION ».
// (Les lettres accentuées sont encodées à part par jsPDF : on lit la fin du libellé.)
describe('PDF V2 — case du début des travaux sur un devis', () => {
  it('devis français : « DÉBUT DES TRAVAUX » avec la date saisie, plus « DATE PRESTATION »', async () => {
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({ prestationDate: '2026-12-10' })))).output('arraybuffer'))
    expect(contenu).toContain('BUT DES TRAVAUX)')
    expect(contenu).toContain('(10/12/2026)')
    expect(contenu).not.toContain('(DATE PRESTATION)')
  })

  // Libellé prêt mais pas encore atteint en ligne : au 03/12/2026, aucun appelant ne passe `locale: 'pt'` au PDF V2.
  it('devis portugais (locale « pt » fournie) : « INÍCIO DOS TRABALHOS »', async () => {
    const entree = { ...buildV2Input(parametres({ prestationDate: '2026-12-10' })), locale: 'pt' as const }
    const contenu = texte((await generateDevisPdfV2(entree)).output('arraybuffer'))
    expect(contenu).toContain('CIO DOS TRABALHOS)')
    expect(contenu).not.toContain('DATA DA PRESTA')
  })

  it('facture : la case reste « DATE PRESTATION »', async () => {
    const contenu = texte((await generateDevisPdfV2(buildV2Input(parametres({ docType: 'facture', docNumber: 'FACT-2026-080', prestationDate: '2026-12-10' })))).output('arraybuffer'))
    expect(contenu).toContain('(DATE PRESTATION)')
    expect(contenu).not.toContain('BUT DES TRAVAUX)')
  })
})

// Note plus longue que la place restante (23/12/2026). La colonne des conditions était écrite d'un trait : la fin de la note,
// les pénalités de retard et l'escompte sortaient sous le bas de la page, ou se mêlaient au pied légal quand il reste sur la
// même page (facture, client professionnel). Positions lues avec pdf.js, en points depuis le bas de la page.
describe('PDF V2 — note plus longue que la place restante', () => {
  const MOTS = Array.from({ length: 150 }, (_, i) => `precision${i + 1}`)
  const NOTE_LONGUE = MOTS.join(' ') // 1 900 caractères
  const TEXTES = {
    fr: { retard: 'Pénalités de retard : ', escompte: 'Aucun escompte accordé', pied: 'Entrepreneur individuel (EI).', page: 'Page', accord: 'BON POUR ACCORD', signature: 'Signature :', retractation: 'DROIT DE RÉTRACTATION' },
    pt: { retard: 'Juros de mora: ', escompte: 'Sem desconto', pied: 'Trabalhador independente (Recibos Verdes).', page: 'Página', accord: 'ACEITAÇÃO', signature: 'Assinatura:', retractation: 'DIREITO DE LIVRE RESOLUÇÃO' },
  }

  async function produire(notes: string, surcharges: Partial<BuildV2InputParams> = {}): Promise<ArrayBuffer> {
    const entree = buildV2Input(parametres({ versionRendu: 2, tvaEnabled: false, materialLines: [], fraisAnnexes: [], notes, ...surcharges }))
    return (await generateDevisPdfV2(entree)).output('arraybuffer')
  }
  const pagesDuDocument = async (notes: string, surcharges: Partial<BuildV2InputParams> = {}) => lirePdf(new Uint8Array(await produire(notes, surcharges)))
  const trouver = (page: Texte[], debut: string) => page.find((m) => lu(m.str).startsWith(debut))
  /** Rang des pages où un texte commence ainsi. */
  const pagesDe = (pages: Texte[][], debut: string) => pages.flatMap((p, i) => (trouver(p, debut) ? [i + 1] : []))

  const ECHEANCIER: Partial<BuildV2InputParams> = { acomptesEnabled: true, acomptes: [{ id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 30, declencheur: 'À la signature' }] }

  /** Note entière et dans l'ordre, puis retard et escompte ; rien au bas de la page ni sur le filet du pied légal. */
  function rienDePerdu(pages: Texte[][], langue: 'fr' | 'pt') {
    const t = TEXTES[langue]
    const colonne = pages.map((p) => p.filter((m) => /precision\d/.test(m.str) || [t.retard, t.escompte].some((d) => lu(m.str).startsWith(d))))
    expect(colonne.flat().map((m) => m.str).join(' ').match(/precision\d+/g)).toEqual(MOTS)
    expect(colonne.flat().slice(-2).map((m) => lu(m.str))).toEqual([expect.stringMatching(`^${t.retard}`), expect.stringMatching(`^${t.escompte}`)])
    colonne.forEach((lignes, i) => {
      const pied = trouver(pages[i], t.pied)
      const bas = pied ? pied.y + mmEnPt(3) : mmEnPt(15)
      for (const m of lignes) expect(m.y, `« ${lu(m.str)} », page ${i + 1}`).toBeGreaterThan(bas)
    })
    expect(pages.map((p) => p.map((m) => lu(m.str)).filter((s) => s.startsWith(`${t.page} `)))).toEqual(pages.map((_, i) => [`${t.page} ${i + 1}/${pages.length}`]))
  }

  it.each(['fr', 'pt'] as const)('devis (%s) : la suite de la note passe page 2, avec le pied légal ; signature page 1, rétractation à la fin', async (langue) => {
    const t = TEXTES[langue]
    const pages = await pagesDuDocument(NOTE_LONGUE, { locale: langue, isHorsEtablissement: true })
    rienDePerdu(pages, langue)
    expect(pages).toHaveLength(3)
    expect([pagesDe(pages, t.accord), pagesDe(pages, t.signature)[0], pagesDe(pages, t.pied), pagesDe(pages, t.retractation)]).toEqual([[1], 1, [2], [3]])
  })

  it.each(['fr', 'pt'] as const)('facture (%s) : même répartition, sans page de rétractation', async (langue) => {
    const pages = await pagesDuDocument(NOTE_LONGUE, { locale: langue, docType: 'facture', docNumber: 'FACT-2026-081' })
    rienDePerdu(pages, langue)
    expect(pages).toHaveLength(2)
    expect(pagesDe(pages, TEXTES[langue].pied)).toEqual([2])
  })

  it('échéancier de paiement : sous la fin de la note, au-dessus du pied légal', async () => {
    const pages = await pagesDuDocument(NOTE_LONGUE, { isHorsEtablissement: true, ...ECHEANCIER })
    rienDePerdu(pages, 'fr')
    const echeancier = trouver(pages[1], 'ÉCHÉANCIER DE PAIEMENT')!
    expect(echeancier.y).toBeLessThan(trouver(pages[1], TEXTES.fr.escompte)!.y)
    expect(trouver(pages[1], 'Acompte 1 : 30%')!.y).toBeGreaterThan(trouver(pages[1], TEXTES.fr.pied)!.y)
  })

  it('client professionnel avec échéancier : le pied légal suit l échéancier page 2, la note garde toute la hauteur de la page 1', async () => {
    const surcharges = { clientSiret: '98765432101234', ...ECHEANCIER }
    const [sansNote, pages] = [await pagesDuDocument('', surcharges), await pagesDuDocument(MOTS.slice(0, 16).join('\n'), surcharges)]
    expect(trouver(pages[0], TEXTES.fr.escompte)!.y).toBeCloseTo(trouver(sansNote[0], TEXTES.fr.escompte)!.y - mmEnPt(2) - 16 * 13, 0)
    expect(pagesDe(pages, TEXTES.fr.pied)).toEqual([2])
  })

  it('cadre « Bon pour accord » : jusqu au bas de la colonne, sans sortir de la page', async () => {
    const octets = await produire(NOTE_LONGUE, { isHorsEtablissement: true })
    // Dernier rectangle de la page 1 : « x y largeur hauteur re », la hauteur est négative.
    const [y, hauteur] = [...texte(octets).split('endstream')[0].matchAll(/ ([\d.-]+) [\d.-]+ ([\d.-]+) re$/gm)].at(-1)!.slice(1).map(Number)
    const derniereLigne = (await lirePdf(new Uint8Array(octets)))[0].filter((m) => /^precision/.test(m.str)).at(-1)!
    expect(derniereLigne.y - (y + hauteur)).toBeGreaterThan(0)
    expect(derniereLigne.y - (y + hauteur)).toBeLessThan(13)
  })

  it('conditions déjà en page 2 : le cadre reste à leur hauteur, la suite de la note passe page 3', async () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({ ...PRESTATION, id: i + 1 }))
    const pages = await pagesDuDocument(MOTS.slice(0, 75).join('\n'), { isHorsEtablissement: true, lines })
    expect([TEXTES.fr.accord, 'precision', TEXTES.fr.retard, TEXTES.fr.pied].map((d) => pagesDe(pages, d))).toEqual([[2], [2, 3], [3], [3]])
    expect(trouver(pages[1], TEXTES.fr.accord)!.y).toBeCloseTo(trouver(pages[1], 'CONDITIONS')!.y, 0)
  })

  it('note de plusieurs pages (retours à la ligne et lignes vides) : tout est imprimé', async () => {
    const pages = await pagesDuDocument(MOTS.join('\n\n'), { isHorsEtablissement: true })
    rienDePerdu(pages, 'fr')
    expect(pagesDe(pages, TEXTES.fr.pied)).toEqual([pages.length - 1])
  })

  // Lignes de note jusqu'où rien ne change (13 points réservés par ligne, comme avant), puis jusqu'où la colonne tient encore
  // sur la page une fois ce blanc retiré (lignes écrites à 10,35 points) ; une ligne de plus et la suite change de page.
  it.each([
    ['devis (fr)', 'fr', { isHorsEtablissement: true }, 17, 21],
    ['devis (pt)', 'pt', { isHorsEtablissement: true }, 18, 21],
    ['facture (fr)', 'fr', { docType: 'facture' }, 17, 22],
    ['facture (pt)', 'pt', { docType: 'facture' }, 17, 21],
    ['client professionnel', 'fr', { clientSiret: '98765432101234' }, 13, 16],
  ] as const)('%s : une note qui tient ne change rien au document ; sinon blanc retiré, puis page suivante', async (_nom, langue, surcharges, inchange, sansBlanc) => {
    const t = TEXTES[langue]
    const documentDe = (lignes: number) => pagesDuDocument(MOTS.slice(0, lignes).join('\n'), { ...surcharges, locale: langue })
    // Tout le document sauf la colonne et le pied de page (le pied légal suit déjà la fin du document).
    const reste = (pages: Texte[][]) => pages.map((p) => p.filter((m) => m.y > mmEnPt(24) && !['precision', t.retard, 'Indemnité forfaitaire', t.escompte].some((d) => lu(m.str).startsWith(d))))
    const sansNote = await documentDe(0)
    for (const [lignes, points, marge] of [[1, 13, 0.5], [inchange, 13, 0.5], [inchange + 1, 10.35, 5], [sansBlanc, 10.35, 5]]) {
      const pages = await documentDe(lignes)
      expect(reste(pages), `${lignes} lignes`).toEqual(reste(sansNote))
      const [derniere, pied] = [trouver(pages[0], t.escompte)!, trouver(pages[0], t.pied)]
      expect(derniere.y, `${lignes} lignes`).toBeCloseTo(trouver(sansNote[0], t.escompte)!.y - mmEnPt(2) - lignes * points, 0)
      expect(derniere.y, `${lignes} lignes`).toBeGreaterThan(pied ? pied.y + mmEnPt(3) : mmEnPt(marge))
    }
    expect(await documentDe(sansBlanc + 1)).toHaveLength(sansNote.length + 1)
  })
})
