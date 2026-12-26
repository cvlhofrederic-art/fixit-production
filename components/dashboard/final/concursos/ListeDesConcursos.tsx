'use client'

import { useLayoutEffect, useRef } from 'react'
import { dateDeCle } from '@/lib/agenda/dates'
import { referenceDuConcurso, type ConcursoLu } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Echeance, Statut, Tuile } from '../commun/Etiquettes'
import { rendreLeFocus } from '../commun/focus'
import { ABSENT, euros, jourMoisAnnee } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { delaiEnMots } from './remise'
import { nomDeLEcran, statutDe } from './statuts'

/** Appel d'offres dont on vient de refermer le métré, et le défilement de la liste quand on l'a ouvert. */
export interface Retour { id: string; hauteur: number }

interface ListeDesConcursosProps {
  concursos: readonly ConcursoLu[]
  retour: Retour | null
  onOuvrir: (id: string, hauteur: number) => void
}

const zoneDe = (element: HTMLElement | null) => element?.closest('.v5-ct')

/** Tableau des appels d'offres ; une ligne ouvre son métré. */
export function ListeDesConcursos({ concursos, retour, onOuvrir }: Readonly<ListeDesConcursosProps>) {
  const isPt = useLocale() === 'pt'
  const carte = useRef<HTMLElement>(null)
  // En revenant d'un métré, la liste reprend où on l'avait laissée, sur la même ligne.
  useLayoutEffect(() => {
    const zone = zoneDe(carte.current)
    if (!retour || !zone) return
    zone.scrollTop = retour.hauteur
    const lignes = Array.from(zone.querySelectorAll<HTMLElement>('[data-co]'))
    rendreLeFocus(lignes.find((ligne) => ligne.dataset.co === retour.id) ?? null, { preventScroll: true })
  }, [retour])

  const colonnes: readonly Colonne<ConcursoLu>[] = [
    { id: 'reference', titre: isPt ? 'Ref.' : 'Réf.', telephone: ['reference'], cellule: ({ id }) => <b className="ref">{referenceDuConcurso(id)}</b> },
    {
      id: 'titre', titre: isPt ? 'Título' : 'Titre', telephone: ['titre'],
      cellule: ({ titre }) => <span className="c-ic"><Tuile {...tuileDe(titre)} /><b style={couperUnMotLong(titre)}>{titre || ABSENT}</b></span>,
    },
    {
      id: 'client', titre: isPt ? 'Cliente (dono de obra)' : "Client (maître d'ouvrage)", etroit: { etape: 0, sous: 'titre' }, telephone: ['ligne'],
      cellule: ({ client }) => { const coupe = couperUnMotLong(client); return coupe ? <span style={coupe}>{client}</span> : client || ABSENT },
    },
    { id: 'delai', titre: isPt ? 'Prazo' : 'Délai', telephone: ['moitie', 5], cellule: (concurso) => <Delai concurso={concurso} isPt={isPt} /> },
    {
      id: 'budget', titre: isPt ? 'Orçamento estimado' : 'Budget estimé', classe: 'num', telephone: ['moitie', 6],
      cellule: ({ montantEstime }) => (montantEstime > 0 ? euros(montantEstime) : ABSENT),
    },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
      cellule: (concurso) => { const { nom, ton } = statutDe(concurso, isPt); return <Statut ton={ton}>{nom}</Statut> },
    },
  ]
  return (
    <article className="card tcard" ref={carte}>
      <TableauAdaptatif
        libelle={nomDeLEcran(isPt)} className="tbl co-tbl" colonnes={colonnes} lignes={concursos} cleDe={({ id }) => id} jusqua={retour?.id}
        attributsLigne={({ id }) => ({ className: 'co-row', 'data-co': id })} onOuvrir={({ id }) => onOuvrir(id, zoneDe(carte.current)?.scrollTop ?? 0)}
        vide={isPt ? 'Sem concursos' : "Aucun appel d'offres"}
      />
    </article>
  )
}

const tuileDe = (titre: string) => {
  const { icone, teinte } = metierDe(titre)
  return { icone, teinte }
}

function Delai({ concurso, isPt }: Readonly<{ concurso: ConcursoLu; isPt: boolean }>) {
  const { jours, dateRemise, statut } = concurso
  if (jours === null) return ABSENT
  return <Echeance jours={jours} reglee={statut !== 'en_cours'} titre={delaiEnMots(concurso, isPt)}>{jourMoisAnnee(dateDeCle(dateRemise))}</Echeance>
}
