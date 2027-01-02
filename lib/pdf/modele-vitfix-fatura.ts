/**
 * Factures de la société de la marque Vitfix (fiche VITFIX_SOCIETE_PROFIL_ID) au design des faturas qu'elle fait hors du
 * logiciel : fatura, fatura de adiantamento, de situação et nota de crédito, en PT-PT.
 *
 * Même mise en page que l'orçamento (lib/pdf/modele-vitfix-orcamento.ts), dont cette classe hérite : en-tête centré,
 * Emitente | Destinatário, cases, tableau jaune, totaux, encadré. Ce qui change :
 *  - cases Data de emissão, Vencimento, Data da prestação, Referência, IVA (quatre au plus) ;
 *  - total « a pagar », sauf sur une nota de crédito, dont les montants sont négatifs ;
 *  - encadré : motif d'une nota de crédito, mention d'IVA, orçamento d'origine, relatório joint ; absent sans contenu ;
 *  - Pagamento | Condições de pagamento à la place de Pagamento | Aceitação, sauf sur une nota de crédito ;
 *  - pied légal collé en bas de la dernière page, sur une colonne étroite : à sa droite, une fatura certifiée porte
 *    l'ATCUD et le QR code, et dessous la mention du programme certifié (`certificacaoAt`, données d'InvoiceXpress
 *    seulement : lib/invoicexpress/societes.ts) ; l'ATCUD est répété au pied des autres pages. Vitfix Pro n'étant pas
 *    certifié par l'AT, rien d'autre n'y est imprimé (ptFiscalData est refusé par le V3).
 * Une facture ne montre que ce qui est saisi : pas de pointillés à remplir à la main. Ses notes ne sont pas imprimées, comme
 * au modèle par défaut : ce sont celles du devis d'origine ou un texte de Vitfix Pro (échéance de l'acompte, motif de l'avoir).
 */

import { garantiasLegaisPt, penalidadesAtrasoPt, typographiePt, type PdfV3Input } from '@/lib/pdf/devis-pdf-v3'
import {
  chargerImageJpeg,
  chargerOctetsPolice,
  creerAvertisseur,
  enregistrerPolice,
  ligneDeBase,
  somme,
  ESP,
  type Avertir,
  type Fragment,
  type Geometrie,
} from '@/lib/pdf/mise-en-page-gabarit'
import {
  REFERENCE_ORCAMENTO,
  datePt,
  descontoPagamento,
  detalheFatura,
  insecables,
  jurosDeMora,
  modoPagamento,
  pourcentPt,
  textePdf,
  tituloDocumento,
  tituloPersonalizado,
  vencimentoFatura,
} from '@/lib/pdf/modele-method-solucoes'
import {
  ALTURA_UTIL,
  COR,
  DocumentVitfix,
  GEOMETRIE,
  GEOMETRIE_MESURE,
  HAUTEUR_MESURE,
  HAUTEUR_PHOTO,
  LARGEUR,
  MARGE_GAUCHE,
  NORMAL,
  bancoDoBic,
  limparTracos,
  type LigneBloc,
  type Paragraphe,
} from '@/lib/pdf/modele-vitfix-orcamento'
import { portugaliserEntreeV3, tituloPt } from '@/lib/pdf/textes-pdf-v3-pt'
import { atcudImpresso, mencaoProgramaCertificado, type DadosCertificacaoPdf } from '@/lib/invoicexpress/societes'
import { getMentionLegale } from '@/lib/tva-calculator'

type Pdf = import('jspdf').jsPDF
type ConstructeurPdf = typeof import('jspdf').jsPDF
type Foto = Awaited<ReturnType<typeof chargerImageJpeg>>

export { nomFichierMethodSolucoes as nomeFicheiroFaturaVitfix } from '@/lib/pdf/modele-method-solucoes'

/** Place laissée à droite du pied légal (ATCUD et QR code d'une fatura certifiée). */
const LARGEUR_ATCUD = 100
/** QR code d'une fatura certifiée : 30 × 30 mm, en points. */
const LADO_QR = (30 * 72) / 25.4

const avertir = creerAvertisseur('Vitfix', 'vitfix-fatura')
/** Documents de mesure : le document réel signale les mêmes ressources. */
const sansAvertir: Avertir = () => {
  // Rien à signaler ici.
}

class FaturaVitfix extends DocumentVitfix {
  private readonly notaDeCredito: boolean
  /** Orçamento d'une facture standard : champ du document, sinon la ligne « Ref. orçamento: » que Vitfix Pro écrit dans les notes. */
  private readonly orcamento: string
  /** Document d'origine : parent d'un adiantamento ou d'une nota de crédito, sinon l'orçamento. */
  private readonly referencia: string
  /** Page qui porte le QR (la dernière) ; 0 tant qu'il n'est pas dessiné. */
  private paginaQr = 0

  constructor(
    pdf: Pdf, police: string, e: PdfV3Input, geo: Geometrie, compacto: boolean,
    private readonly certificacao: DadosCertificacaoPdf | null,
  ) {
    super(pdf, police, e, geo, compacto, null)
    this.notaDeCredito = e.factureSubType === 'avoir'
    // Un acompte repassé en facture standard dans l'éditeur garde son ancien parent : il n'est lu que là où il compte.
    const parent = e.factureSubType === 'acompte' || this.notaDeCredito ? textePdf(e.parentInvoiceNumber).trim() : ''
    const citado = textePdf(e.notes).split('\n').map((l) => REFERENCE_ORCAMENTO.exec(l.trim())?.[1]?.trim()).find(Boolean)
    this.orcamento = parent ? '' : textePdf(e.sourceDevisRef).trim() || citado || ''
    this.referencia = parent || this.orcamento
    // Section « Adiantamento » d'un acompte : elle répéterait le titre de la facture.
    if (e.factureSubType === 'acompte' && !this.varias && this.seccoes[0]) this.seccoes[0].titulo = ''
    // Lignes sans titre de section : 1, 2, 3 ; sinon A.1, A.2, B.1.
    if (this.semSeccoes()) this.seccoes[0]?.artigos.forEach((a, i) => { a.ref = String(i + 1) })
  }

  desenhar(fotos: Foto[], ancorarRodape: boolean) {
    this.entete()
    this.partes()
    this.meta()
    this.tableau()
    this.totais()
    if (this.paragraphesCondicoes().length > 0) this.condicoes()
    if (!this.notaDeCredito) this.pagamentoCondicoes()
    if (fotos.length > 0) {
      this.espacer(18)
      this.tituloSeccao('Registo fotográfico', HAUTEUR_PHOTO + 3 + 2 * 9.6)
      this.registoFotografico(fotos)
    }
    this.rodapeFatura(ancorarRodape)
  }

  private semSeccoes(): boolean {
    return !this.varias && !this.seccoes[0]?.titulo
  }

  protected tipo(): string {
    return tituloDocumento(this.e)
  }

  /** « Adiantamento n.º 1 de 3 · 50 % · sobre orçamento n.º … · <titre du devis> ». */
  protected projeto(): string {
    const titulo = textePdf(this.e.docTitle).trim()
    const detalhe = this.notaDeCredito && this.referencia && titulo.includes(this.referencia) ? [] : detalheFatura(this.e)
    return [...detalhe, titulo].filter(Boolean).join(' · ')
  }

  protected projetoVazio(): string {
    return ''
  }

  protected linhasEmitente(): LigneBloc[] {
    return super.linhasEmitente().filter((l) => l.valeur)
  }

  protected linhasCliente(): LigneBloc[] {
    const intracom = this.regime === 'autoliquidation_btp' ? textePdf(this.e.tvaIntraPreneur).trim() : ''
    return [...super.linhasCliente(), { rotulo: 'N.º IVA', valeur: intracom }].filter((l) => l.valeur)
  }

  private regimeIva(): string {
    if (this.regime === 'autoliquidation_btp') return 'Autoliquidação'
    if (this.regime === 'franchise_293b') return 'Isento'
    return this.avecIva ? this.taux.map((t) => `${pourcentPt(t)}${ESP}%`).join(' / ') : ''
  }

  protected casesMeta(): Array<[string, string]> {
    const e = this.e
    const cases: Array<[string, string]> = [
      ['Data de emissão', datePt(e.docDate)],
      ['Vencimento', this.notaDeCredito ? '' : vencimentoFatura(e.paymentDue, e.docDate)],
      // Adiantamento : encaissé avant les travaux, sa date de prestation n'est que le jour d'émission.
      ['Data da prestação', e.factureSubType === 'acompte' ? '' : datePt(e.prestationDate)],
      ['Referência', this.referencia],
      ['IVA', this.regimeIva()],
    ]
    return cases.filter(([, valor]) => valor).slice(0, 4)
  }

  protected colunasTabela(): ReturnType<DocumentVitfix['colunasTabela']> {
    return { art: this.semSeccoes() ? 'N.º' : 'Art.', pu: ['P. unit. s/IVA', 88], total: ['Total s/IVA', 76] }
  }

  protected rotulosTotais() {
    return { base: 'Base tributável', total: this.notaDeCredito ? 'Total' : 'Total a pagar' }
  }

  private mencaoIva(): string {
    return textePdf(getMentionLegale(this.regime, 'pt')).trim()
  }

  /** La mention d'IVA est dans l'encadré, pas sous les totaux. */
  protected noteIva(): string {
    return ''
  }

  protected paragraphesCondicoes(): Paragraphe[] {
    const e = this.e
    const paragraphes: Paragraphe[] = []
    const motivo = this.notaDeCredito ? textePdf(e.avoirMotif).trim().replace(/\s*\n\s*/g, ' ') : ''
    if (motivo) paragraphes.push([{ texte: 'Motivo:', gras: true }, { texte: ` ${insecables(motivo)}` }])
    if (this.mencaoIva()) paragraphes.push([{ texte: insecables(this.mencaoIva()) }])
    if (this.orcamento) paragraphes.push([{ texte: insecables(`Fatura relativa ao orçamento n.º ${this.orcamento}.`) }])
    const relatorio = this.notaRelatorio()
    if (relatorio) paragraphes.push(relatorio)
    return paragraphes
  }

  // ── Pagamento | Condições de pagamento ──

  private paragraphesPagamentoFatura(): Fragment[][] {
    const modo = modoPagamento(this.e.paymentMode).curto
    // Autre mode de paiement : l'IBAN reste imprimé s'il est saisi, comme au modèle par défaut.
    if (!this.virement() && !this.iban()) return [[{ texte: modo }]]
    const banco = this.virement() ? bancoDoBic(this.e.bic) : ''
    const paragraphes: Fragment[][] = [[{ texte: insecables([modo, banco].filter(Boolean).join(' · ')) }], [{ texte: `Titular: ${this.nome()}` }]]
    if (this.iban()) {
      paragraphes.push([{ texte: insecables(`IBAN ${this.iban()}`), gras: true }])
      if (this.bic()) paragraphes.push([{ texte: `BIC ${this.bic()}` }])
    }
    if (this.numero()) paragraphes.push([{ texte: 'Descritivo: ' }, { texte: this.numero(), gras: true }])
    if (this.email()) paragraphes.push([{ texte: `Comprovativo para ${this.email()}` }])
    return paragraphes
  }

  private paragraphesCondicoesPagamento(): Fragment[][] {
    const e = this.e
    const vencimento = vencimentoFatura(e.paymentDue, e.docDate)
    return [
      vencimento ? `Vencimento: ${vencimento}.` : '',
      descontoPagamento(e.paymentCondition),
      [penalidadesAtrasoPt(e.clientType === 'professionnel'), jurosDeMora(e.penaltyRate)].filter(Boolean).join(' '),
      'Em caso de contestação, esta deverá ser formulada por escrito no prazo de 8 dias após receção da fatura.',
    ].filter(Boolean).map((texte) => [{ texte: insecables(texte) }])
  }

  private pagamentoCondicoes() {
    const ecart = 10
    const largeurBoite = (LARGEUR - ecart) / 2
    const xInterieur = 0.75 + 11
    const pad = this.esp.piedPad
    const hTitre = 7.4 * NORMAL
    const boites = [
      { titre: 'Pagamento', paragraphes: this.paragraphesPagamentoFatura() },
      { titre: 'Condições de pagamento', paragraphes: this.paragraphesCondicoesPagamento() },
    ].map((b) => ({ titre: b.titre, textes: b.paragraphes.map((p) => this.composer(p, largeurBoite - 2 * xInterieur, 8, COR.texte)) }))
    const contenu = Math.max(...boites.map((b) => hTitre + 5 + somme(b.textes.map((l) => l.length * 11 + 3))))
    const hauteur = 0.75 + pad + contenu + pad + 0.75
    this.placer(this.esp.piedHaut, hauteur)
    boites.forEach((b, i) => {
      const x = MARGE_GAUCHE + i * (largeurBoite + ecart)
      this.cadre(x, this.y, largeurBoite, hauteur, 6)
      let haut = this.y + 0.75 + pad
      this.ecrire(b.titre.toUpperCase(), x + xInterieur, haut + ligneDeBase(hTitre, 7.4), { taille: 7.4, gras: true, couleur: COR.gris, espacement: 1.1 })
      haut += hTitre + 5
      for (const lignes of b.textes) {
        this.dessinerLignes(lignes, x + xInterieur, haut, 11, 8)
        haut += lignes.length * 11 + 3
      }
    })
    this.y += hauteur
    this.finBloc(0)
  }

  // ── Pied légal ──

  private rodapeFatura(ancorar: boolean) {
    const e = this.e
    const nifUe = textePdf(e.tvaNumber).trim()
    const cae = textePdf(e.companyAPE).trim()
    const ral = e.clientType === 'particulier' ? textePdf(e.mediatorName).trim() : ''
    const url = textePdf(e.mediatorUrl).trim()
    const paragrafos = [
      [this.textoRodape(), cae ? `CAE ${cae}` : '', nifUe ? `NIF intracomunitário ${nifUe}` : ''].filter(Boolean).join(' · '),
      [
        typographiePt(garantiasLegaisPt(e.decennaleEligibility)),
        ral ? `Resolução alternativa de litígios (Lei n.º 144/2015): ${ral}${url ? `, ${url}` : ''}.` : '',
      ].filter(Boolean).join(' '),
    ]
    const lignes = paragrafos.flatMap((p) => this.composer([{ texte: insecables(p) }], LARGEUR - LARGEUR_ATCUD, 6.9, COR.gris))
    // Fatura certifiée : colonne de droite = ATCUD (11 pt) puis QR ; la mention du programme certifié (12 pt) passe
    // sous les deux colonnes, elle est plus large que celle du QR.
    const corps = this.certificacao ? Math.max(lignes.length * 9.5, 11 + LADO_QR) : lignes.length * 9.5
    const hauteur = 1.5 + 8 + corps + (this.certificacao ? 12 : 0)
    this.placer(14, hauteur)
    if (ancorar) this.y = this.geo.basPage - hauteur
    this.filet(MARGE_GAUCHE, this.y + 0.75, MARGE_GAUCHE + LARGEUR, COR.texte, 1.5)
    this.dessinerLignes(lignes, MARGE_GAUCHE, this.y + 1.5 + 8, 9.5, 6.9)
    if (this.certificacao) this.blocoCertificacao(this.certificacao, this.y + 1.5 + 8, corps)
    this.y += hauteur
  }

  /** Sur une fatura certifiée, le programme qui l'émet est celui de la mention sous le QR, pas Vitfix Pro. */
  protected textoRodape(): string {
    const texto = super.textoRodape()
    return this.certificacao ? texto.replace('Documento emitido por processamento informático (Vitfix Pro) · ', '') : texto
  }

  /** « ATCUD:… » immédiatement au-dessus du QR, puis les 4 caractères de la signature et le programme certifié. */
  private blocoCertificacao(c: DadosCertificacaoPdf, haut: number, corps: number) {
    const direita = { align: 'droite' as const, largeurZone: LARGEUR }
    this.ecrire(atcudImpresso(c.atcud), MARGE_GAUCHE, haut + 7, { taille: 8, gras: true, couleur: COR.texte, ...direita })
    this.pdf.addImage(c.qrPng, 'PNG', MARGE_GAUCHE + LARGEUR - LADO_QR, haut + 11, LADO_QR, LADO_QR)
    this.ecrire(mencaoProgramaCertificado(c.hash4), MARGE_GAUCHE, haut + corps + 9, { taille: 6.9, couleur: COR.texte, ...direita })
    this.paginaQr = this.pdf.getCurrentPageInfo().pageNumber
  }

  /** L'ATCUD sur toutes les pages (FAQ 4325 de l'AT) ; sur celle du QR, il est au-dessus du QR. */
  finaliser() {
    super.finaliser()
    if (!this.certificacao) return
    const base = this.geo.basPage + (this.geo.pageH - this.geo.basPage) / 2 + 0.3465 * 6.9
    for (let p = 1; p <= this.pdf.getNumberOfPages(); p++) {
      if (p === this.paginaQr) continue
      this.pdf.setPage(p)
      this.ecrire(atcudImpresso(this.certificacao.atcud), MARGE_GAUCHE, base, { taille: 6.9, couleur: COR.gris })
    }
  }
}

/** Dessine une facture au gabarit Vitfix ; `entree` est l'entrée déjà nettoyée du générateur V3. */
export async function rendreFaturaVitfix(JsPdf: ConstructeurPdf, entree: PdfV3Input): Promise<Pdf> {
  // Titres et lignes que Vitfix Pro rédige : traduits et abrégés avant que les tirets longs ne deviennent « · ».
  const docTitle = tituloPersonalizado(tituloPt(textePdf(entree.docTitle)))
    .replace(/^Situação n\.º \d+(?: - |$)/, '')
    .replace(/^NOTA DE CRÉDITO /, 'Nota de crédito ')
  const e = limparTracos({ ...portugaliserEntreeV3(entree), docTitle })
  // Lue sur l'entrée d'origine : les données d'InvoiceXpress s'impriment telles quelles.
  const certificacao = entree.certificacaoAt ?? null
  const [octets, fotos] = await Promise.all([
    chargerOctetsPolice(avertir),
    Promise.all((e.selectedPhotos || []).map((p) => chargerImageJpeg(p.url, avertir))),
  ])
  /** Hauteur de la facture dessinée d'un seul tenant sur une page de mesure. */
  const medir = (compacto: boolean) => {
    const pdf = new JsPdf({ orientation: 'portrait', unit: 'pt', format: [GEOMETRIE_MESURE.pageL, HAUTEUR_MESURE] })
    const documento = new FaturaVitfix(pdf, enregistrerPolice(pdf, octets, sansAvertir), e, GEOMETRIE_MESURE, compacto, certificacao)
    documento.desenhar(fotos, false)
    return documento.hauteurUtilisee()
  }
  // Espacements resserrés quand ils ramènent la facture sur une seule page, comme la page 1 de l'orçamento.
  const limite = ALTURA_UTIL - 3
  const compacto = medir(false) > limite && medir(true) <= limite
  const pdf = new JsPdf({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const documento = new FaturaVitfix(pdf, enregistrerPolice(pdf, octets, avertir), e, GEOMETRIE, compacto, certificacao)
  documento.desenhar(fotos, true)
  documento.finaliser()
  return pdf
}
