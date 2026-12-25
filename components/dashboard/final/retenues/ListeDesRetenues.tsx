'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type { Retenues } from '@/hooks/dashboard/useRetenues'
import { dateDeCle } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import { CelluleChantier } from '../commun/CelluleChantier'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, jourMoisAnnee, nomCourt } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { repereDe, STATUTS, type LigneRetenue } from './lignes'

const jour = (cle: string | undefined): string => (cle ? jourMoisAnnee(dateDeCle(cle)) : ABSENT)

/** Bouton d'une ligne, selon l'état de la retenue. */
const GESTES = {
  active: { pt: 'Pedir libertação', fr: 'Demander la libération', classe: 'btn btn-sm' },
  mainlevée_demandée: { pt: 'Libertar', fr: 'Libérer', classe: 'btn btn-sm btn-y' },
} as const

interface ListeDesRetenuesProps extends Pick<Retenues, 'demanderLiberation' | 'liberer'> {
  retenues: readonly LigneRetenue[] | Manque
}

/** Tableau des retenues ; un bouton par ligne la fait avancer : libération demandée, puis retenue libérée. */
export default function ListeDesRetenues({ retenues, demanderLiberation, liberer }: Readonly<ListeDesRetenuesProps>) {
  const isPt = useLocale() === 'pt'
  const [enCours, setEnCours] = useState(false)
  if (estManque(retenues)) return <article className="card tcard"><p className="vazio">{phraseDuManque(retenues, isPt)}</p></article>

  // Le bouton garde le focus pendant l'envoi : un second appui est ignoré, plutôt que le bouton grisé.
  const avancer = async ({ id, statut, montantRetenu }: LigneRetenue) => {
    if (enCours) return
    setEnCours(true)
    const demandee = statut === 'mainlevée_demandée'
    const reussi = await (demandee ? liberer(id) : demanderLiberation(id))
    setEnCours(false)
    // Un refus est déjà expliqué par un message.
    if (!reussi) return
    const demande = isPt ? 'Libertação pedida' : 'Libération demandée'
    const liberee = isPt ? 'Retenção libertada:' : `Retenue libérée${INSECABLE}:`
    toast.success(demandee ? `${liberee} ${euros(montantRetenu)}` : demande)
  }
  const action = (retenue: LigneRetenue) => {
    if (retenue.statut === 'libérée') return null
    const { pt, fr, classe } = GESTES[retenue.statut]
    const texte = isPt ? pt : fr
    const nom = retenue.numero ? nomCourt(retenue.chantier) : retenue.chantier
    return <button type="button" className={classe} aria-label={`${texte} · ${nom}`} onClick={() => void avancer(retenue)}>{texte}</button>
  }

  const colonnes: readonly Colonne<LigneRetenue>[] = [
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titre'],
      cellule: (retenue, rangees) => (
        <span className="c-ic"><Tuile {...metierDe(retenue.chantier)} /><CelluleChantier nom={retenue.chantier} precisions={[repereDe(retenue)]} rangees={rangees} /></span>
      ),
    },
    { id: 'client', titre: isPt ? 'Cliente' : 'Client', cellule: ({ client }) => client || ABSENT, etroit: { etape: 1, sous: 'chantier' }, telephone: ['moitie', 5] },
    {
      id: 'contrat', titre: isPt ? 'Contrato s/ IVA' : 'Contrat HT', classe: 'num', cellule: ({ montantMarche }) => euros(montantMarche),
      etroit: { etape: 2, sous: 'retenu', avant: isPt ? 'contrato' : 'contrat' }, telephone: ['moitie', 6],
    },
    {
      id: 'retenu', titre: isPt ? 'Retido' : 'Retenu', classe: 'num', telephone: ['moitie', 7],
      cellule: ({ montantRetenu, tauxRetenue, caution }, rangees) => {
        const garantie = isPt ? 'caução bancária' : 'caution bancaire'
        const taux = `${String(tauxRetenue).replace('.', ',')}${INSECABLE}%`
        return <span className="c2"><b>{euros(montantRetenu)}</b><small>{caution ? `${taux} · ${garantie}` : taux}</small>{rangees}</span>
      },
    },
    {
      id: 'fin', titre: isPt ? 'Fim dos trabalhos' : 'Fin des travaux', telephone: ['moitie', 8],
      cellule: ({ dateFinTravaux, liberation }) => (
        <span className="c2">{jour(dateFinTravaux)}{liberation && <small>{isPt ? 'libertação a' : 'libération le'} {jour(liberation)}</small>}</span>
      ),
    },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['ligne', 4],
      cellule: ({ statut, dateLiberation }, rangees) => {
        const { ton, pt, fr } = STATUTS[statut]
        return (
          <span className="c2">
            <Statut ton={ton}>{isPt ? pt : fr}</Statut>
            {statut === 'libérée' && dateLiberation && <small>{isPt ? 'em' : 'le'} {jour(dateLiberation)}</small>}
            {rangees}
          </span>
        )
      },
    },
    { id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', cellule: action, etroit: { etape: 3, sous: 'statut' }, telephone: ['actions'] },
  ]
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Retenções para garantia' : 'Retenues de garantie'} className="tbl rt-tbl" colonnes={colonnes} lignes={retenues} cleDe={({ id }) => id}
        vide={isPt ? 'Sem retenções registadas' : 'Aucune retenue enregistrée'}
      />
    </article>
  )
}
