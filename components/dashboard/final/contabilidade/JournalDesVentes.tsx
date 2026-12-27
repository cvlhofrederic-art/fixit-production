import type { Facture } from '@/lib/btp/factures'
import { compte, deLaPeriode, type Vente } from '@/lib/btp/contabilidade'
import { numeroDe } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { cleDuDocument } from '../commun/cleDuDocument'
import { Statut, type TonStatut } from '../commun/Etiquettes'
import { ABSENT, INSECABLE } from '../commun/formats'
import { estManque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ListeAbsente } from './Manques'
import { dire, genreEnMots, montant, taux, type Mots } from './mots'
import { jourEnMots, periodeCompta, periodeEnMots, type PeriodeChoisie } from './periode'
import type { Contabilidade } from './useContabilidade'

export interface JournalProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
  /** Ouvre le PDF d'une facture. */
  ouvrirFacture: (facture: Facture) => void
}

const ETATS: Readonly<Record<Vente['etat'], Mots & { ton: TonStatut }>> = {
  encaissee: { pt: 'Recebido', fr: 'Encaissé', ton: 'ok' },
  aEncaisser: { pt: 'Por receber', fr: 'À encaisser', ton: 'warn' },
  soldee: { pt: 'Anulado por nota de crédito', fr: 'Soldé par avoir', ton: 'mute' },
  deduite: { pt: 'Deduzido', fr: 'Déduit', ton: 'mute' },
}

/** « TVA 23 % et 6 % », ou pourquoi il n'y en a pas. */
function tvaEnMots({ taux: parts, autoliquidee, ht, tva }: Vente, isPt: boolean): string {
  if (tva === null) return isPt ? `IVA desconhecido · ${montant(ht)} s/IVA` : `TVA inconnue · ${montant(ht)} HT`
  if (autoliquidee) return isPt ? 'IVA autoliquidação' : 'TVA autoliquidée'
  if (parts.length === 0) return isPt ? 'sem IVA' : 'sans TVA'
  const lus = parts.map((part) => `${taux(part.taux)}${INSECABLE}%`)
  return isPt ? `IVA ${lus.join(' e ')}` : `TVA ${lus.join(' et ')}`
}

function precisionDe(vente: Vente, isPt: boolean): string {
  if (vente.compriseDans !== undefined) {
    return isPt ? `Pagamento parcial de ${vente.compriseDans} · não conta nos totais` : `Paiement partiel de ${vente.compriseDans} · ne compte pas dans les totaux`
  }
  return `${isPt ? 'Clientes / Vendas e prestações de serviços' : 'Clients / Ventes et prestations de services'} / ${tvaEnMots(vente, isPt)}`
}

/** Les factures de la période, avec leur état ; un clic ouvre la facture. */
export function JournalDesVentes({ donnees: { ventes, relire }, periode, ouvrirFacture }: Readonly<JournalProps>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Jornal de vendas' : 'Journal des ventes'
  // Un montant qui ne compte pas dans les totaux est grisé.
  const grise = (vente: Vente) => (compte(vente) ? undefined : 'cb-inc')
  const ttcEnMots = ({ ttc }: Vente) => (ttc === null ? ABSENT : montant(ttc))
  const colonnes: Colonne<Vente>[] = [
    { id: 'date', titre: isPt ? 'Data' : 'Date', cellule: ({ jour }) => jourEnMots(jour), etroit: { etape: 0, sous: 'piece' }, telephone: ['reference'] },
    { id: 'piece', titre: isPt ? 'Peça' : 'Pièce', cellule: ({ doc }) => <b className="ref">{numeroDe(doc)}</b>, telephone: ['masquee'] },
    {
      id: 'description', titre: isPt ? 'Descrição' : 'Description', telephone: ['titre'],
      cellule: (vente, rangees) => {
        const nom = [genreEnMots(vente.genre, isPt), vente.client].filter(Boolean).join(' · ')
        return <span className="c2" style={couperUnMotLong(nom)}>{nom}<small>{precisionDe(vente, isPt)}</small>{rangees}</span>
      },
    },
    { id: 'debit', titre: isPt ? 'Débito' : 'Débit', classe: 'num', classeCellule: grise, cellule: ttcEnMots, telephone: ['moitie', 5] },
    { id: 'credit', titre: isPt ? 'Crédito' : 'Crédit', classe: 'num', classeCellule: grise, cellule: ttcEnMots, telephone: ['moitie', 6] },
    { id: 'etat', titre: isPt ? 'Estado' : 'Statut', cellule: ({ etat }) => <Statut ton={ETATS[etat].ton}>{dire(ETATS[etat], isPt)}</Statut>, telephone: ['statut'] },
  ]
  return (
    <article className="card tcard">
      <div className="card-h"><h2 className="card-t strong">{titre}</h2><span className="cap">{periodeEnMots(periode, isPt)}</span></div>
      {estManque(ventes) ? <ListeAbsente manque={ventes} relire={relire} /> : (
        <TableauAdaptatif
          className="tbl" libelle={titre} colonnes={colonnes} lignes={deLaPeriode(ventes, periodeCompta(periode))} filtre={periodeEnMots(periode, isPt)}
          cleDe={({ doc }) => cleDuDocument(doc as Parameters<typeof cleDuDocument>[0])} onOuvrir={({ doc }) => ouvrirFacture(doc)}
          vide={isPt ? 'Sem vendas neste período' : 'Aucune vente sur cette période'}
        />
      )}
    </article>
  )
}
