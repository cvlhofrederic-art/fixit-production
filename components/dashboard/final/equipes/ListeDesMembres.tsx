'use client'

import type { ReactNode } from 'react'
import { FolderOpen, Gift, Plus, RotateCcw, Truck, Users, Utensils, type LucideIcon } from 'lucide-react'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Contrat, Role } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, euros, INSECABLE, nombre } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { nomDuRole } from '../commun/roles'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { auCentime, nomDuContratFinal, type LigneMembre } from './lignes'
import type { DocumentsRecus } from './useDocumentsAConsulter'

interface ListeDesMembresProps {
  actifs: readonly LigneMembre[] | Manque
  inactifs: readonly LigneMembre[] | Manque
  /** Le serveur n'a rendu que les premières fiches : celles-là se montrent, et l'écran dit qu'il en manque. */
  incomplete: boolean
  /** Ce que chacun a reçu et pas encore ouvert ; absent tant que ce n'est pas lu. */
  recus: ReadonlyMap<string, DocumentsRecus>
  pays: Country
  modifiable: boolean
  /** Fiche d'une personne ; sans personne, une nouvelle fiche. */
  ouvrir: (ligne?: LigneMembre) => void
  /** Documents d'une personne ; sans personne, ceux de l'entreprise. */
  ouvrirDocuments: (ligne?: LigneMembre) => void
  reactiver: (ligne: LigneMembre) => void
  /** Personne en cours de réactivation. */
  enCours?: string
}

/** Onglet Membres : les personnes actives avec leurs coûts et leurs documents, puis celles qu'on a désactivées. */
export default function ListeDesMembres(props: Readonly<ListeDesMembresProps>) {
  const { inactifs, incomplete, modifiable, ouvrir, ouvrirDocuments, reactiver, enCours } = props
  const isPt = useLocale() === 'pt'
  return (
    <>
      <article className="card list">
        <div className="card-h">
          <h2 className="card-t">{isPt ? 'Colaboradores ativos' : 'Collaborateurs actifs'}</h2>
          {modifiable && (
            <div className="eq-hb">
              <button type="button" className="btn" onClick={() => ouvrirDocuments()}>
                <FolderOpen className="i" aria-hidden="true" />{isPt ? 'Documentos da empresa' : "Documents de l'entreprise"}
              </button>
              <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{isPt ? 'Novo membro' : 'Nouveau membre'}</button>
            </div>
          )}
        </div>
        <Actifs {...props} />
        {incomplete && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
      </article>
      <article className="card mt">
        <div className="card-h"><h2 className="card-t">{isPt ? 'Inativos' : 'Inactifs'}</h2></div>
        {estManque(inactifs) && <p className="vazio">{phraseDuManque(inactifs, isPt)}</p>}
        {inactifs.length === 0 && <p className="vazio">{isPt ? 'Nenhum colaborador inativo.' : 'Aucun collaborateur inactif.'}</p>}
        {!estManque(inactifs) && inactifs.length > 0 && (
          <ul className="cb-ina">
            {inactifs.map((ligne) => (
              <li key={ligne.id}>
                <span className="who"><Avatar nom={ligne.nom} />{ligne.nom}</span>
                <span className="cap">{[nomDuRole(ligne.type, isPt), ligne.membre.rolePerso].filter(Boolean).join(' · ')}</span>
                <button type="button" className="btn btn-sm" aria-label={`${isPt ? 'Reativar' : 'Réactiver'} ${ligne.nom}`} disabled={enCours !== undefined} onClick={() => reactiver(ligne)}>
                  <RotateCcw className="i" aria-hidden="true" />{isPt ? 'Reativar' : 'Réactiver'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>
    </>
  )
}

function Actifs({ actifs, inactifs, incomplete, recus, pays, ouvrir, ouvrirDocuments }: Readonly<ListeDesMembresProps>) {
  const isPt = useLocale() === 'pt'
  if (estManque(actifs)) return <p className="vazio">{phraseDuManque(actifs, isPt)}</p>
  if (actifs.length === 0 && inactifs.length === 0 && !incomplete) {
    return (
      <EtatVide
        icone={Users} titre={isPt ? 'Nenhum colaborador' : 'Aucun collaborateur'}
        phrase={isPt ? 'Adicione os membros da sua empresa com os seus custos' : 'Ajoutez les membres de votre entreprise avec leurs coûts'}
      >
        <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
      </EtatVide>
    )
  }
  if (actifs.length === 0) return <p className="vazio">{isPt ? 'Sem colaboradores ativos.' : 'Aucun collaborateur actif.'}</p>
  return (
    <TableauAdaptatif
      libelle={isPt ? 'Colaboradores ativos' : 'Collaborateurs actifs'} className="cb-t" lignes={actifs} cleDe={({ id }) => id}
      colonnes={colonnesDe({ isPt, pays, recus, ouvrirDocuments })} attributsLigne={() => ({ className: 'cb-r', 'data-cb-edit': '' })} onOuvrir={ouvrir}
    />
  )
}

/** Montant d'une colonne de coûts, ou un tiret quand la fiche n'a pas de salaire. */
const cout = (montant?: number): string => (montant === undefined ? ABSENT : auCentime(montant))

/** Dès que la place manque, les marges se resserrent d'abord : aucune colonne ne se range à l'étape 0. */
function colonnesDe({ isPt, pays, recus, ouvrirDocuments }: { isPt: boolean } & Pick<ListeDesMembresProps, 'pays' | 'recus' | 'ouvrirDocuments'>): Colonne<LigneMembre>[] {
  return [
    {
      id: 'nom', titre: isPt ? 'Nome' : 'Nom', telephone: ['titre'],
      cellule: ({ nom, detail }, rangees) => <span className="cb-n"><span className="who"><Avatar nom={nom} />{nom}</span><small>{detail}</small>{rangees}</span>,
    },
    { id: 'type', titre: isPt ? 'Tipo' : 'Type', telephone: ['moitie', 4], cellule: ({ type }) => <Role type={type}>{nomDuRole(type, isPt)}</Role> },
    {
      id: 'contrat', titre: isPt ? 'Contrato' : 'Contrat', etroit: { etape: 2, sous: 'type' }, telephone: ['moitie', 5],
      cellule: ({ contrat, heures }) => (
        <><Contrat type={contrat}>{nomDuContratFinal(contrat, pays, isPt)}</Contrat><small className="dc-n">{nombre(heures, heures % 1 ? 1 : 0)}{INSECABLE}h/sem.</small></>
      ),
    },
    {
      id: 'cout', titre: isPt ? 'Custo/h' : 'Coût/h', classe: 'num', etroit: { etape: 1, sous: 'reel', avant: 'base' }, telephone: ['tiers', 6],
      cellule: ({ coutHoraire }) => auCentime(coutHoraire),
    },
    { id: 'reel', titre: isPt ? 'Custo real/h' : 'Coût réel/h', classe: 'num', telephone: ['tiers', 7], cellule: ({ coutReelH }) => <b>{cout(coutReelH)}</b> },
    { id: 'jour', titre: isPt ? 'Custo real/dia' : 'Coût réel/jour', classe: 'num', telephone: ['tiers', 8], cellule: ({ coutReelJour }) => cout(coutReelJour) },
    {
      id: 'indemnites', titre: isPt ? 'Subsídios' : 'Indemnités', classeCellule: 'cb-s', etroit: { etape: 3, sous: 'nom' }, telephone: ['ligne'],
      cellule: (ligne) => indemnitesDe(ligne, isPt),
    },
    {
      id: 'documents', titre: isPt ? 'Documentos' : 'Documents', telephone: ['actions'],
      cellule: (ligne) => (
        <>
          <button type="button" className="btn btn-sm" aria-label={`${isPt ? 'Documentos de' : 'Documents de'} ${ligne.nom}`} onClick={() => ouvrirDocuments(ligne)}>
            <FolderOpen className="i" aria-hidden="true" />{isPt ? 'Documentos' : 'Documents'}
          </button>
          <small className="dc-n">{resteAConsulter(recus.get(ligne.id), isPt)}</small>
        </>
      ),
    },
  ]
}

/** « 2 à consulter », sous le bouton Documents. Pas encore lu : une ligne vide, pour que le tableau ne bouge pas à la lecture. */
function resteAConsulter(documents: DocumentsRecus | undefined, isPt: boolean): string {
  if (!documents) return INSECABLE
  if (documents.aConsulter > 0) return `${nombre(documents.aConsulter)} ${isPt ? 'por consultar' : 'à consulter'}`
  if (documents.recus === 0) return isPt ? 'sem documentos' : 'aucun document'
  return isPt ? 'tudo consultado' : 'tout consulté'
}

/** Repas et trajet par jour, prime par mois : une pastille par indemnité versée. */
function indemnitesDe({ repas, trajet, prime }: LigneMembre, isPt: boolean): ReactNode {
  const parJour = isPt ? '/dia' : '/j'
  const versees = [
    { icone: Utensils, teinte: 'a', nom: isPt ? 'Refeição' : 'Repas', montant: repas, unite: parJour },
    { icone: Truck, teinte: 'b', nom: isPt ? 'Deslocação' : 'Déplacement', montant: trajet, unite: parJour },
    { icone: Gift, teinte: 'p', nom: isPt ? 'Prémio' : 'Prime', montant: prime, unite: isPt ? '/mês' : '/mois' },
  ].filter(({ montant }) => montant > 0)
  return versees.length > 0 ? <span className="cb-ch">{versees.map((indemnite) => <Indemnite key={indemnite.nom} {...indemnite} />)}</span> : ABSENT
}

function Indemnite({ icone: Icone, teinte, nom, montant, unite }: Readonly<{ icone: LucideIcon; teinte: string; nom: string; montant: number; unite: string }>) {
  return (
    <span className={`tom tom-${teinte}`} title={nom} role="img" aria-label={`${nom} ${euros(montant)}${unite}`}>
      <Icone className="i" aria-hidden="true" /><span>{euros(montant)}<small>{unite}</small></span>
    </span>
  )
}
