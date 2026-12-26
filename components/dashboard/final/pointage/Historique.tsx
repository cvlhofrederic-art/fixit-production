'use client'

import { useState } from 'react'
import { Download, Plus, Trash2 } from 'lucide-react'
import { notesAffichees } from '@/lib/btp/pointages-historique'
import { etatDuPointage, type PointageSuivi } from '@/lib/btp/pointages-indicateurs'
import { Avatar } from '../commun/Avatar'
import { COUPER } from '../commun/classes'
import { BoutonAction, Statut } from '../commun/Etiquettes'
import { ABSENT, INSECABLE } from '../commun/formats'
import { Suppression } from '../commun/Suppression'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { deNom, particuleDe } from '../comptes/lignes'
import { ETATS, heuresEcrites, jourAbrege, nomDeLEcran } from './lignes'
import { EtiquetteMethode } from './Methode'
import ResumeDeLaSemaine from './ResumeDeLaSemaine'
import { useHistorique, type EtatHistorique, type FiltresHistorique } from './useHistorique'
import type { SuiviDesHeures } from './useSuiviDesHeures'

interface HistoriqueProps {
  suivi: SuiviDesHeures
  /** Ouvre la saisie d'un pointage à la main. */
  saisir: () => void
  isPt: boolean
}

/** Onglet « Historique » : tous les pointages de la société, leur export, et la semaine de chacun. */
export default function Historique({ suivi, saisir, isPt }: Readonly<HistoriqueProps>) {
  const historique = useHistorique(suivi, isPt)
  const [aSupprimer, setASupprimer] = useState<PointageSuivi>()
  const { lignes, bilan, cleDuFiltre } = historique
  return (
    <>
      <article className="card list">
        <Barre historique={historique} saisir={saisir} isPt={isPt} />
        <p className="cap rh-cap" role="status">{bilan}</p>
        {lignes.length === 0
          ? <p className="vazio">{isPt ? 'Nenhum registo com estes filtros.' : 'Aucun pointage avec ces filtres.'}</p>
          : (
            <TableauAdaptatif
              className="rh-t" libelle={isPt ? 'Registos de horas' : 'Pointages'} colonnes={colonnesDe(suivi, setASupprimer, isPt)} lignes={lignes}
              cleDe={({ id }) => id} filtre={cleDuFiltre}
            />
          )}
      </article>
      <ResumeDeLaSemaine suivi={suivi} isPt={isPt} />
      {aSupprimer && <SupprimerPointage pointage={aSupprimer} suivi={suivi} fermer={() => setASupprimer(undefined)} isPt={isPt} />}
    </>
  )
}

interface BarreProps {
  historique: EtatHistorique
  saisir: () => void
  isPt: boolean
}

function Barre({ historique: { filtres, filtrer, personnes, voirTout, exporter, lignes }, saisir, isPt }: Readonly<BarreProps>) {
  return (
    <div className="rh-bar">
      <button type="button" className="btn btn-y" onClick={saisir}><Plus className="i" aria-hidden="true" />{isPt ? 'Registar manualmente' : 'Pointer manuellement'}</button>
      <input type="date" aria-label={isPt ? 'Data' : 'Date'} value={filtres.date} onChange={(e) => filtrer({ date: e.target.value })} />
      <select aria-label={isPt ? 'Colaborador' : 'Collaborateur'} value={filtres.personne} onChange={(e) => filtrer({ personne: e.target.value })}>
        <option value="">{isPt ? 'Todos os colaboradores' : 'Tous les collaborateurs'}</option>
        {personnes.map(({ cle, nom }) => <option key={cle} value={cle}>{nom}</option>)}
      </select>
      <select aria-label={isPt ? 'Método' : 'Mode'} value={filtres.methode} onChange={(e) => filtrer({ methode: e.target.value as FiltresHistorique['methode'] })}>
        <option value="">{isPt ? 'Todos os métodos' : 'Tous les modes'}</option>
        <option value="automatique">{isPt ? 'Automático' : 'Automatique'}</option>
        <option value="manuelle">{isPt ? 'Manual' : 'Manuel'}</option>
      </select>
      <button type="button" className="btn" onClick={voirTout}>{isPt ? 'Ver tudo' : 'Tout voir'}</button>
      <button type="button" className="btn" disabled={lignes.length === 0} onClick={exporter}><Download className="i" aria-hidden="true" />{isPt ? 'Exportar CSV' : 'Exporter en CSV'}</button>
    </div>
  )
}

function colonnesDe({ aujourdhui, chantierDe }: SuiviDesHeures, supprimer: (pointage: PointageSuivi) => void, isPt: boolean): readonly Colonne<PointageSuivi>[] {
  const nomSupprime = isPt ? 'Obra eliminada' : 'Chantier supprimé'
  return [
    {
      id: 'date', titre: isPt ? 'Data' : 'Date', classeCellule: 'nw', etroit: { etape: 3, sous: 'personne' }, telephone: ['reference'],
      cellule: ({ date }) => (date ? `${jourAbrege(date, isPt)}/${date.slice(0, 4)}` : ABSENT),
    },
    {
      id: 'personne', titre: isPt ? 'Colaborador' : 'Collaborateur', telephone: ['titre'],
      cellule: ({ nom }, rangees) => <><span className="who"><Avatar nom={nom} />{nom || ABSENT}</span>{rangees}</>,
    },
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['moitie', 4],
      cellule: (pointage) => {
        const { libelle, titre, supprime } = chantierDe(pointage)
        return <b className="ref" title={supprime ? `${titre} · ${nomSupprime}` : titre}>{libelle}{supprime && <span className="ax-sr"> ({nomSupprime})</span>}</b>
      },
    },
    { id: 'arrivee', titre: isPt ? 'Chegada' : 'Arrivée', telephone: ['tiers', 6], cellule: ({ arrivee }) => arrivee || ABSENT },
    { id: 'depart', titre: isPt ? 'Saída' : 'Départ', telephone: ['tiers', 7], cellule: ({ depart }) => depart || ABSENT },
    {
      id: 'pause', titre: isPt ? 'Pausa' : 'Pause', classe: 'num', etroit: { etape: 1, sous: 'heures', avant: isPt ? 'pausa' : 'pause' }, telephone: ['tiers', 8],
      cellule: ({ pause }) => (pause === null ? ABSENT : `${pause}${INSECABLE}min`),
    },
    {
      id: 'heures', titre: isPt ? 'Horas' : 'Heures', classe: 'num', telephone: ['moitie', 5],
      cellule: ({ depart, heures }, rangees) => <><b>{depart ? heuresEcrites(heures) : ABSENT}</b>{rangees}</>,
    },
    {
      id: 'methode', titre: isPt ? 'Método' : 'Méthode', etroit: { etape: 2, sous: 'etat' }, telephone: ['moitie', 9],
      cellule: ({ methode }) => <EtiquetteMethode methode={methode} isPt={isPt} />,
    },
    {
      id: 'etat', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
      cellule: (pointage, rangees) => <><EtatDuPointage pointage={pointage} aujourdhui={aujourdhui} isPt={isPt} />{rangees}</>,
    },
    {
      id: 'actions', titre: <span className="ax-sr">{isPt ? 'Ações' : 'Actions'}</span>, classe: 'r', telephone: ['action', 10],
      cellule: (pointage) => (
        <BoutonAction
          icone={Trash2} danger libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={ceQuiSeSupprime(pointage, isPt)}
          onClick={() => supprimer(pointage)}
        />
      ),
    },
  ]
}

/** « le pointage d'Ana Costa, Mar 01/02 », pour un lecteur d'écran. */
function ceQuiSeSupprime({ nom, date }: PointageSuivi, isPt: boolean): string {
  const deQui = isPt ? `o registo de ${nom}` : `le pointage ${deNom(nom)}`
  const sansNom = isPt ? 'o registo' : 'le pointage'
  return [nom ? deQui : sansNom, date && jourAbrege(date, isPt)].filter(Boolean).join(', ')
}

function EtatDuPointage({ pointage, aujourdhui, isPt }: Readonly<{ pointage: PointageSuivi; aujourdhui: string; isPt: boolean }>) {
  const cle = etatDuPointage(pointage, aujourdhui)
  const etat = cle && ETATS[cle]
  // Aucun écran ne modifie un pointage : le corriger, c'est le supprimer puis le ressaisir.
  const conseil = isPt ? 'Para corrigir: elimine este registo e registe as horas manualmente.' : 'Pour corriger : supprimez ce pointage, puis saisissez les heures à la main.'
  const notes = notesAffichees(pointage.notes, isPt)
  return (
    <>
      {etat ? <Statut ton={etat.ton} titre={cle === 'a_regulariser' ? conseil : undefined}>{isPt ? etat.pt : etat.fr}{cle === 'a_regulariser' && <span className="ax-sr">. {conseil}</span>}</Statut> : ABSENT}
      {notes && <small className="rh-nota">{notes}</small>}
    </>
  )
}

interface SupprimerPointageProps {
  pointage: PointageSuivi
  suivi: SuiviDesHeures
  fermer: () => void
  isPt: boolean
}

function SupprimerPointage({ pointage, suivi: { supprimer, chantierDe }, fermer, isPt }: Readonly<SupprimerPointageProps>) {
  const { nom, date, arrivee, depart, heures } = pointage
  const horaires = [arrivee, depart].filter(Boolean).join(isPt ? ' às ' : ' à ')
  const precisions = [date && `${jourAbrege(date, isPt)}/${date.slice(0, 4)}`, chantierDe(pointage).libelle, horaires].filter(Boolean).join(', ')
  const perdues = isPt ? `As ${heuresEcrites(heures)} deixam de contar nos totais.` : `Ses ${heuresEcrites(heures)} ne compteront plus dans les totaux.`
  return (
    <Suppression
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Eliminar registo' : 'Supprimer le pointage'} action={isPt ? 'Eliminar' : 'Supprimer'}
      supprimer={() => supprimer(pointage.id)} fermer={fermer}
    >
      <span style={COUPER}>
        {isPt ? 'Eliminar o registo' : 'Supprimer le pointage'} {nom && <>{isPt ? 'de ' : particuleDe(nom)}<b>{nom}</b> </>}({precisions}){isPt ? '? ' : ' ? '}{heures > 0 && perdues}
      </span>
    </Suppression>
  )
}
