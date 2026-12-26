'use client'

import type { ReactNode } from 'react'
import { MessagesSquare } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import type { CandidatureLue } from '@/lib/marches/candidatures'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee, POINT } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { dire, GENRES, STATUTS } from './textes'

interface CandidaturesBolsaProps {
  candidatures: readonly CandidatureLue[] | Manque
  ecrire: (candidature: CandidatureLue) => void
}

/** Deuxième onglet : les offres envoyées par la société. */
export function CandidaturesBolsa({ candidatures, ecrire }: Readonly<CandidaturesBolsaProps>) {
  const isPt = useLocale() === 'pt'
  if (estManque(candidatures)) return <div className="card"><p className="vazio">{phraseDuManque(candidatures, isPt)}</p></div>
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Candidaturas' : 'Candidatures'} className="tbl" colonnes={colonnesDe(ecrire, isPt)} lignes={candidatures} cleDe={({ id }) => id}
        vide={isPt ? 'Ainda não enviou propostas' : "Vous n'avez pas encore envoyé d'offres"}
      />
    </article>
  )
}

const colonnesDe = (ecrire: CandidaturesBolsaProps['ecrire'], isPt: boolean): readonly Colonne<CandidatureLue>[] => [
  { id: 'titre', titre: isPt ? 'Oportunidade' : 'Opportunité', telephone: ['titreEtStatut'], cellule: (candidature, rangees) => <Opportunite candidature={candidature} rangees={rangees} isPt={isPt} /> },
  {
    id: 'annonceur', titre: isPt ? 'Anunciante' : 'Annonceur', etroit: { etape: 1, sous: 'titre' },
    cellule: ({ annonceur }) => (couperUnMotLong(annonceur) ? <span style={COUPER}>{annonceur}</span> : annonceur || ABSENT),
  },
  { id: 'type', titre: isPt ? 'Tipo' : 'Type', etroit: { etape: 3, sous: 'titre' }, cellule: ({ genre }) => <span className={`bo-p ${genre}`}>{dire(GENRES[genre].court, isPt)}</span> },
  { id: 'prix', titre: isPt ? 'Preço proposto' : 'Prix proposé', classe: 'num', cellule: ({ prix }) => (prix === null ? ABSENT : euros(prix)) },
  { id: 'envoyee', titre: isPt ? 'Enviada' : 'Envoyée', etroit: { etape: 2, sous: 'statut' }, cellule: ({ envoyee }) => (envoyee ? jourMoisAnnee(dateDeCle(envoyee)) : ABSENT) },
  {
    id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
    cellule: ({ statut }) => (statut ? <Statut ton={STATUTS[statut].ton}>{dire(STATUTS[statut].nom, isPt)}</Statut> : ABSENT),
  },
  {
    id: 'actions', titre: <span className="sr">{isPt ? 'Ações' : 'Actions'}</span>, classe: 'r', telephone: ['actions'],
    cellule: (candidature) => (
      <button type="button" className="btn btn-sm" onClick={() => ecrire(candidature)}><MessagesSquare className="i" aria-hidden="true" />{isPt ? 'Mensagens' : 'Messages'}</button>
    ),
  },
]

function Opportunite({ candidature: { titre, delai, materiaux }, rangees, isPt }: Readonly<{ candidature: CandidatureLue; rangees: ReactNode; isPt: boolean }>) {
  // Assez court pour tenir sur la ligne du délai, comme les mots de la maquette.
  const compris = materiaux && (isPt ? 'com materiais' : 'matériaux inclus')
  const offre = [delai, compris].filter(Boolean).join(POINT) || ABSENT
  const { icone, teinte } = metierDe(titre)
  return (
    <span className="c-ic">
      <Tuile icone={icone} teinte={teinte} />
      <span className="c2"><b style={couperUnMotLong(titre)}>{titre || ABSENT}</b><small style={couperUnMotLong(delai)}>{offre}</small>{rangees}</span>
    </span>
  )
}
