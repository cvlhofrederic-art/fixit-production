import type { ReactNode } from 'react'
import type { MesPointagesLus } from '@/hooks/dashboard/useMinhaArea'
import { moisLisible, type HeuresDuMois } from '@/lib/btp/documents-salaries'
import type { PointageEcran } from '@/lib/btp/pointage-regles'
import { couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { heuresEcrites, jourAbrege } from '../pointage/lignes'
import { depart } from '../pointage/MesPointages'
import { NonLu } from './Avis'
import { pointagesRecents, type PointagesRecents } from './pointages'

interface OngletHeuresProps {
  pointages: MesPointagesLus
  /** Douze derniers mois, du plus récent au plus ancien. */
  mois: readonly HeuresDuMois[]
  aujourdhui: string
  isPt: boolean
}

export default function OngletHeures({ pointages, mois, aujourdhui, isPt }: Readonly<OngletHeuresProps>) {
  const recents = pointagesRecents(pointages, aujourdhui)
  return (
    <>
      <article className="card ma-c">
        <h2 className="oc-h">{isPt ? 'Últimos 14 dias' : '14 derniers jours'}</h2>
        {recents && <span className="cap oc-act">{totalDe(recents, isPt)}</span>}
        <QuatorzeJours pointages={pointages} recents={recents} aujourdhui={aujourdhui} isPt={isPt} />
      </article>
      <article className="card ma-c mt">
        <h2 className="oc-h">{isPt ? 'Por mês' : 'Par mois'}</h2>
        <ParMois mois={mois} isPt={isPt} />
        <p className="cap">
          {isPt
            ? 'Horas registadas nos últimos 12 meses. Um registo ainda aberto (sem hora de saída) só é contado depois de fechado.'
            : "Heures enregistrées sur les 12 derniers mois. Un pointage encore ouvert (sans heure de départ) n'est compté qu'une fois fermé."}
        </p>
      </article>
    </>
  )
}

function totalDe({ heures, coupes }: PointagesRecents, isPt: boolean): string {
  if (coupes) return phraseDuManque('incomplète', isPt)
  return `${heuresEcrites(heures)} ${isPt ? 'registadas' : 'enregistrées'}`
}

interface QuatorzeJoursProps extends Omit<OngletHeuresProps, 'mois'> { recents: PointagesRecents | null }

function QuatorzeJours({ pointages: { enEchec, relire }, recents, aujourdhui, isPt }: Readonly<QuatorzeJoursProps>) {
  if (enEchec) return <NonLu relire={relire} isPt={isPt}>{isPt ? 'Não foi possível ler os seus registos de horas.' : "Vos pointages n'ont pas pu être lus."}</NonLu>
  if (!recents) return <p className="vazio" aria-live="polite">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (recents.lignes.length === 0) return <p className="vazio">{isPt ? 'Sem horas registadas nos últimos 14 dias.' : 'Aucune heure enregistrée ces 14 derniers jours.'}</p>
  const colonnes: readonly Colonne<PointageEcran>[] = [
    { id: 'jour', titre: isPt ? 'Dia' : 'Jour', telephone: ['reference'], cellule: ({ date }) => jourAbrege(date, isPt) },
    { id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titre'], cellule: ({ chantierNom }) => chantier(chantierNom) },
    { id: 'arrivee', titre: isPt ? 'Entrada' : 'Arrivée', telephone: ['moitie', 4], cellule: ({ heureArrivee }) => heureArrivee.slice(0, 5) || ABSENT },
    { id: 'depart', titre: isPt ? 'Saída' : 'Départ', telephone: ['moitie', 5], cellule: (pointage) => depart(pointage, aujourdhui, isPt) },
    {
      id: 'heures', titre: isPt ? 'Horas' : 'Heures', classe: 'num', telephone: ['statut'],
      cellule: ({ heureDepart, heuresTravaillees }) => (heureDepart ? heuresEcrites(heuresTravaillees) : ABSENT),
    },
  ]
  return <TableauAdaptatif libelle={isPt ? 'Últimos 14 dias' : '14 derniers jours'} colonnes={colonnes} lignes={recents.lignes} cleDe={({ id }) => id} />
}

function chantier(nom: string): ReactNode {
  if (!nom) return ABSENT
  const { icone, teinte } = metierDe(nom)
  return <span className="c-ic" style={couperUnMotLong(nom)}><Tuile icone={icone} teinte={teinte} />{nom}</span>
}

function ParMois({ mois, isPt }: Readonly<Pick<OngletHeuresProps, 'mois' | 'isPt'>>) {
  if (mois.length === 0) return <p className="vazio">{isPt ? 'Sem horas registadas nos últimos 12 meses.' : 'Aucune heure enregistrée sur les 12 derniers mois.'}</p>
  const colonnes: readonly Colonne<HeuresDuMois>[] = [
    { id: 'mois', titre: isPt ? 'Mês' : 'Mois', telephone: ['titreEtStatut'], cellule: ({ mois: periode }) => nomDuMoisDe(periode, isPt) },
    { id: 'ouverts', titre: isPt ? 'Por fechar' : 'À fermer', telephone: ['moitie', 5], cellule: ({ ouverts }) => aFermer(ouverts, isPt) },
    { id: 'jours', titre: isPt ? 'Dias registados' : 'Jours pointés', classe: 'num', telephone: ['moitie', 4], cellule: ({ jours }) => jours },
    { id: 'heures', titre: isPt ? 'Horas' : 'Heures', classe: 'num', telephone: ['statut'], cellule: ({ heures }) => heuresEcrites(heures) },
  ]
  return <TableauAdaptatif libelle={isPt ? 'Horas por mês' : 'Heures par mois'} colonnes={colonnes} lignes={mois} cleDe={({ mois: periode }) => periode} />
}

function nomDuMoisDe(periode: string, isPt: boolean): ReactNode {
  const nom = moisLisible(periode, isPt)
  return <b>{nom.charAt(0).toUpperCase() + nom.slice(1)}</b>
}

function aFermer(ouverts: number, isPt: boolean): ReactNode {
  if (ouverts === 0) return ABSENT
  const nombre = isPt ? compte(ouverts, 'registo aberto', 'registos abertos', true) : compte(ouverts, 'pointage ouvert', 'pointages ouverts', false)
  return <Statut ton="warn">{nombre}</Statut>
}
