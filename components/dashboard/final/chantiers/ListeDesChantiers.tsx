'use client'

import { useState, type ReactNode } from 'react'
import { ChevronRight, CloudRain, MapPinOff } from 'lucide-react'
import { libelleStatut, STATUTS_CHANTIER } from '@/lib/btp/liste-chantiers'
import { useLocale } from '@/lib/i18n/context'
import { delaiEnMots, TONS_DES_STATUTS, type StatutChantier } from '../commun/chantier'
import { Echeance, Role, Statut } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee, nomCourt } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { TitreDuChantier } from '../commun/TitreDuChantier'
import { estLocalise, montantDe, REPERES, type LigneChantier } from './lignes'

interface ListeDesChantiersProps {
  chantiers: readonly LigneChantier[]
  /** Ce qui choisit les lignes : le filtre et la recherche. */
  filtre: string
  /** Chantiers dont la ligne est dépliée. */
  ouverts: ReadonlySet<string>
  /** Chantier demandé : montré même au-delà des premières fiches du téléphone, et sur un fond qui le distingue. */
  vise?: string
  /** Ce qu'un compte qui ne fait que lire n'a pas : le détail, le statut à changer, le client, le chef et le montant. L'adresse, que le détail donne, se lit alors sous le nom. */
  gestes?: {
    basculer: (id: string) => void
    changerStatut: (id: string, statut: string) => Promise<boolean>
    detailDe: (chantier: LigneChantier) => ReactNode
  }
}

/** Tableau des chantiers : large, étroit, ou une fiche par chantier au téléphone ; la flèche déplie le détail. */
export default function ListeDesChantiers({ chantiers, filtre, ouverts, vise, gestes }: Readonly<ListeDesChantiersProps>) {
  const isPt = useLocale() === 'pt'
  const reference: Colonne<LigneChantier> = {
    id: 'reference', titre: isPt ? 'Ref.' : 'Réf.', telephone: ['reference'],
    cellule: ({ id, numero, titre }) => (
      <span className="ref-c">
        <button
          type="button" className="exp" aria-expanded={ouverts.has(id)} aria-label={`${isPt ? 'Detalhes de' : 'Détails de'} ${numero ?? titre}`}
          onClick={() => gestes?.basculer(id)}
        >
          <ChevronRight className="i" aria-hidden="true" />
        </button>
        {numero && <b className="ref">{numero}</b>}
      </span>
    ),
  }
  const chef: Colonne<LigneChantier> = {
    id: 'chef', titre: isPt ? 'Encarregado' : "Chef d'équipe", etroit: { etape: 2, sous: 'titre' }, telephone: ['moitie', 4],
    classeCellule: (chantier) => (chantier.chef ? undefined : 'sem'),
    cellule: (chantier) => (chantier.chef ? <Role type="chef_chantier">{chantier.chef}</Role> : ABSENT),
  }
  const montant: Colonne<LigneChantier> = {
    id: 'montant', titre: isPt ? 'Valor' : 'Montant', classe: 'num', classeCellule: 'nw', etroit: { etape: 3, sous: 'statut' }, telephone: ['moitie', 5],
    cellule: (chantier) => (montantDe(chantier) > 0 ? <b>{euros(montantDe(chantier))}</b> : ABSENT),
  }
  const communes: readonly Colonne<LigneChantier>[] = [
    {
      id: 'titre', titre: isPt ? 'Obra' : 'Chantier', telephone: [gestes ? 'titre' : 'titreEtStatut'],
      cellule: (chantier, rangees) => <Nom chantier={chantier} rangees={rangees} avecAdresse={!gestes} isPt={isPt} />,
    },
    ...(gestes ? [chef] : []),
    {
      id: 'debut', titre: isPt ? 'Início' : 'Début', classeCellule: 'nw', etroit: { etape: 1, sous: 'fin', avant: isPt ? 'início' : 'début' }, telephone: ['tiers', 6],
      cellule: ({ debut }) => (debut ? jourMoisAnnee(debut) : ABSENT),
    },
    { id: 'fin', titre: isPt ? 'Fim' : 'Fin', classeCellule: 'nw', telephone: ['tiers', 7], cellule: (chantier) => <Fin chantier={chantier} isPt={isPt} /> },
    { id: 'avancement', titre: isPt ? 'Avanço' : 'Avancement', telephone: ['tiers', 8], cellule: (chantier) => <Avancement chantier={chantier} /> },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
      cellule: (chantier) => (gestes
        ? <StatutModifiable chantier={chantier} changer={gestes.changerStatut} isPt={isPt} />
        : <Statut ton={TONS_DES_STATUTS[chantier.statut]}>{libelleStatut(chantier.statut, isPt)}</Statut>),
    },
  ]
  return (
    <TableauAdaptatif
      libelle={isPt ? 'Obras' : 'Chantiers'} className="wide ob-t" data-filter="obras" filtre={filtre} jusqua={vise}
      colonnes={gestes ? [reference, ...communes, montant] : communes} lignes={chantiers} cleDe={({ id }) => id}
      attributsLigne={({ id }) => ({ className: id === vise && ouverts.has(id) ? 'ob-r ax-h' : 'ob-r' })}
      ligneDepliee={gestes && ((chantier) => {
        const ouvert = ouverts.has(chantier.id)
        return { className: 'ob-d', 'data-for': chantier.id, hidden: !ouvert, children: ouvert && gestes.detailDe(chantier) }
      })}
    />
  )
}

interface NomProps { chantier: LigneChantier; rangees: ReactNode; avecAdresse: boolean; isPt: boolean }

/** Nom du chantier et de son client, puis ce qui lui manque ou le surveille. */
function Nom({ chantier, rangees, avecAdresse, isPt }: Readonly<NomProps>) {
  const { titre, enRetard, client, adresse, fiche } = chantier
  const localise = estLocalise(chantier)
  return (
    <span className="ob-n">
      <TitreDuChantier titre={titre} enRetard={enRetard} />
      {client && <small className="ob-cli">{client}</small>}
      {avecAdresse && adresse && <small className="ob-cli">{adresse}</small>}
      <span className="pills">
        {!localise && (
          <span className="ob-al" title={isPt ? 'Sem localização GPS para o registo de horas' : 'Pas de position GPS pour le pointage'}>
            <MapPinOff className="i" aria-hidden="true" />{REPERES.sansGps[isPt ? 'pt' : 'fr']}
          </span>
        )}
        {fiche.alerteMeteo && <AlerteMeteo localise={localise} isPt={isPt} />}
        {rangees}
      </span>
    </span>
  )
}

function AlerteMeteo({ localise, isPt }: Readonly<{ localise: boolean; isPt: boolean }>) {
  const muette = isPt ? 'Alerta meteorológico sem posição GPS: nenhum alerta é enviado' : 'Alerte météo sans position GPS : aucune alerte ne part'
  return (
    <span className="ob-al" title={localise ? undefined : muette}>
      <CloudRain className="i" aria-hidden="true" />{REPERES.meteo[isPt ? 'pt' : 'fr']}{!localise && <span className="ax-sr"> · {muette}</span>}
    </span>
  )
}

function Fin({ chantier, isPt }: Readonly<{ chantier: LigneChantier; isPt: boolean }>) {
  const { fin, joursRestants, enRetard, actif } = chantier
  if (!fin) return ABSENT
  return <Echeance jours={joursRestants} retard={enRetard} reglee={!actif} titre={actif ? delaiEnMots(chantier, joursRestants, isPt) : undefined}>{jourMoisAnnee(fin)}</Echeance>
}

function Avancement({ chantier: { avancement, enRetard, statut } }: Readonly<{ chantier: LigneChantier }>) {
  if (avancement === null || statut === 'Annulé') return ABSENT
  const couleur = statut === 'Terminé' ? 'av-g' : 'av-y'
  return (
    <div className={`prog ${enRetard ? 'av-r' : couleur}`}>
      <div className="meter-w"><div className="meter"><i style={{ width: `${avancement}%` }} /></div></div>
      <b>{`${avancement}%`}</b>
    </div>
  )
}

const COULEURS_DES_STATUTS: Readonly<Record<StatutChantier, string>> = { 'En attente': 'e-pend', 'En cours': 'e-curso', Terminé: 'e-conc', Annulé: 'e-anul' }

interface StatutModifiableProps { chantier: LigneChantier; changer: (id: string, statut: string) => Promise<boolean>; isPt: boolean }

/** Statut dans la ligne : le choix s'enregistre aussitôt, et l'ancien revient si le serveur le refuse. */
function StatutModifiable({ chantier: { id, numero, titre, statut }, changer, isPt }: Readonly<StatutModifiableProps>) {
  const [envoye, setEnvoye] = useState<StatutChantier>()
  const montre = envoye ?? statut
  const choisir = async (choix: StatutChantier) => {
    // Un second choix pendant l'envoi pourrait arriver avant le premier.
    if (envoye) return
    setEnvoye(choix)
    await changer(id, choix)
    setEnvoye(undefined)
  }
  return (
    <select
      className={`est-sel ${COULEURS_DES_STATUTS[montre]}`} aria-label={`${isPt ? 'Estado de' : 'Statut de'} ${numero ?? nomCourt(titre)}`}
      value={montre} aria-busy={envoye !== undefined} onChange={(e) => { void choisir(e.target.value as StatutChantier) }}
    >
      {STATUTS_CHANTIER.map((choix) => <option key={choix} value={choix}>{libelleStatut(choix, isPt)}</option>)}
    </select>
  )
}
