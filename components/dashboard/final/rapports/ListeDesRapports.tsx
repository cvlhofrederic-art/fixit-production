'use client'

import { useMemo, useState } from 'react'
import { Check, Download, Eye, Mail, Pencil, Trash2 } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { RapportIntervention } from '@/lib/rapports-intervention'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { EtatVide } from '../commun/EtatVide'
import { BoutonAction, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { chercher, type LigneRapport } from './lignes'

type Geste = (rapport: RapportIntervention) => void

interface ListeDesRapportsProps {
  lignes: readonly LigneRapport[]
  /** Pourquoi la liste n'est peut-être pas entière. */
  avertissement?: string
  /** Rapport dont le PDF se prépare. */
  pdfEnCours: string | null
  telecharger: Geste
  /** Ouvre la fenêtre d'un rapport. */
  ouvrir: Geste
  /** Gestes qui écrivent ; absents pour un compte qui lit seulement. */
  ecriture?: Readonly<Record<'supprimer' | 'marquerEnvoye' | 'preparerCourriel', Geste>>
}

/** Recherche et tableau des rapports. */
export default function ListeDesRapports({ lignes, avertissement, pdfEnCours, telecharger, ouvrir, ecriture }: Readonly<ListeDesRapportsProps>) {
  const isPt = useLocale() === 'pt'
  const [texte, setTexte] = useState('')
  const trouvees = useMemo(() => chercher(lignes, texte), [lignes, texte])

  const actions = ({ rapport, nom, envoye }: LigneRapport) => {
    const marquer = isPt ? 'Marcar como enviado' : 'Marquer comme envoyé'
    const courriel = isPt ? 'Email' : 'E-mail'
    return (
      <div className="rl-a">
        <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} objet={nom} aria-busy={pdfEnCours === rapport.id} onClick={() => telecharger(rapport)} />
        {ecriture ? (
          <>
            <BoutonAction icone={Pencil} libelle={isPt ? 'Editar' : 'Modifier'} objet={nom} onClick={() => ouvrir(rapport)} />
            <BoutonAction icone={Trash2} libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={nom} danger onClick={() => ecriture.supprimer(rapport)} />
            {!envoye && (
              <button type="button" className="btn btn-sm" aria-label={`${marquer} ${nom}`} onClick={() => ecriture.marquerEnvoye(rapport)}>
                <Check className="i" aria-hidden="true" />{marquer}
              </button>
            )}
            <button type="button" className="btn btn-sm" aria-label={`${courriel} ${nom}`} onClick={() => ecriture.preparerCourriel(rapport)}>
              <Mail className="i" aria-hidden="true" />{courriel}
            </button>
          </>
        ) : <BoutonAction icone={Eye} libelle={isPt ? 'Consultar' : 'Consulter'} objet={nom} onClick={() => ouvrir(rapport)} />}
      </div>
    )
  }

  const sansClient = isPt ? 'Cliente não definido' : 'Client non défini'
  const [oui, non] = isPt ? ['Enviado', 'Não enviado'] : ['Envoyé', 'Non envoyé']
  const colonnes: readonly Colonne<LigneRapport>[] = [
    {
      id: 'reference', titre: isPt ? 'Ref.' : 'Réf.', telephone: ['reference'],
      cellule: ({ reference, numero, objet }, rangees) => (
        <span className="c-ic">
          <Tuile {...metierDe(objet)} />
          <span className="c2"><b className="ref">{reference || ABSENT}</b>{numero && <small className="rl-o">{numero}</small>}{rangees}</span>
        </span>
      ),
    },
    {
      id: 'client', titre: isPt ? 'Cliente' : 'Client', cellule: ({ client }) => client || sansClient, classeCellule: ({ client }) => (client ? undefined : 'muted'),
      etroit: { etape: 1, sous: 'motif' }, telephone: ['moitie', 4],
    },
    { id: 'motif', titre: isPt ? 'Motivo' : 'Motif', classeCellule: 'rl-m', cellule: ({ motif }) => motif || ABSENT, telephone: ['titre'] },
    {
      id: 'date', titre: isPt ? 'Data' : 'Date', classeCellule: 'nw', cellule: ({ jour }) => (jour ? jourMoisAnnee(dateDeCle(jour)) : ABSENT),
      etroit: { etape: 0, sous: 'reference' }, telephone: ['moitie', 5],
    },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', classeCellule: 'nw', telephone: ['moitie', 6],
      cellule: ({ statut, ton }) => (statut ? <Statut ton={ton}>{statut}</Statut> : ABSENT),
    },
    {
      id: 'envoi', titre: isPt ? 'Envio' : 'Envoi', etroit: { etape: 2, sous: 'statut' }, telephone: ['statut'],
      cellule: ({ envoye }) => <Statut ton={envoye ? 'info' : 'warn'}>{envoye ? oui : non}</Statut>,
    },
    { id: 'actions', titre: isPt ? 'Ações' : 'Actions', cellule: actions, etroit: { etape: 3, forme: 'icones' }, telephone: ['actions'] },
  ]
  return (
    <article className="card list mt">
      <BarreOutils>
        <Recherche
          libelle={isPt ? 'Pesquisar relatórios' : 'Rechercher un rapport'} valeur={texte} onChanger={setTexte}
          invite={isPt ? 'Pesquisar por referência, cliente ou motivo' : 'Rechercher par référence, client ou motif'}
        />
      </BarreOutils>
      <TableauAdaptatif
        libelle={isPt ? 'Relatórios de obra' : 'Rapports de chantier'} className="wide rl-t" data-filter="rel" colonnes={colonnes} lignes={trouvees} cleDe={({ id }) => id}
      />
      {lignes.length > 0 && trouvees.length === 0 && <EtatVide />}
      {avertissement && <p className="vazio">{avertissement}</p>}
    </article>
  )
}
