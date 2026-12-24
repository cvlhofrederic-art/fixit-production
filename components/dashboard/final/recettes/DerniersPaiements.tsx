'use client'

import { useMemo } from 'react'
import { dateDeCle } from '@/lib/agenda/dates'
import { numerosDesObras } from '@/lib/btp/numero-obra'
import { clientDe, travauxDe, type FacturePainel, type Paiement } from '@/lib/btp/painel'
import { derniersPaiements, natureDuPaiement, type NatureDuPaiement } from '@/lib/btp/recettes'
import { numeroDe } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import { rattachementAuxChantiers } from '@/lib/rentabilite/ca-chantier'
import { Carte } from '../commun/Carte'
import { CelluleChantier } from '../commun/CelluleChantier'
import { ABSENT, eurosSignes, jourMoisAnnee } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import type { Finances } from '../commun/useFinances'

const COMBIEN = 10

const NATURES: Readonly<Record<Exclude<NatureDuPaiement['genre'], 'acompteSurFacture'>, readonly [pt: string, fr: string]>> = {
  acompte: ['Adiantamento', 'Acompte'],
  avoir: ['Nota de crédito', 'Avoir'],
  situation: ['Auto de medição', 'Situation de travaux'],
  solde: ['saldo após adiantamentos', 'solde après acomptes'],
  finale: ['Final', 'Finale'],
  unique: ['Única', 'Unique'],
}

function natureEnMots(nature: NatureDuPaiement, isPt: boolean): string {
  if (nature.genre === 'acompteSurFacture') return `${isPt ? 'adiantamento de' : 'acompte de'} ${nature.facture}`
  return NATURES[nature.genre][isPt ? 0 : 1]
}

type ObrasLues = Pick<Finances, 'obras' | 'toutesLesObras'>

/** De quoi retrouver et nommer le chantier d'un document. */
const chantiersConnus = ({ obras, toutesLesObras }: ObrasLues) => ({
  tous: toutesLesObras === true, rattacher: rattachementAuxChantiers(obras), parId: new Map(obras.map((obra) => [obra.id, obra])),
  // Sur une liste partielle, le rang d'un chantier serait faux.
  numeros: toutesLesObras === true ? numerosDesObras(obras) : new Map<string, string>(),
})

/** Chantier d'un document, tel que ce compte peut le voir ; à défaut, les travaux que nomme le document. */
function ChantierDuDocument({ document, chantiers }: Readonly<{ document: FacturePainel; chantiers: ReturnType<typeof chantiersConnus> }>) {
  const isPt = useLocale() === 'pt'
  const { tous, rattacher, parId, numeros } = chantiers
  const obra = parId.get(rattacher(document).chantierId ?? '')
  if (obra) return <CelluleChantier nom={obra.titre} precisions={[numeros.get(obra.id), obra.ville]} />
  // « Sans chantier » se dit seulement quand tous les chantiers sont connus.
  const aucun = tous && (isPt ? 'Sem obra' : 'Sans chantier')
  const travaux = travauxDe(document)
  if (travaux) return <CelluleChantier nom={travaux} precisions={[aucun]} />
  return aucun ? <span className="cap">{aucun}</span> : ABSENT
}

/** Carte « Encaissements récents » : les derniers paiements reçus, acomptes compris. */
export default function DerniersPaiements({ facturation, documents, obras, toutesLesObras }: Readonly<ObrasLues & Pick<Finances, 'facturation' | 'documents'>>) {
  const isPt = useLocale() === 'pt'
  const chantiers = useMemo(() => chantiersConnus({ obras, toutesLesObras }), [obras, toutesLesObras])
  const titre = isPt ? 'Recebimentos recentes' : 'Encaissements récents'
  const paiements = estManque(facturation) ? [] : derniersPaiements(facturation.paiements, COMBIEN)
  const aucun = isPt ? 'Sem atividade recente' : 'Aucune activité récente'

  const colonnes: readonly Colonne<Paiement>[] = [
    { id: 'date', titre: isPt ? 'Data' : 'Date', cellule: ({ jour }) => (jour ? jourMoisAnnee(dateDeCle(jour)) : ABSENT), telephone: ['reference'] },
    {
      id: 'document', titre: isPt ? 'Documento' : 'Document', telephone: ['titre'],
      cellule: ({ document }) => <span className="c2"><b className="ref">{numeroDe(document)}</b><small>{natureEnMots(natureDuPaiement(document, documents), isPt)}</small></span>,
    },
    { id: 'client', titre: isPt ? 'Cliente' : 'Client', cellule: ({ document }) => clientDe(document) || ABSENT, telephone: ['moitie', 4] },
    { id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', cellule: ({ document }) => <ChantierDuDocument document={document} chantiers={chantiers} />, telephone: ['moitie', 5] },
    { id: 'montant', titre: isPt ? 'Valor' : 'Montant', classe: 'num', cellule: ({ montantHT }) => <b className="mais">{eurosSignes(montantHT)}</b>, telephone: ['statut'] },
  ]
  return (
    <Carte titre={titre} className="list mt">
      {paiements.length > 0 ? (
        <TableauAdaptatif libelle={titre} colonnes={colonnes} lignes={paiements} cleDe={(paiement) => paiements.indexOf(paiement)} />
      ) : <p className="vazio">{estManque(facturation) ? phraseDuManque(facturation, isPt) : aucun}</p>}
    </Carte>
  )
}
