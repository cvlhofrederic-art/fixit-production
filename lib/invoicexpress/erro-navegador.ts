/**
 * Refus de l'émission certifiée côté navigateur : message en portugais (rendu par le serveur ou écrit ici), code
 * stable (lib/invoicexpress/erros.ts). Module sans dépendance, importable partout (lib/emit-document.ts compris).
 */
export class ErroFaturaCertificada extends Error {
  constructor(readonly codigo: string, mensagem: string) {
    super(mensagem)
    this.name = 'ErroFaturaCertificada'
  }
}
