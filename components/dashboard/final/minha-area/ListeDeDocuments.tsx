import { useState } from 'react'
import { dateCourte } from '@/components/dashboard/btp/espace-salarie/ListeDocuments'
import type { useOuvertureDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { useLocale } from '@/lib/i18n/context'
import { Confirmation } from '../commun/Confirmation'
import { LigneDocument } from '../commun/DocumentsDuSalarie'
import { Statut } from '../commun/Etiquettes'
import { INSECABLE } from '../commun/formats'

interface ListeDeDocumentsProps {
  documents: readonly DocumentSalarieEcran[]
  ouverture: ReturnType<typeof useOuvertureDocument>
  /** Phrase d'une liste vide. */
  vide: string
  /** Retire un justificatif qu'il a envoyé ; absent, rien ne se retire ici. */
  retirer?: (document: DocumentSalarieEcran) => Promise<void>
}

export default function ListeDeDocuments({ documents, ouverture, vide, retirer }: Readonly<ListeDeDocumentsProps>) {
  const isPt = useLocale() === 'pt'
  const [aRetirer, setARetirer] = useState<string>()
  if (documents.length === 0) return <p className="cap">{vide}</p>
  return (
    <ul className="dc-l">
      {documents.flatMap((document) => {
        const { id, titre, deposeParSalarie } = document
        const ligne = (
          <LigneDocument
            key={id} document={document} ouverture={ouverture} suivi={<Suivi document={document} isPt={isPt} />}
            demanderRetrait={retirer && deposeParSalarie ? () => setARetirer(id) : undefined}
          />
        )
        if (!retirer || aRetirer !== id) return [ligne]
        return [ligne, (
          <li key={`${id}-retrait`}>
            <Confirmation
              classe="mt-c"
              question={isPt ? `Remover «${titre}»? A empresa deixa de o ver. Esta ação é definitiva.` : `Retirer «${INSECABLE}${titre}${INSECABLE}»${INSECABLE}? Votre employeur ne le verra plus. Cette action est définitive.`}
              action={isPt ? 'Remover' : 'Retirer'} confirmer={() => retirer(document)} annuler={() => setARetirer(undefined)}
            />
          </li>
        )]
      })}
    </ul>
  )
}

/** « Nouveau » tant qu'il ne l'a pas ouvert. Ses envois et les documents de l'entreprise n'ont pas de suivi. */
function Suivi({ document: { membreId, deposeParSalarie, consulteLe }, isPt }: Readonly<{ document: DocumentSalarieEcran; isPt: boolean }>) {
  if (membreId === null || deposeParSalarie) return null
  if (consulteLe) return <Statut ton="ok">{isPt ? 'Consultado em' : 'Consulté le'} {dateCourte(consulteLe, isPt)}</Statut>
  return <Statut ton="warn">{isPt ? 'Novo' : 'Nouveau'}</Statut>
}
