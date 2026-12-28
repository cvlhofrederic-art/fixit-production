'use client'

import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { couperUnMotLong } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ETATS, joursRestants, moisGagnes, PLAFOND, type Invitee } from './lignes'

/** Entreprises inscrites avec le lien, et ce qu'elles ont rapporté. */
export default function ListeDesInvitees({ invitees }: Readonly<{ invitees: readonly Invitee[] }>) {
  const isPt = useLocale() === 'pt'
  const colonnes: readonly Colonne<Invitee>[] = [
    {
      id: 'entreprise', titre: isPt ? 'Empresa' : 'Entreprise', telephone: ['titre'],
      cellule: ({ nom }) => <span className="who" style={couperUnMotLong(nom)}><Avatar nom={nom} />{nom}</span>,
    },
    { id: 'date', titre: isPt ? 'Data' : 'Date', telephone: ['moitie', 5], cellule: ({ inscrite }) => (inscrite ? jourMoisAnnee(inscrite) : ABSENT) },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['ligne', 4],
      cellule: ({ etat, joursRestants: jours }) => (
        <><Statut ton={ETATS[etat].ton}>{ETATS[etat][isPt ? 'pt' : 'fr']}</Statut>{jours !== undefined && <small className="rp-f">{joursRestants(jours, isPt)}</small>}</>
      ),
    },
    {
      id: 'bonus', titre: isPt ? 'Bónus' : 'Bonus', classe: 'num', telephone: ['moitie', 6],
      cellule: ({ mois }) => (mois > 0 ? <b className="rp-b">{moisGagnes(mois, isPt)}</b> : ABSENT),
    },
  ]
  return (
    <article className="card tcard">
      <TableauAdaptatif
        className="tbl" libelle={isPt ? 'Empresas referenciadas' : 'Entreprises parrainées'} colonnes={colonnes} lignes={invitees} cleDe={({ cle }) => cle}
        vide={isPt ? 'Ainda não referenciou nenhuma empresa' : "Vous n'avez encore parrainé aucune entreprise"}
      />
      {invitees.length >= PLAFOND && (
        <p className="cap">{isPt ? `Lista incompleta: só as ${PLAFOND} empresas mais recentes.` : `Liste incomplète : seulement les ${PLAFOND} entreprises les plus récentes.`}</p>
      )}
    </article>
  )
}
