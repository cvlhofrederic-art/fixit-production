'use client'

import { Pencil, TriangleAlert, Users } from 'lucide-react'
import { libelleJoursTravail } from '@/lib/btp/calendrier-obra'
import type { DocumentLie } from '@/lib/btp/documents-chantier'
import type { FacturePainel } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { eurosSignes, INSECABLE } from '../commun/formats'
import type { Manque } from '../commun/manque'
import DocumentsDuChantier from './DocumentsDuChantier'
import type { FenetreDemandee, LigneChantier } from './lignes'
import RentabiliteDuChantier, { type CoutsDuChantier } from './RentabiliteDuChantier'

interface DetailProps {
  chantier: LigneChantier
  documents: readonly DocumentLie[] | Manque
  documentsDeLaPage: readonly FacturePainel[]
  /** Ce compte modifie les devis : il peut en rattacher un. */
  associable: boolean
  /** Absents tant que la valeur ou les dates du chantier manquent. */
  couts?: CoutsDuChantier
  /** Employés du chantier autres que son chef. */
  autresEmployes: readonly string[]
  ouvrirFenetre: (fenetre: FenetreDemandee) => void
}

/** Ligne dépliée d'un chantier : ses documents, ce qu'il rapporte, son retard, et de quoi le modifier. */
export default function DetailDuChantier({ chantier, documents, documentsDeLaPage, associable, couts, autresEmployes, ouvrirFenetre }: Readonly<DetailProps>) {
  const isPt = useLocale() === 'pt'
  const { statut, adresse, enRetard, joursRestants, fiche } = chantier
  const demander = (genre: Exclude<FenetreDemandee['genre'], 'creation'>) => () => ouvrirFenetre({ genre, chantier })
  const prolonger = <button type="button" className="btn btn-sm" onClick={demander('prolongation')}>{isPt ? 'Prolongar' : 'Prolonger'}</button>
  const deuxPoints = isPt ? ': ' : `${INSECABLE}: `
  return (
    <div className="ob-det">
      <DocumentsDuChantier
        documents={documents} documentsDeLaPage={documentsDeLaPage} associerDevis={associable ? demander('associerDevis') : undefined}
        precisions={[
          adresse && `${isPt ? 'Morada da obra' : 'Adresse du chantier'}${deuxPoints}${adresse}`,
          autresEmployes.length > 0 && `${isPt ? 'Também na obra' : 'Aussi sur le chantier'}${deuxPoints}${autresEmployes.join(', ')}`,
        ].filter((precision): precision is string => Boolean(precision))}
      />
      {couts && statut !== 'Annulé' && <RentabiliteDuChantier couts={couts} joursTravail={fiche.joursTravail} />}
      {enRetard && (
        <div className="ob-atraso"><TriangleAlert className="i" aria-hidden="true" /><span>{coutDuRetard(chantier, couts, isPt)}</span>{prolonger}</div>
      )}
      {/* acoes-b : au téléphone, les boutons passent à la ligne au lieu de sortir de l'écran. */}
      <div className="ob-acoes acoes-b">
        {/* Fin passée sans jour de travail perdu (fin de semaine, férié) : pas de retard à dire, mais le chantier se prolonge déjà. */}
        {statut === 'En cours' && !enRetard && joursRestants < 0 && prolonger}
        {/* Ici plutôt qu'à côté de « Associer un devis », où les deux boutons débordent du bloc. */}
        <button type="button" className="btn btn-sm" onClick={demander('documentsEquipe')}><Users className="i" aria-hidden="true" />{isPt ? 'Documentos para a equipa' : "Documents pour l'équipe"}</button>
        <button type="button" className="btn btn-sm" onClick={demander('modification')}><Pencil className="i" aria-hidden="true" />{isPt ? 'Editar' : 'Modifier'}</button>
        <button type="button" className="btn btn-sm del" onClick={demander('suppression')}>{isPt ? 'Eliminar' : 'Supprimer'}</button>
      </div>
    </div>
  )
}

/** « 3 jours ouvrés de retard = −300 € (−100 €/jour) » ; sans valeur ni équipe chiffrée, les jours seulement. */
function coutDuRetard({ joursPerdus, joursOuvres }: LigneChantier, couts: CoutsDuChantier | undefined, isPt: boolean): string {
  const jours = `${libelleJoursTravail(joursPerdus, joursOuvres, isPt)} ${isPt ? 'de atraso' : 'de retard'}`
  if (!couts || couts.employes !== true || couts.renta.coutRetard <= 0) return jours
  const { coutRetard, coutJourEquipe } = couts.renta
  return `${jours} = ${eurosSignes(-coutRetard)} (${eurosSignes(-coutJourEquipe)}/${isPt ? 'dia' : 'jour'})`
}
