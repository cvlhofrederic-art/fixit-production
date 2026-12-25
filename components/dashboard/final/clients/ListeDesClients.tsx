'use client'

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { CalendarPlus, FileText, Pencil, Trash2 } from 'lucide-react'
import type { FicheClient } from '@/lib/base-clients'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { classes } from '../commun/classes'
import { BoutonAction, Categorie } from '../commun/Etiquettes'
import { ABSENT, euros } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { FAMILLES, type LigneClient } from './lignes'

/** Ce que ce compte peut faire d'un client ; un geste absent n'a pas de bouton. */
export interface Gestes {
  devis?: (client: FicheClient) => void
  rendezVous?: (nom: string) => void
  /** Pas sur un client qui a un compte Vitfix : sa fiche est la sienne. */
  modifier?: (client: FicheClient) => void
  supprimer?: (ligne: LigneClient) => void
}

interface ListeDesClientsProps {
  lignes: readonly LigneClient[]
  /** Ce qui choisit les lignes : le filtre et la recherche. */
  filtre: string
  /** Aucun client dans la base, avant tout filtre. */
  baseVide: boolean
  /** Les clients qui ont un compte n'ont pas pu être lus : la liste n'est pas entière. */
  incomplete: boolean
  /** Client dont la fiche est dépliée. */
  ouvert?: string
  /** Déplie la fiche d'un client, ou la replie. */
  basculer: (id: string) => void
  ficheDe: (ligne: LigneClient) => ReactNode
  gestes: Gestes
}

/** Tableau des clients : un clic sur une ligne, ou Entrée sur le nom, déplie sa fiche. */
export default function ListeDesClients({ lignes, filtre, baseVide, incomplete, ouvert, basculer, ficheDe, gestes }: Readonly<ListeDesClientsProps>) {
  const isPt = useLocale() === 'pt'
  // Un lecteur d'écran, lui, clique sur le nom : la ligne reçoit ce clic.
  const auClavier = (id: string) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!e.repeat) basculer(id)
  }
  const auClic = (id: string) => (e: MouseEvent) => {
    if (e.target instanceof Element && !e.target.closest('a,button')) basculer(id)
  }

  const colonnes: readonly Colonne<LigneClient>[] = [
    {
      id: 'nom', titre: isPt ? 'Nome' : 'Nom', telephone: ['titreEtStatut'],
      cellule: ({ id, nom, ville }, rangees) => (
        <span className="who">
          <Avatar nom={nom} className="mg-av" />
          <span className="c2"><b role="button" tabIndex={0} aria-expanded={id === ouvert} onKeyDown={auClavier(id)}>{nom}</b><small>{ville}</small>{rangees}</span>
        </span>
      ),
    },
    {
      id: 'type', titre: isPt ? 'Tipo' : 'Type', etroit: { etape: 1, sous: 'nom' }, telephone: ['statut'],
      cellule: ({ type, famille }) => <Categorie teinte={FAMILLES[famille].teinte}>{type}</Categorie>,
    },
    {
      id: 'contact', titre: isPt ? 'Contacto' : 'Contact', telephone: ['ligne', 4],
      cellule: ({ telephone, email }) => (
        <span className="c2">
          {telephone && <span>{telephone}</span>}
          {email && <small>{email}</small>}
          {!telephone && !email && <span className="cap">{isPt ? 'Sem contacto registado' : 'Aucun contact enregistré'}</span>}
        </span>
      ),
    },
    { id: 'chantiers', titre: isPt ? 'Obras' : 'Chantiers', classe: 'num', telephone: ['moitie', 5], cellule: ({ chantiers }) => chantiers ?? ABSENT },
    {
      id: 'ca', titre: isPt ? 'VN acumulado' : 'CA cumulé', classe: 'num', telephone: ['moitie', 6],
      cellule: ({ ca }) => (ca === undefined ? ABSENT : euros(ca)),
    },
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', etroit: { etape: 2, forme: 'icones' }, telephone: ['actions'],
      cellule: (ligne) => <Actions ligne={ligne} {...gestes} isPt={isPt} />,
    },
  ]
  const aucun = isPt ? 'Nenhum cliente encontrado' : 'Aucun client trouvé'
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Clientes' : 'Clients'} className="tbl cl-tbl" colonnes={colonnes} lignes={lignes} cleDe={({ id }) => id} filtre={filtre}
        attributsLigne={({ id }) => ({ className: classes('co-row cl-row', id === ouvert && 'sel'), onClick: auClic(id) })}
        ligneDepliee={(ligne) => (ligne.id === ouvert ? { className: 'cl-ficha', children: ficheDe(ligne) } : null)}
        vide={baseVide ? phraseDuManque('non lue', isPt) : aucun}
      />
      {incomplete && !baseVide && <p className="vazio">{isPt ? 'Clientes com conta Vitfix não carregados' : 'Clients des comptes Vitfix non chargés'}</p>}
    </article>
  )
}

function Actions({ ligne, devis, rendezVous, modifier, supprimer, isPt }: Readonly<Gestes & { ligne: LigneClient; isPt: boolean }>) {
  const { fiche, nom, compte } = ligne
  // `title` : sous 1 560 px, la feuille réduit ces boutons à leur icône.
  const bouton = (Icone: typeof FileText, texte: string, agir: () => void) => (
    <button type="button" className="btn btn-sm so-ic" title={texte} aria-label={`${texte} ${nom}`} onClick={agir}><Icone className="i" aria-hidden="true" />{texte}</button>
  )
  return (
    <div className="oc-acts">
      {devis && bouton(FileText, isPt ? 'Orçamentos' : 'Devis', () => devis(fiche))}
      {rendezVous && bouton(CalendarPlus, isPt ? 'Marcação' : 'Rendez-vous', () => rendezVous(fiche.name))}
      {modifier && !compte && <BoutonAction icone={Pencil} libelle={isPt ? 'Editar' : 'Modifier'} objet={nom} onClick={() => modifier(fiche)} />}
      {supprimer && !compte && <BoutonAction icone={Trash2} libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={nom} danger onClick={() => supprimer(ligne)} />}
    </div>
  )
}
