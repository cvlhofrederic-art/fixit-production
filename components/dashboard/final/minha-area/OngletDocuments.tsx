import { Download } from 'lucide-react'
import { useToutTelecharger, type useOuvertureDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import { RUBRIQUES_DOCUMENTS, type CategorieDocument, type DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import type { EspaceSalarie } from '@/lib/btp/espace-salarie'
import type { Depot } from '../commun/DocumentsDuSalarie'
import { DocumentsIndisponibles } from './Avis'
import EnvoiJustificatif from './EnvoiJustificatif'
import { personneDe } from './fiche'
import ListeDeDocuments from './ListeDeDocuments'

interface OngletDocumentsProps {
  espace: EspaceSalarie
  ouverture: ReturnType<typeof useOuvertureDocument>
  /** Absent : aucune fiche reliée, seuls les documents de l'entreprise s'affichent. */
  salarie?: {
    marquerOuvert: (document: DocumentSalarieEcran) => void
    retirer: (document: DocumentSalarieEcran) => Promise<void>
    depot: Depot
  }
  isPt: boolean
}

interface Titres { pt: string; fr: string }
const TITRES: Readonly<Record<string, Titres>> = {
  paie: { pt: 'Recibos de vencimento', fr: 'Bulletins de salaire' },
  contrat: { pt: 'Contrato de trabalho', fr: 'Contrat de travail' },
  autres: { pt: 'Declarações e outros documentos', fr: 'Attestations et autres documents' },
  envoyes: { pt: 'Justificativos enviados', fr: 'Justificatifs envoyés' },
}
const ENTREPRISE: Titres = { pt: 'Documentos da empresa', fr: "Documents de l'entreprise" }

/** Une catégorie sans rubrique se range avec les autres : un document lu se montre toujours. */
const rubriqueDe = (categorie: CategorieDocument): string => RUBRIQUES_DOCUMENTS.find(({ categories }) => categories.includes(categorie))?.id ?? 'autres'

/** Ses documents, rubrique par rubrique, ceux de l'entreprise, et l'envoi d'un justificatif. */
export default function OngletDocuments({ espace: { fiche, documents, documentsEntreprise, documentsDisponibles }, ouverture, salarie, isPt }: Readonly<OngletDocumentsProps>) {
  if (!documentsDisponibles) {
    return <article className="card ma-c"><DocumentsIndisponibles isPt={isPt} /></article>
  }
  const commun = { ouverture, isPt }
  const siens = { ...commun, nom: fiche ? personneDe(fiche, isPt).nom : '', onDemande: salarie?.marquerOuvert }
  const deLaRubrique = (id: string) => documents.filter(({ categorie }) => rubriqueDe(categorie) === id)
  const envoyes = deLaRubrique('envoyes')
  return (
    <div className="ma-g">
      {salarie && ['paie', 'contrat', 'autres'].map((id) => <Rubrique key={id} titres={TITRES[id]} documents={deLaRubrique(id)} {...siens} />)}
      <Rubrique titres={ENTREPRISE} documents={documentsEntreprise} {...commun} />
      {salarie && envoyes.length > 0 && <Rubrique titres={TITRES.envoyes} documents={envoyes} {...siens} retirer={salarie.retirer} />}
      {salarie && <EnvoiJustificatif depot={salarie.depot} isPt={isPt} />}
    </div>
  )
}

interface RubriqueProps {
  titres: Titres
  documents: readonly DocumentSalarieEcran[]
  ouverture: ReturnType<typeof useOuvertureDocument>
  /** Son nom, dans celui de l'archive ; absent pour les documents de l'entreprise. */
  nom?: string
  onDemande?: (document: DocumentSalarieEcran) => void
  retirer?: (document: DocumentSalarieEcran) => Promise<void>
  isPt: boolean
}

function Rubrique({ titres, documents, ouverture, nom = '', onDemande, retirer, isPt }: Readonly<RubriqueProps>) {
  const titre = isPt ? titres.pt : titres.fr
  return (
    <article className="card ma-c">
      <h2 className="oc-h">{titre}</h2>
      <ToutTelecharger titre={titre} nom={nom} documents={documents} onDemande={onDemande} isPt={isPt} />
      <ListeDeDocuments documents={documents} ouverture={ouverture} retirer={retirer} vide={isPt ? 'Sem documentos.' : 'Aucun document.'} />
    </article>
  )
}

/** Un par un, pour que seuls les documents vraiment pris soient notés « Consulté ». Absent de l'application mobile, qui ne remet pas d'archive. */
function ToutTelecharger({ titre, nom, documents, onDemande, isPt }: Readonly<{ titre: string; nom: string } & Pick<RubriqueProps, 'documents' | 'onDemande' | 'isPt'>>) {
  const { disponible, progression, lancer } = useToutTelecharger({ documents, onDemande, isPt, nomArchive: nom ? `${titre}_${nom}` : titre })
  if (!disponible) return null
  const libelle = isPt ? 'Descarregar tudo (ZIP)' : 'Tout télécharger (ZIP)'
  const enCours = progression !== null
  return (
    <button
      type="button" className="btn btn-sm oc-act" disabled={documents.length === 0} aria-disabled={enCours} aria-busy={enCours} title={libelle} aria-label={`${libelle} · ${titre}`}
      onClick={() => { if (!enCours) void lancer() }}
    >
      <Download className="i" aria-hidden="true" />{progression?.total ? `${progression.faits}/${progression.total}` : libelle}
    </button>
  )
}
