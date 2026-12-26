'use client'

import type { CSSProperties, ReactNode } from 'react'
import { TriangleAlert, X } from 'lucide-react'
import { libelleJoursTravail } from '@/lib/btp/calendrier-obra'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { COUPER } from '../commun/classes'
import { Role, Statut, type RoleEquipe } from '../commun/Etiquettes'
import { couleur } from '../commun/Frise'
import { rendreLeFocus } from '../commun/focus'
import { phraseDuManque, type Manque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { horaireDe, periodeDe, STATUTS, statutDe, tachesFermees, type Tache } from './lignes'

/** Ce qu'un compte qui gère les chantiers peut faire d'une tâche. */
export interface GestesDesTaches {
  avancer: (id: string, avancement: number) => void
  supprimer: (tache: Tache) => void
}

interface AvancementProps {
  taches: readonly Tache[]
  manque?: Manque
  /** Un seul chantier est montré : sa colonne ne dirait rien de plus. */
  unSeul: boolean
  /** Ce qui choisit les tâches montrées. */
  filtre: string
  metierDuNom: (nom: string) => RoleEquipe | undefined
  gestes?: GestesDesTaches
}

/** Toutes les tâches, avec leur avancement à faire glisser. */
export default function AvancementDesTaches({ taches, manque, unSeul, filtre, metierDuNom, gestes }: Readonly<AvancementProps>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Avanço das tarefas' : 'Avancement des tâches'
  // Sur une liste fermée ou coupée, ces nombres seraient faux.
  const compteurs = !manque && (
    <div className="tf-cnt">
      {STATUTS.map(({ id, ton, pt, fr }) => (
        <span key={id} className={`st ${ton} tc`}><b>{`${taches.filter(({ statut }) => statut === id).length}`}</b>{(isPt ? pt : fr).toLowerCase()}</span>
      ))}
    </div>
  )
  return (
    <Carte className="tf-card" titre={titre} droite={compteurs}>
      {taches.length > 0
        ? (
          <TableauAdaptatif
            className={unSeul ? 'tf-t um' : 'tf-t'} libelle={titre} colonnes={colonnesDuTableau({ isPt, metierDuNom, gestes })} lignes={taches} cleDe={({ id }) => id}
            filtre={filtre}
          />
        )
        : <p className="vazio">{texteSansTache(manque, isPt)}</p>}
      {taches.length > 0 && manque && <p className="vazio">{phraseDuManque(manque, isPt)}</p>}
    </Carte>
  )
}

function texteSansTache(manque: Manque | undefined, isPt: boolean): string {
  if (manque === 'ferme') return tachesFermees(isPt)
  if (manque) return phraseDuManque(manque, isPt)
  return isPt ? 'Sem tarefas planeadas.' : 'Aucune tâche planifiée.'
}

/** Couleur d'un responsable qui n'est pas un employé connu, un sous-traitant par exemple : il mène sa tâche. */
const RESPONSABLE: RoleEquipe = 'chef_chantier'

type EntreeColonnes = Pick<AvancementProps, 'metierDuNom' | 'gestes'> & { isPt: boolean }

function colonnesDuTableau({ isPt, metierDuNom, gestes }: EntreeColonnes): Colonne<Tache>[] {
  return [
    {
      id: 'tache', titre: isPt ? 'Tarefa' : 'Tâche', telephone: ['titreEtStatut'],
      cellule: (tache, rangees) => <Intitule tache={tache} metier={metierDuNom(tache.responsable) ?? RESPONSABLE} rangees={rangees} isPt={isPt} />,
    },
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', etroit: { etape: 1, sous: 'tache' }, telephone: ['moitie', 4],
      cellule: ({ chantier: { numero, titre } }) => <div className="tf-o">{numero && <b className="ref">{numero}</b>}<small title={titre}>{titre}</small></div>,
    },
    {
      id: 'jours', titre: isPt ? 'Dias e horário' : 'Jours et horaires', telephone: ['moitie', 5],
      cellule: (tache) => <Jours tache={tache} isPt={isPt} />,
    },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
      cellule: (tache) => <Statut ton={statutDe(tache).ton}>{isPt ? statutDe(tache).pt : statutDe(tache).fr}</Statut>,
    },
    {
      id: 'avancement', titre: isPt ? 'Avanço' : 'Avancement', telephone: ['ligne', 6],
      cellule: (tache) => <Avancement tache={tache} gestes={gestes} isPt={isPt} />,
    },
  ]
}

function Intitule({ tache, metier, rangees, isPt }: Readonly<{ tache: Tache; metier: RoleEquipe; rangees: ReactNode; isPt: boolean }>) {
  const { nom, devis, responsable } = tache
  const detail = [devis && ' · ', isPt ? 'Responsável: ' : 'Responsable : '].join('')
  return (
    <div className="tf-n">
      <i className="pg-dot" style={couleur(tache.couleur)} />
      <div style={COUPER}>
        <b>{nom}</b>
        {(devis || responsable) && (
          <small className="tf-resp">
            {devis}
            {responsable && <><span className="tf-rl">{detail}</span><Role type={metier}>{responsable}</Role></>}
          </small>
        )}
        {rangees}
      </div>
    </div>
  )
}

function Jours({ tache, isPt }: Readonly<{ tache: Tache; isPt: boolean }>) {
  const { debut, chantier: { joursOuvres }, joursTravailles, joursPerdus } = tache
  const jours = (n: number) => libelleJoursTravail(n, joursOuvres, isPt)
  const detail = [horaireDe(tache, isPt), debut && jours(joursTravailles)].filter(Boolean).join(' · ')
  return (
    <div className="tf-d">
      <b>{periodeDe(tache, isPt)}</b>
      {detail && <small>{detail}</small>}
      {joursPerdus > 0 && <small className="tf-late"><TriangleAlert className="i" aria-hidden="true" />{`${jours(joursPerdus)} ${isPt ? 'de atraso' : 'de retard'}`}</small>}
    </div>
  )
}

/** Le bouton part avec sa ligne : le clavier passe au curseur d'une ligne voisine, et non à son bouton, qu'une touche gardée enfoncée actionnerait. */
function passerALaVoisine(bouton: Element) {
  const ligne = bouton.closest('tr')
  const voisine = ligne?.nextElementSibling ?? ligne?.previousElementSibling
  rendreLeFocus(voisine?.querySelector('input') ?? null, { preventScroll: true })
}

function Avancement({ tache, gestes, isPt }: Readonly<{ tache: Tache; gestes?: GestesDesTaches; isPt: boolean }>) {
  const { id, nom, avancement } = tache
  const statut = statutDe(tache)
  const remplissage: CSSProperties & { '--p': string } = { '--p': `${avancement}%` }
  const supprimer = isPt ? 'Eliminar a tarefa' : 'Supprimer la tâche'
  return (
    <div className={`tf-av ${statut.classe}`}>
      <input
        type="range" min={0} max={100} step={5} value={avancement} style={remplissage} disabled={!gestes}
        aria-label={`${isPt ? 'Avanço de' : 'Avancement de'} ${nom}`} aria-valuetext={`${avancement}%, ${isPt ? statut.pt : statut.fr}`}
        onChange={(e) => gestes?.avancer(id, Number(e.target.value))}
      />
      <output>{`${avancement}%`}</output>
      {gestes && (
        <button className="icon-btn sm tf-x" type="button" title={supprimer} aria-label={`${supprimer} ${nom}`} onClick={(e) => { gestes.supprimer(tache); passerALaVoisine(e.currentTarget) }}>
          <X className="i" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
