/**
 * Refus de l'émission certifiée : un code stable (lu par le navigateur et les tests) et un message en portugais, la
 * langue des documents des sociétés concernées (lib/invoicexpress/societes.ts). Sauf mention contraire, rien n'a été
 * finalisé dans InvoiceXpress et la fatura reste un brouillon dans Vitfix Pro.
 */

export type CodigoErroEmissao =
  | 'nao_configurado'
  | 'autenticacao'
  | 'sem_invoicexpress'
  | 'documento_invalido'
  | 'nota_credito_nao_suportada'
  | 'linhas_negativas'
  | 'sem_linhas'
  | 'descricao_longa'
  | 'linha_sem_designacao'
  | 'taxa_inexistente'
  | 'isencao_sem_motivo'
  | 'serie_nao_comunicada'
  | 'serie_inexistente'
  | 'cliente_sem_nome'
  | 'cliente_nif_diferente'
  | 'cliente_sem_nif'
  | 'cliente_divergente'
  | 'adiantamento_sobre_fatura'
  | 'ja_emitida_outro_conteudo'
  | 'totais_divergentes'
  | 'ja_emitida_outros_valores'
  | 'documento_anulado'
  | 'atcud_invalido'
  | 'em_curso'
  | 'recusada'
  | 'indisponivel'
  | 'resposta_invalida'

const STATUS: Record<CodigoErroEmissao, number> = {
  nao_configurado: 503,
  autenticacao: 503,
  sem_invoicexpress: 403,
  documento_invalido: 400,
  nota_credito_nao_suportada: 422,
  linhas_negativas: 422,
  sem_linhas: 422,
  descricao_longa: 422,
  linha_sem_designacao: 422,
  taxa_inexistente: 422,
  isencao_sem_motivo: 422,
  serie_nao_comunicada: 422,
  serie_inexistente: 422,
  cliente_sem_nome: 422,
  cliente_nif_diferente: 409,
  cliente_sem_nif: 422,
  cliente_divergente: 409,
  adiantamento_sobre_fatura: 422,
  ja_emitida_outro_conteudo: 409,
  totais_divergentes: 422,
  ja_emitida_outros_valores: 409,
  documento_anulado: 409,
  atcud_invalido: 502,
  em_curso: 409,
  recusada: 422,
  indisponivel: 503,
  resposta_invalida: 502,
}

export class ErroEmissaoCertificada extends Error {
  readonly status: number
  constructor(readonly codigo: CodigoErroEmissao, mensagem: string) {
    super(mensagem)
    this.name = 'ErroEmissaoCertificada'
    this.status = STATUS[codigo]
  }
}

const RASCUNHO = 'A fatura fica em rascunho no Vitfix Pro.'

export const erros = {
  naoConfigurado: () => new ErroEmissaoCertificada('nao_configurado',
    `A faturação certificada (InvoiceXpress) ainda não está configurada no servidor. ${RASCUNHO}`),
  autenticacao: () => new ErroEmissaoCertificada('autenticacao',
    `O InvoiceXpress recusou a chave da API configurada no servidor. ${RASCUNHO}`),
  semInvoiceXpress: () => new ErroEmissaoCertificada('sem_invoicexpress',
    'Esta empresa não emite as suas faturas pelo InvoiceXpress.'),
  documentoInvalido: (motivo: string) => new ErroEmissaoCertificada('documento_invalido',
    `Documento inválido: ${motivo}. ${RASCUNHO}`),
  notaCredito: () => new ErroEmissaoCertificada('nota_credito_nao_suportada',
    'As notas de crédito ainda não são emitidas pelo InvoiceXpress a partir do Vitfix Pro: emita-a diretamente no InvoiceXpress. A nota de crédito fica em rascunho no Vitfix Pro.'),
  linhasNegativas: () => new ErroEmissaoCertificada('linhas_negativas',
    `Linhas com valor negativo (dedução de adiantamentos, por exemplo) ainda não são aceites na emissão certificada: emita esta fatura diretamente no InvoiceXpress. ${RASCUNHO}`),
  semLinhas: () => new ErroEmissaoCertificada('sem_linhas',
    `A fatura não tem nenhuma linha com valor. ${RASCUNHO}`),
  descricaoLonga: (n: number) => new ErroEmissaoCertificada('descricao_longa',
    `A descrição da linha ${n} tem mais de 200 caracteres ou de 20 linhas, o limite do InvoiceXpress: encurte-a antes de emitir. ${RASCUNHO}`),
  linhaSemDesignacao: (n: number) => new ErroEmissaoCertificada('linha_sem_designacao',
    `A linha ${n} tem um valor mas não tem designação: indique-a ou apague a linha antes de emitir. ${RASCUNHO}`),
  taxaInexistente: (taxa: number) => new ErroEmissaoCertificada('taxa_inexistente',
    `A taxa de IVA de ${taxa} % não existe na conta InvoiceXpress. ${RASCUNHO}`),
  isencaoSemMotivo: () => new ErroEmissaoCertificada('isencao_sem_motivo',
    `Há linhas a 0 % de IVA sem motivo de isenção: indique a taxa certa ou o regime (autoliquidação). ${RASCUNHO}`),
  serieNaoComunicada: () => new ErroEmissaoCertificada('serie_nao_comunicada',
    'A série de faturas do InvoiceXpress não está comunicada à AT (ATCUD N/D): comunique-a no InvoiceXpress antes de emitir. Nenhuma fatura foi emitida.'),
  serieInexistente: () => new ErroEmissaoCertificada('serie_inexistente',
    'Nenhuma série de faturas encontrada na conta InvoiceXpress. Nenhuma fatura foi emitida.'),
  clienteSemNome: () => new ErroEmissaoCertificada('cliente_sem_nome',
    `Indique o nome do cliente. ${RASCUNHO}`),
  clienteNifDiferente: (codigo: string) => new ErroEmissaoCertificada('cliente_nif_diferente',
    `Já existe no InvoiceXpress um cliente com o código ${codigo} e outro NIF: corrija-o no InvoiceXpress. ${RASCUNHO}`),
  clienteSemNif: () => new ErroEmissaoCertificada('cliente_sem_nif',
    `NIF do cliente em falta ou inválido: um cliente profissional precisa de NIF, e um NIF português tem 9 algarismos. ${RASCUNHO}`),
  clienteDivergente: () => new ErroEmissaoCertificada('cliente_divergente',
    'O InvoiceXpress tem nesta fatura um cliente diferente do do Vitfix Pro: a fatura não foi finalizada e fica em rascunho, aqui e no InvoiceXpress.'),
  adiantamentoSobreFatura: () => new ErroEmissaoCertificada('adiantamento_sobre_fatura',
    'A fatura de origem já inclui o valor total: um adiantamento sobre ela faturaria o mesmo trabalho duas vezes. Para um pagamento parcial, emita um recibo no InvoiceXpress. Nenhuma fatura foi emitida.'),
  jaEmitidaOutroConteudo: (numero: string) => new ErroEmissaoCertificada('ja_emitida_outro_conteudo',
    `Este documento já foi emitido no InvoiceXpress (${numero}) com outro cliente, outras linhas, outra referência ou outro motivo de isenção: nada foi registado no Vitfix Pro. Consulte a fatura ${numero} no InvoiceXpress antes de continuar.`),
  totaisDivergentes: (ix: string, vf: string) => new ErroEmissaoCertificada('totais_divergentes',
    `Os totais calculados pelo InvoiceXpress (${ix}) diferem dos do Vitfix Pro (${vf}): a fatura não foi finalizada e fica em rascunho, aqui e no InvoiceXpress.`),
  jaEmitidaOutrosValores: (numero: string) => new ErroEmissaoCertificada('ja_emitida_outros_valores',
    `Este documento já foi emitido no InvoiceXpress (${numero}) com outros valores: consulte-o no InvoiceXpress antes de continuar.`),
  documentoAnulado: () => new ErroEmissaoCertificada('documento_anulado',
    'Este documento foi anulado ou apagado no InvoiceXpress: duplique o rascunho para emitir uma nova fatura.'),
  atcudInvalido: (numero: string) => new ErroEmissaoCertificada('atcud_invalido',
    `O InvoiceXpress finalizou a fatura ${numero} sem ATCUD válido (série não comunicada à AT). Ela não foi registada no Vitfix Pro: anule-a no InvoiceXpress e comunique a série antes de emitir de novo.`),
  emCurso: () => new ErroEmissaoCertificada('em_curso',
    'Esta fatura já está a ser emitida por outro pedido. Aguarde alguns segundos e tente de novo.'),
  recusada: (mensagens: string[]) => new ErroEmissaoCertificada('recusada',
    `O InvoiceXpress recusou a fatura${mensagens.length ? `: ${mensagens.join(' ; ')}` : ''}. ${RASCUNHO}`),
  // Le refus peut survenir après la création, voire la finalisation, dans InvoiceXpress : réessayer (même document)
  // récupère la fatura sans en créer une seconde ; ne pas supprimer le brouillon avant de l'avoir vérifié.
  indisponivel: () => new ErroEmissaoCertificada('indisponivel',
    'O InvoiceXpress não respondeu. A fatura continua em rascunho no Vitfix Pro: tente de novo dentro de instantes com o mesmo botão (se já tiver sido criada no InvoiceXpress, é recuperada, não duplicada). Não apague o rascunho antes de verificar no InvoiceXpress.'),
  respostaInvalida: () => new ErroEmissaoCertificada('resposta_invalida',
    'Resposta inesperada do InvoiceXpress: nada foi registado no Vitfix Pro. Verifique a fatura no InvoiceXpress antes de tentar de novo.'),
}
