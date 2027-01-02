// Encadrés « DESTINATAIRE » et « ÉMETTEUR » du PDF BTP (lib/pdf/devis-pdf-v3.ts) :
// leur hauteur est mesurée sur les lignes réellement dessinées. Avant, une adresse
// longue (coupée sur 2 lignes) ou la TVA intra de l'autoliquidation faisait déborder
// le texte sous l'encadré, et « Lieu : … » disparaissait sans adresse d'intervention.
// Côté émetteur, une adresse trop longue sortait de l'encadré (28/11/2026), et une
// fatura portugaise y répétait registo et capital, déjà dans le pied légal.
import { describe, it, expect, beforeAll, vi } from 'vitest'
import {
  estAlvaraPt, generateDevisPdfV3, mentionRcsRm, mentionRegistoPt, raisonSocialeAvecForme, typographiePt, type PdfV3Input,
} from '@/lib/pdf/devis-pdf-v3'
import fr from '@/locales/fr.json'
import { textesPdfV3 } from './helpers/entree-pdf-v3'

const t = (cle: string): string => {
  const valeur = cle.split('.').reduce<unknown>((noeud, part) => (noeud as Record<string, unknown> | undefined)?.[part], fr)
  return typeof valeur === 'string' ? valeur : cle
}

beforeAll(() => {
  vi.stubGlobal('open', vi.fn())
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})

const SIRET_CLIENT = '13119725300019'
const ligne = { id: 1, description: 'Ravalement de façade', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 0, totalHT: 1000 }

function entree(surcharge: Partial<PdfV3Input> = {}): PdfV3Input {
  return {
    action: 'preview', locale: 'fr',
    localeFormats: { currencyFormat: (n: number) => `${n.toFixed(2)} €`, taxLabel: 'TVA' },
    t, docType: 'facture', docNumber: 'FACT-2026-040', docTitle: 'Ravalement', docDate: '2026-10-17',
    docValidity: 30, prestationDate: '', executionDelay: '', companyStatus: 'sas', companyName: 'SOUS-TRAITANT BTP',
    companySiret: '', companyAddress: '1 rue A 13001 Marseille', companyRCS: '', companyCapital: '', companyPhone: '',
    companyEmail: '', tvaEnabled: true, tvaNumber: '', insuranceName: '', insuranceNumber: '', insuranceCoverage: '',
    insuranceType: 'rc_pro', decennaleEligibility: 'never', mediatorName: '', mediatorUrl: '', isHorsEtablissement: false,
    clientName: 'Entreprise Générale du Sud', clientEmail: 'travaux@entreprise-generale-du-sud.example',
    clientAddress: 'Cabinet Exemplaire, service des copropriétés, 10 cours Jean Exemple 13006 Marseille',
    clientPhone: '04 91 00 00 00', clientSiret: SIRET_CLIENT, clientType: 'professionnel',
    interventionAddress: 'Résidence Les Terrasses du Vieux-Port, 12 boulevard Charles Livon 13007 Marseille',
    interventionBatiment: 'B', interventionEtage: '3', interventionEspacesCommuns: 'hall et cage d\'escalier',
    interventionExterieur: 'façade sur cour',
    companyAPE: '', paymentMode: 'Virement bancaire', paymentDue: '30 jours', paymentCondition: '', discount: '',
    penaltyRate: '', recoveryFee: '40 €', iban: '', bic: '',
    lines: [ligne], laborLines: [ligne], materialLines: [], fraisLines: [], linesName: 'Travaux', customTables: [],
    subtotalHT: 1000, totalTTC: 1000, tvaBreakdown: [], regimeTva: 'autoliquidation_btp',
    acomptesEnabled: false, acomptes: [], notes: '', sourceDevisRef: null, signatureData: null,
    attachedRapport: null, selectedPhotos: [], artisan: null, ptFiscalData: null,
    svgToImageDataUrl: async () => '', fetchFreshLogo: async () => null,
    ...surcharge,
  } as PdfV3Input
}

/** Flux de contenu de la page 1 (PDF jsPDF non compressé). */
async function page1(input: PdfV3Input): Promise<string> {
  const { pdfArrayBuffer } = await generateDevisPdfV3(input)
  const pdf = Buffer.from(pdfArrayBuffer).toString('latin1')
  const contenu = pdf.match(/\/Type \/Page\b[^>]*?\/Contents (\d+) 0 R/)?.[1]
    ?? pdf.match(/\/Contents (\d+) 0 R/)?.[1]
  const objet = pdf.match(new RegExp(`\\n${contenu} 0 obj[\\s\\S]*?stream\\r?\\n([\\s\\S]*?)endstream`))
  return objet?.[1] ?? ''
}

/** Encadré destinataire : le rectangle gris (rempli et bordé) de droite du bloc émetteur / destinataire. */
function encadreDestinataire(page: string): { haut: number; bas: number; gauche: number; droite: number } {
  const rects = [...page.matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) (-[\d.]+) re\nB$/gm)].map(m => m.slice(1, 5).map(Number))
  // Le premier couple de rectangles de même hauteur posés côte à côte = émetteur puis destinataire
  const [, dest] = rects
  return { haut: dest[1], bas: dest[1] + dest[3], gauche: dest[0], droite: dest[0] + dest[2] }
}

/** Ordonnée PDF (points) du texte qui contient `fragment`. */
function ordonnee(page: string, fragment: string): number {
  const i = page.indexOf(fragment)
  if (i < 0) return NaN
  const td = [...page.slice(0, i).matchAll(/(-?[\d.]+) (-?[\d.]+) Td/g)].pop()
  return Number(td?.[2])
}

describe('PDF V3 — encadré destinataire', () => {
  it('adresses longues + autoliquidation : la dernière ligne (TVA intra) reste dans l\'encadré', async () => {
    const page = await page1(entree())
    const cadre = encadreDestinataire(page)
    const yTva = ordonnee(page, '(TVA Intra. : FR')
    // Dernière ligne = 14 pt d'interligne + 12 pt de marge au-dessus du bord bas (y PDF vers le haut) :
    // une seule ligne oubliée dans la mesure ramènerait l'écart à 12 pt
    expect(yTva - cadre.bas).toBeCloseTo(26, 0)
    expect(yTva).toBeLessThan(cadre.haut)
    // Pas de chevauchement : la ligne précédente (SIRET) est 14 pt plus haut
    expect(ordonnee(page, '(SIRET : ') - yTva).toBeCloseTo(14, 0)
    // Les deux adresses longues sont bien coupées sur plusieurs lignes
    expect(page).toMatch(/\(Adresse : Cabinet Exemplaire[^)]*\) Tj\s*T\*/)
    expect(page).toMatch(/\(Intervention : R[^)]*\) Tj\s*T\*/)
  })

  it('« Lieu : … » est imprimé même sans adresse d\'intervention', async () => {
    const page = await page1(entree({ interventionAddress: '', interventionBatiment: '', interventionEtage: '' }))
    expect(page).toContain('(Lieu : Espaces communs, hall et cage d\'escalier) Tj')
    expect(page).toContain('Lieu : Ext')
    const cadre = encadreDestinataire(page)
    expect(ordonnee(page, '(TVA Intra. : FR') - cadre.bas).toBeCloseTo(26, 0)
  })

  it('« Lieu : … » trop long est coupé à la largeur de l\'encadré', async () => {
    const page = await page1(entree({
      interventionEspacesCommuns: 'hall d\'entrée, cage d\'escalier A et B, local vélos et local poubelles du rez-de-chaussée',
    }))
    expect(page).toMatch(/\(Lieu : Espaces communs, hall[^)]*\) Tj\s*T\*/)
    const cadre = encadreDestinataire(page)
    expect(ordonnee(page, '(TVA Intra. : FR') - cadre.bas).toBeCloseTo(26, 0)
  })

  it('un nom de client trop long est coupé au lieu de sortir de l\'encadré', async () => {
    const nom = 'Syndicat des copropriétaires de la Résidence Les Terrasses du Vieux-Port'
    const page = await page1(entree({ clientName: nom }))
    expect(page).not.toContain(`(${nom}) Tj`)
    expect(page).toMatch(/\(Syndicat des copropri[^)]*\) Tj\s*T\*/)
  })

  it('destinataire ordinaire : encadré inchangé (une ligne par champ)', async () => {
    const page = await page1(entree({
      clientAddress: '10 cours Jean Exemple 13006 Marseille', interventionAddress: '', interventionBatiment: '',
      interventionEtage: '', interventionEspacesCommuns: '', interventionExterieur: '', regimeTva: 'classique',
    }))
    expect(page).toContain('(Adresse : 10 cours Jean Exemple) Tj')
    expect(page).not.toContain('Lieu :')
  })
})

/** Encadré émetteur : le premier rectangle gris (rempli et bordé) du bloc émetteur / destinataire. */
function encadreEmetteur(page: string): { haut: number; bas: number } {
  const [em] = [...page.matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) (-[\d.]+) re\nB$/gm)].map(m => m.slice(1, 5).map(Number))
  return { haut: em[1], bas: em[1] + em[3] }
}

/** Taille de police (Tf) en vigueur au texte qui contient `fragment`. */
function taillePolice(page: string, fragment: string): number {
  const i = page.indexOf(fragment)
  return Number([...page.slice(0, i).matchAll(/\/F\d+ ([\d.]+) Tf/g)].pop()?.[1])
}

/** Tout le texte dessiné, toutes pages, chaînes mises bout à bout. */
const texteComplet = async (input: PdfV3Input): Promise<string> => (await textesPdfV3(input)).join(' ')

// Fatura d'une société portugaise (données fictives) : la morada de l'émetteur est plus large que l'encadré.
const MORADA_LONGA = 'Avenida do Exemplo Imaginario, 109, Bloco B, 6.o Dto. Frente, 4000-000 Porto'
const REGISTO = 'CRC do Porto, matricula n.o 123456789'

function entreePt(surcharge: Partial<PdfV3Input> = {}): PdfV3Input {
  return entree({
    locale: 'pt', docNumber: 'FA-2026-001', docTitle: 'Reparacao do beirado', companyStatus: 'lda',
    companyName: 'CONSTRUCOES EXEMPLO, LDA', companyAddress: MORADA_LONGA, companySiret: '123456789',
    companyRCS: REGISTO, companyAPE: '41000-R4', companyCapital: '5.000,00', companyPhone: '+351 900 000 000',
    companyEmail: 'geral@example.com', clientName: 'Cliente Exemplo', clientAddress: 'Rua Exemplo, 1, 4000-000 Porto',
    clientEmail: '', clientPhone: '', clientSiret: '', clientType: 'particulier', interventionAddress: '',
    interventionBatiment: '', interventionEtage: '', interventionEspacesCommuns: '', interventionExterieur: '',
    regimeTva: 'classique',
    ...surcharge,
  })
}

describe('PDF V3 — encadré émetteur', () => {
  it('une morada trop longue va à la ligne, en 10 pt, au lieu de sortir de l\'encadré', async () => {
    const page = await page1(entreePt())
    expect(page).not.toContain(`(Morada: ${MORADA_LONGA}) Tj`)
    expect(page).toMatch(/\(Morada: Avenida do Exemplo[^)]*\) Tj\s*T\*\s*\([^)]*Porto\) Tj/)
    // Avant : rétrécie jusqu'à 8 pt, puis débordement sur la colonne du destinataire
    expect(taillePolice(page, '(Morada: Avenida')).toBe(10)
    // La hauteur de l'encadré compte les deux lignes : la dernière ligne (CAE) garde 14 pt d'interligne
    // + 12 pt de marge au-dessus du bord bas
    const cadre = encadreEmetteur(page)
    expect(ordonnee(page, '(CAE: 41000-R4) Tj') - cadre.bas).toBeCloseTo(26, 0)
  })

  it('document portugais : ni registo ni capital dans l\'encadré, tous deux dans le pied légal', async () => {
    const texte = await texteComplet(entreePt())
    const encadre = texte.slice(texte.indexOf('EMITENTE'), texte.indexOf('DESTINAT'))
    expect(encadre).not.toContain('CRC do Porto')
    expect(encadre).not.toContain('Capital')
    expect(encadre).toContain('NIF: 123456789')
    expect(encadre).toContain('CAE: 41000-R4')
    expect(texte).toContain(`Registo comercial: ${REGISTO}.`)
    expect(texte).toContain('Capital social: 5.000,00 EUR.')
  })

  it('document portugais : le pied légal dit NIF et CAE, pas SIRET ni APE', async () => {
    const texte = await texteComplet(entreePt())
    expect(texte).toContain(` NIF: 123456789. Registo comercial: ${REGISTO}. CAE: 41000-R4.`)
    expect(texte).not.toMatch(/SIRET|APE :/)
  })

  it('registo du pied légal : cas limites', () => {
    expect(mentionRegistoPt('')).toBe('')
    expect(mentionRegistoPt(' . ')).toBe('')
    expect(mentionRegistoPt('...')).toBe('')
    expect(mentionRegistoPt('Porto 123 .')).toBe('Registo comercial : Porto 123.')
    expect(mentionRegistoPt('CRC do Porto 123..')).toBe('Registo comercial : CRC do Porto 123.')
    expect(mentionRegistoPt('RM CRC do Porto 123')).toBe('Registo comercial : CRC do Porto 123.')
    expect(mentionRegistoPt('CRC Lisboa, Alvara 999')).toBe('Registo comercial : CRC Lisboa, Alvara 999.')
    expect(mentionRegistoPt('IMPIC 12345')).toBe('Alvará : IMPIC 12345.')
    expect(mentionRegistoPt('Conservatória do Porto 12345')).toBe('Conservatória do Porto 12345.')
    // Linéaire : une longue suite de points ne bloque pas (l'ancienne regex /\.+$/ était quadratique)
    expect(mentionRegistoPt(`${'.'.repeat(50_000)}x`)).toMatch(/^Registo comercial : \.+x\.$/)
    expect([estAlvaraPt('Alvara n.o 12345-PUB'), estAlvaraPt('IMPIC 12345'), estAlvaraPt('CRC Lisboa, Alvara 999'), estAlvaraPt('')])
      .toEqual([true, true, false, false])
  })

  it('un alvará est imprimé dans le cadre émetteur (Lei 41/2015, art. 17.º), pas répété au pied légal', async () => {
    const texte = await texteComplet(entreePt({ companyRCS: 'Alvara n.o 12345-PUB' }))
    const encadre = texte.slice(texte.indexOf('EMITENTE'), texte.indexOf('DESTINAT'))
    expect(encadre).toContain('Alvara n.o 12345-PUB')
    expect(texte.match(/Alvara n\.o 12345-PUB/g)).toHaveLength(1)
    expect(texte).not.toContain('Registo comercial')
  })

  it('document français : RCS et capital au pied légal (plus dans l\'encadré), adresse courte sur une ligne', async () => {
    const entreeFr = entree({ companyRCS: 'RCS Marseille 123 456 789', companyCapital: '10 000', companySiret: '12345678900011' })
    const page = await page1(entreeFr)
    expect(page).not.toContain('(RCS Marseille : 123456789) Tj')
    expect(page).not.toContain('(Capital : 10 000 EUR) Tj')
    expect(page).toContain('(Adresse : 1 rue A) Tj')
    expect(page).toContain('(Ville : 13001 Marseille) Tj')
    const texte = await texteComplet(entreeFr)
    expect(texte).toContain('SIRET : 12345678900011. RCS Marseille : 123456789.')
    expect(texte).toContain('Capital social : 10 000 EUR.')
  })

  it('mention RCS / RM : mise en forme d\'avant, préfixe déduit du statut', () => {
    expect(mentionRcsRm('RCS Marseille 123 456 789', 'sas')).toBe('RCS Marseille : 123456789')
    expect(mentionRcsRm('123 456 789 Aix-en-Provence', 'sarl')).toBe('RCS Aix-en-Provence : 123456789')
    expect(mentionRcsRm('123 456 789', 'ei')).toBe('RM : 123456789')
    expect(mentionRcsRm('123 456 789 R.C.S. Aix-en-provence', 'sas')).toBe('123 456 789 R.C.S. Aix-en-provence')
    expect(mentionRcsRm('RCS Paris B 123 456 789', 'sas')).toBe('RCS Paris B : 123456789')
    expect(mentionRcsRm('  ', 'sas')).toBe('')
    // SIREN copié-collé avec espaces insécables, point final : même mise en forme
    expect(mentionRcsRm(`RCS Marseille 123${String.fromCharCode(0xa0)}456${String.fromCharCode(0xa0)}789`, 'sas')).toBe('RCS Marseille : 123456789')
    expect(mentionRcsRm('RCS Marseille B 123 456 789.', 'sas')).toBe('RCS Marseille B : 123456789')
  })

  it('typographie portugaise linéaire : une longue suite d\'espaces ne bloque pas', () => {
    expect(typographiePt('Morada : Rua A, 1 ; NIF : 123')).toBe('Morada: Rua A, 1 ; NIF: 123')
    expect(typographiePt('Hora 10:30 e https://example.com')).toBe('Hora 10:30 e https://example.com')
    const debut = performance.now()
    typographiePt(`${' '.repeat(80_000)}x`)
    expect(performance.now() - debut).toBeLessThan(200)
  })

  it('un alvará long va à la ligne dans le cadre au lieu d\'en sortir ; un certificado IMPIC garde son libellé', async () => {
    const alvara = 'Alvara de Empreiteiro de Obras Publicas n.o 12345-PUB, classes 1 a 4, categorias 1 e 2'
    const page = await page1(entreePt({ companyRCS: alvara }))
    expect(page).toMatch(/\(Alvara de Empreiteiro[^)]*\) Tj\s*T\*/)
    const cadre = encadreEmetteur(page)
    expect(ordonnee(page, '(CAE: 41000-R4) Tj') - cadre.bas).toBeCloseTo(26, 0)
    expect(mentionRegistoPt('Certificado IMPIC n.o 999')).toBe('Certificado IMPIC n.o 999.')
    expect(estAlvaraPt('Certificado IMPIC n.o 999')).toBe(true)
  })

  it('raison sociale : forme juridique sans doublon ni parenthèses imbriquées', () => {
    expect(raisonSocialeAvecForme('VITFIX CONSTRUÇÕES, LDA', 'lda', 'Sociedade por Quotas (Lda.)')).toBe('VITFIX CONSTRUÇÕES, LDA')
    expect(raisonSocialeAvecForme('Exemplo Unipessoal, Lda.', 'unipessoal', 'Unipessoal Lda.')).toBe('Exemplo Unipessoal, Lda.')
    expect(raisonSocialeAvecForme('Construções Exemplo', 'lda', 'Sociedade por Quotas (Lda.)')).toBe('Construções Exemplo — Sociedade por Quotas (Lda.)')
    expect(raisonSocialeAvecForme('TRAVAUX EXEMPLE', 'sas', 'SAS')).toBe('TRAVAUX EXEMPLE (SAS)')
    expect(raisonSocialeAvecForme('TRAVAUX EXEMPLE SAS', 'sas', 'SAS')).toBe('TRAVAUX EXEMPLE SAS')
    expect(raisonSocialeAvecForme('Jean Martin', 'ei', 'Entreprise Individuelle (EI)')).toBe('Jean Martin EI')
    expect(raisonSocialeAvecForme('Exemplo, S.A.', 'sa', 'Sociedade Anónima (SA)')).toBe('Exemplo, S.A.')
    // Mention légale qui ne doit pas disparaître : « Unipessoal » (art. 270.º-B CSC), « EI » (art. R. 526-27 C. com.)
    expect(raisonSocialeAvecForme('Exemplo, Lda', 'unipessoal', 'Unipessoal Lda.')).toBe('Exemplo, Lda (Unipessoal Lda.)')
    expect(raisonSocialeAvecForme('Jean Martin Entreprise Individuelle', 'ei', 'Entreprise Individuelle (EI)')).toBe('Jean Martin Entreprise Individuelle EI')
    expect(raisonSocialeAvecForme('Jean Martin EI', 'ei', 'Entreprise Individuelle (EI)')).toBe('Jean Martin EI')
  })

  it('document français : une adresse un peu large est rétrécie sur une ligne, comme avant', async () => {
    const page = await page1(entree({ companyAddress: '1234 avenue du Marechal de Lattre de Tassigny 13001 Marseille' }))
    expect(page).toContain('(Adresse : 1234 avenue du Marechal de Lattre de Tassigny) Tj')
    expect(taillePolice(page, '(Adresse : 1234')).toBeLessThan(10)
  })

  it('document français : une adresse trop large même en 8 pt va à la ligne en 10 pt', async () => {
    const page = await page1(entree({
      companyAddress: 'Zone artisanale des Exemples, batiment C, lot 12, 1250 chemin du Vallon des Exemples 13001 Marseille',
    }))
    expect(page).toMatch(/\(Adresse : Zone artisanale[^)]*\) Tj\s*T\*/)
    expect(taillePolice(page, '(Adresse : Zone')).toBe(10)
  })

  it('un nom de société sur trois lignes agrandit l\'encadré au lieu de déborder', async () => {
    const page = await page1(entreePt({
      companyName: 'CONSTRUCOES E REABILITACAO DO EXEMPLO IMAGINARIO DO NORTE E CENTRO',
      companyAddress: 'Rua A, 1', companyPhone: '', companyEmail: '', companySiret: '', companyAPE: '41000-R4',
    }))
    expect(page).toMatch(/Tj\s*T\*\s*\([^)]*\) Tj\s*T\*/) // au moins trois lignes de nom
    const cadre = encadreEmetteur(page)
    expect(ordonnee(page, '(CAE: 41000-R4) Tj') - cadre.bas).toBeGreaterThanOrEqual(25.5)
  })
})
