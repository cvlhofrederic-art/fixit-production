/**
 * Confirmation avant toute émission certifiée : la fatura part aux Finanças et ne s'efface plus. À appeler AVANT toute
 * écriture : annuler n'enregistre ni n'envoie rien.
 */

import { totaisDoDocumento } from '@/lib/invoicexpress/fatura'

export function confirmarEnvioAsFinancas(doc: object, isPt: boolean): boolean {
  const d = doc as Record<string, unknown>
  const { total, impostos } = totaisDoDocumento(d)
  const eur = (n: number) => new Intl.NumberFormat(isPt ? 'pt-PT' : 'fr-FR', { style: 'currency', currency: 'EUR' }).format(n)
  const cliente = String(d.clientName ?? '').trim()
  const nif = String(d.clientSiret ?? '').trim() || (isPt ? 'sem NIF (consumidor final)' : 'sans NIF (consommateur final)')
  return window.confirm(isPt
    ? `Enviar esta fatura às Finanças?\n\nCliente: ${cliente}\nNIF: ${nif}\nTotal: ${eur(total)}\nIVA: ${eur(impostos)}\n\nDepois de enviada, a fatura não pode ser eliminada.`
    : `Envoyer cette facture aux Finanças ?\n\nClient : ${cliente}\nNIF : ${nif}\nTotal : ${eur(total)}\nTVA : ${eur(impostos)}\n\nUne fois envoyée, la facture ne pourra plus être effacée.`)
}
