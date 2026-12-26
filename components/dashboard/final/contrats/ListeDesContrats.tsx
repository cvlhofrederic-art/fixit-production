'use client'

import { Download, Eye } from 'lucide-react'
import { toast } from 'sonner'
import type { Contrats } from '@/hooks/dashboard/useContrats'
import { dateDeCle } from '@/lib/agenda/dates'
import type { ContratItem } from '@/lib/contrats'
import { useTranslation } from '@/lib/i18n/context'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { Categorie, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ETATS, TYPES, type LigneContrat } from './lignes'

interface ListeDesContratsProps extends Pick<Contrats, 'pdfEnCours' | 'telechargerPdf'> {
  lignes: readonly LigneContrat[]
  /** Ce qui choisit les lignes : le filtre. */
  filtre: string
  /** Nom de la société, l'autre partie de chaque contrat. */
  societe: string
  /** Les sous-traitances n'ont pas pu être lues : la liste n'est pas entière. */
  incomplete: boolean
  aller: Aller
}

/** Tableau des contrats : le PDF pour ceux de cet écran, un lien vers leur module pour les sous-traitances. */
export default function ListeDesContrats({ lignes, filtre, societe, incomplete, aller, pdfEnCours, telechargerPdf }: Readonly<ListeDesContratsProps>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'

  // Le bouton garde le focus pendant la création du PDF : un second appui est ignoré, plutôt que le bouton grisé.
  const telecharger = async (contrat: ContratItem) => {
    if (pdfEnCours) return
    if (!await telechargerPdf(contrat)) toast.error(t('proDash.gestionnaire.contrats.erreurPdf'))
  }
  const action = ({ contrat, reference }: LigneContrat) => {
    if (!contrat) {
      const voir = isPt ? 'Ver' : 'Voir'
      return <LienEcran className="btn btn-sm" vers="sous_traitance" aller={aller} aria-label={`${voir} ${reference}`}><Eye className="i" aria-hidden="true" />{voir}</LienEcran>
    }
    const enCours = pdfEnCours === contrat.id
    return (
      <button
        type="button" className="btn btn-sm" aria-label={`${t('proDash.gestionnaire.contrats.telechargerPdf')} ${reference}`} aria-busy={enCours}
        onClick={() => void telecharger(contrat)}
      >
        <Download className="i" aria-hidden="true" />{enCours ? 'PDF…' : 'PDF'}
      </button>
    )
  }

  const colonnes: readonly Colonne<LigneContrat>[] = [
    {
      id: 'reference', titre: isPt ? 'Ref.' : 'Réf.', telephone: ['titreEtStatut'],
      cellule: ({ reference, titre, objet }) => (
        <span className="c-ic"><Tuile {...metierDe(objet)} /><span className="c2"><b className="ref">{reference}</b><small>{titre}</small></span></span>
      ),
    },
    {
      id: 'type', titre: isPt ? 'Tipo' : 'Type', etroit: { etape: 0 }, telephone: ['moitie', 5],
      cellule: ({ type, cleType }) => <Categorie teinte={cleType ? TYPES[cleType].teinte : 'yellow'}>{type}</Categorie>,
    },
    { id: 'parties', titre: isPt ? 'Partes' : 'Parties', telephone: ['ligne', 4], cellule: ({ partie }) => <span className="c2"><b>{partie}</b><small>{societe}</small></span> },
    {
      id: 'montant', titre: isPt ? 'Montante' : 'Montant', classe: 'num', telephone: ['moitie', 6],
      cellule: ({ montant, periodicite }) => (montant === undefined ? ABSENT : <span className="c2"><b>{euros(montant)}</b><small>{periodicite}</small></span>),
    },
    {
      id: 'date', titre: isPt ? 'Data' : 'Date', etroit: { etape: 0, sous: 'statut' }, telephone: ['moitie', 7],
      cellule: ({ debut, fin }) => {
        const jusque = fin && `${isPt ? 'até' : "jusqu'au"} ${jourMoisAnnee(dateDeCle(fin))}`
        const sansFin = isPt ? 'sem data de fim' : 'sans date de fin'
        return <span className="c2">{debut ? jourMoisAnnee(dateDeCle(debut)) : ABSENT}<small>{jusque ?? sansFin}</small></span>
      },
    },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: ({ etat, statut }) => <Statut ton={etat ? ETATS[etat].ton : 'mute'}>{statut}</Statut> },
    { id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', cellule: action, telephone: ['action'] },
  ]
  const nonLues = phraseDuManque('non lue', isPt)
  const aucun = isPt ? 'Sem contratos' : 'Aucun contrat'
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Contratos' : 'Contrats'} className="tbl" colonnes={colonnes} lignes={lignes} cleDe={({ id }) => id} filtre={filtre}
        vide={incomplete ? nonLues : aucun}
      />
      {incomplete && lignes.length > 0 && <p className="vazio">{isPt ? 'Subempreitadas não carregadas' : 'Sous-traitances non chargées'}</p>}
    </article>
  )
}
