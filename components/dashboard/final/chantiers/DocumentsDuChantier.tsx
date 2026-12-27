'use client'

import { FileText, FolderOpen, Gauge, Plus, Receipt, Undo2, Wallet, type LucideIcon } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { detaillerDocumentsLies, type DocumentLie } from '@/lib/btp/documents-chantier'
import { jourDe, travauxDe, type FacturePainel } from '@/lib/btp/painel'
import { sousTypeDe } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import { etatPourLeChantier } from '../commun/etatsDesDocuments'
import { Statut, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee, nomCourt } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'

interface Genre { pt: string; fr: string; icone: LucideIcon; teinte: TeinteTuile }

const DEVIS: Genre = { pt: 'Orçamento', fr: 'Devis', icone: FileText, teinte: 'b' }
const FACTURE: Genre = { pt: 'Fatura', fr: 'Facture', icone: Receipt, teinte: 'y' }
const GENRES_DE_FACTURE: Readonly<Record<string, Genre>> = {
  acompte: { pt: 'Adiantamento', fr: 'Acompte', icone: Wallet, teinte: 'g' },
  situation: { pt: 'Auto de medição', fr: 'Situation de travaux', icone: Gauge, teinte: 'b' },
  avoir: { pt: 'Nota de crédito', fr: 'Avoir', icone: Undo2, teinte: 'p' },
}

type Document = ReturnType<typeof detaillerDocumentsLies>[number]

/** Devis d'abord, puis factures, chacun par date ; ce qui n'en a pas vient en dernier. */
const parDate = (a: Document, b: Document): number =>
  Number(a.type === 'facture') - Number(b.type === 'facture') || (a.date || '9999').localeCompare(b.date || '9999')

function LigneDocument({ document, isPt }: Readonly<{ document: Document; isPt: boolean }>) {
  const { type, numero, genre, status, total_ht: montant } = document
  const estUnDevis = type === 'devis'
  const { icone, teinte, pt, fr } = estUnDevis ? DEVIS : GENRES_DE_FACTURE[sousTypeDe({ factureSubType: genre })] ?? FACTURE
  const etat = etatPourLeChantier({ docType: type, docNumber: numero, factureSubType: genre, status })
  const jour = jourDe(document.date)
  const travaux = estUnDevis && nomCourt(travauxDe({ docTitle: document.titre }))
  return (
    <li>
      <Tuile icone={icone} teinte={teinte} />
      <span className="c2">
        <b className="ref">{numero || etat[isPt ? 'pt' : 'fr']}</b>
        <span>{travaux || [isPt ? pt : fr, jour && jourMoisAnnee(dateDeCle(jour))].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="num">{montant === null ? ABSENT : euros(montant)}</span>
      <Statut ton={etat.ton}>{etat[isPt ? 'pt' : 'fr']}</Statut>
    </li>
  )
}

interface DocumentsDuChantierProps {
  documents: readonly DocumentLie[] | Manque
  /** Devis et factures chargés par la page : ils portent le titre, la date et le genre que la table n'a pas. */
  documentsDeLaPage: readonly FacturePainel[]
  /** Absent pour un compte qui ne modifie pas les devis : le serveur refuserait. */
  associerDevis?: () => void
  /** Adresse et employés du chantier, sous ses documents. */
  precisions: readonly string[]
}

/** Devis et factures rattachés au chantier. */
export default function DocumentsDuChantier({ documents, documentsDeLaPage, associerDevis, precisions }: Readonly<DocumentsDuChantierProps>) {
  const isPt = useLocale() === 'pt'
  const lignes = estManque(documents)
    ? [] : detaillerDocumentsLies(documents, documentsDeLaPage as readonly Readonly<Record<string, unknown>>[]).sort(parDate)
  const aucun = isPt ? 'Nenhum documento associado.' : 'Aucun document associé.'
  return (
    <section className="ob-docs">
      <div className="ob-h">
        {/* aria-level : sous le titre de l'écran, il n'y a pas de titre intermédiaire. */}
        <h4 className="fc-h" aria-level={2}><Tuile icone={FolderOpen} teinte="b" /><span>{isPt ? 'Documentos associados' : 'Documents associés'}</span></h4>
        {associerDevis && <button type="button" className="btn btn-sm" onClick={associerDevis}><Plus className="i" aria-hidden="true" />{isPt ? 'Associar orçamento' : 'Associer un devis'}</button>}
      </div>
      {lignes.length > 0
        ? <ul className="docs-l">{lignes.map((document) => <LigneDocument key={`${document.type}-${document.id}`} document={document} isPt={isPt} />)}</ul>
        : <p className="cap">{estManque(documents) ? phraseDuManque(documents, isPt) : aucun}</p>}
      {precisions.map((precision) => <p key={precision} className="cap">{precision}</p>)}
    </section>
  )
}
