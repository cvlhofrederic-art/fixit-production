import type { ReactNode } from 'react'
import { Building2, Clock, Download, FilePenLine, User, Wrench, type LucideIcon } from 'lucide-react'
import type { useOuvertureDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { COUPER } from '../commun/classes'
import { ABSENT, INSECABLE } from '../commun/formats'
import { heuresEcrites } from '../pointage/lignes'
import { contratDe, dernierContrat, personneDe, type EspaceRelie } from './fiche'
import { DocumentsIndisponibles } from './Avis'
import ListeDeDocuments from './ListeDeDocuments'

interface OngletContratProps {
  espace: EspaceRelie
  ouverture: ReturnType<typeof useOuvertureDocument>
  isPt: boolean
}

/** Ce que sa fiche dit de son contrat, sans aucun montant, et les documents signés. */
export default function OngletContrat({ espace, ouverture, isPt }: Readonly<OngletContratProps>) {
  const { fiche, societe, documents } = espace
  const { nom, fonction } = personneDe(fiche, isPt)
  const contrat = dernierContrat(documents)
  const telecharger = () => { if (contrat && ouverture.enCours !== contrat.id) void ouverture.ouvrir(contrat, true) }
  const parSemaine = isPt ? 'por semana' : 'par semaine'
  const nonIndique = isPt ? 'Não indicado' : 'Non indiqué'
  return (
    <>
      <article className="card ma-c">
        <h2 className="oc-h">{isPt ? 'Contrato de trabalho' : 'Contrat de travail'}</h2>
        <dl className="dm-dl jn-dl">
          <Donnee icone={User} teinte="v" titre={isPt ? 'Nome' : 'Nom'}>{nom || ABSENT}</Donnee>
          <Donnee icone={Wrench} teinte="a" titre={isPt ? 'Função' : 'Fonction'}>{fonction}</Donnee>
          <Donnee icone={FilePenLine} teinte="a" titre={isPt ? 'Tipo de contrato' : 'Type de contrat'}>{contratDe(espace, isPt) || nonIndique}</Donnee>
          <Donnee icone={Clock} teinte="b" titre={isPt ? 'Horário semanal' : 'Durée hebdomadaire'}>
            {fiche.heuresHebdo ? `${heuresEcrites(fiche.heuresHebdo)} ${parSemaine}` : nonIndique}
          </Donnee>
          <Donnee icone={Building2} teinte="m" titre={isPt ? 'Entidade empregadora' : 'Employeur'}>{societe.nom || ABSENT}</Donnee>
        </dl>
        {contrat && (
          <p>
            <button type="button" className="btn btn-sm" aria-disabled={ouverture.enCours === contrat.id} onClick={telecharger}>
              <Download className="i" aria-hidden="true" />{isPt ? 'Descarregar o contrato' : 'Télécharger le contrat'}
            </button>
          </p>
        )}
        <p className="cap">
          {isPt
            ? 'O salário não aparece nesta área: consulte os seus recibos de vencimento.'
            : `Le salaire n'apparaît pas dans cet espace${INSECABLE}: consultez vos bulletins de salaire.`}
        </p>
        <p className="cap">
          {isPt
            ? 'Informações da sua ficha no Vitfix. Em caso de diferença, fazem fé o contrato assinado e o recibo de vencimento: fale com o seu responsável.'
            : `Informations de votre fiche dans Vitfix. En cas d'écart, votre contrat signé et votre fiche de paie font foi${INSECABLE}: parlez-en à votre responsable.`}
        </p>
      </article>
      <DocumentsSignes espace={espace} ouverture={ouverture} isPt={isPt} />
    </>
  )
}

/** Son contrat et ses avenants ; service des documents pas activé : le dire, plutôt qu'un contrat « pas encore ajouté ». */
function DocumentsSignes({ espace: { documents, documentsDisponibles }, ouverture, isPt }: Readonly<OngletContratProps>) {
  return (
    <article className="card ma-c mt">
      <h2 className="oc-h">{isPt ? 'Contrato e adendas' : 'Contrat et avenants'}</h2>
      {documentsDisponibles ? (
        <ListeDeDocuments
          documents={documents.filter(({ categorie }) => categorie === 'contrat' || categorie === 'avenant')} ouverture={ouverture}
          vide={isPt ? 'O seu contrato ainda não foi adicionado. Pode pedi-lo ao seu responsável.' : "Votre contrat n'a pas encore été ajouté. Vous pouvez le demander à votre responsable."}
        />
      ) : <DocumentsIndisponibles isPt={isPt} />}
    </article>
  )
}

function Donnee({ icone, teinte, titre, children }: Readonly<{ icone: LucideIcon; teinte: TeinteTuile; titre: string; children: ReactNode }>) {
  return <div><Tuile icone={icone} teinte={teinte} grande /><dt>{titre}</dt><dd style={COUPER}>{children}</dd></div>
}
