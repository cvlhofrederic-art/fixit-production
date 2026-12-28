import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { aRembourser, type ContaEcran } from '@/lib/btp/contas'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'

/** « 03/12/2026 » ; une date abîmée est un tiret. */
export const jourDeLaConta = (date: string): string => (dateValide(date) ? jourMoisAnnee(dateDeCle(date)) : ABSENT)

/** Où en est le paiement : par la société, à rembourser à la personne, ou déjà remboursée. */
export function EtatDeLaConta({ conta, isPt }: Readonly<{ conta: ContaEcran; isPt: boolean }>) {
  if (aRembourser(conta)) return <Statut ton="warn">{isPt ? 'A reembolsar' : 'À rembourser'}</Statut>
  if (conta.rembourseLe) return <Statut ton="ok">{isPt ? 'Reembolsada' : 'Remboursée'}</Statut>
  // Au téléphone, la feuille laisse un texte aller à la ligne : ces deux-là sortiraient de leur pastille.
  return <Statut ton="mute"><span style={{ whiteSpace: 'nowrap' }}>{isPt ? 'Paga pela empresa' : 'Payée par la société'}</span></Statut>
}
