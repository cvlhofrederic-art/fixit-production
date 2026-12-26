'use client'

import { ArrowRight } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { delaiEnMots } from '../commun/chantier'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { Echeance, Role } from '../commun/Etiquettes'
import { ABSENT, jourMois, joursEntre } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { TitreDuChantier } from '../commun/TitreDuChantier'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'
import type { LigneChantier } from './useTableauDeBord'

interface LigneProps {
  chantier: LigneChantier
  aujourdhui: Date
  aller: Aller
}

function Ligne({ chantier, aujourdhui, aller }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const { titre, chef, avancement, enRetard, fin } = chantier
  const jours = fin ? joursEntre(aujourdhui, fin) : 0
  return (
    <tr>
      <td className="t-obra"><LienEcran vers="chantiers" aller={aller}><TitreDuChantier titre={titre} enRetard={enRetard} /></LienEcran></td>
      <td className={chef ? undefined : 'sem'}>{chef ? <Role type="chef_chantier">{chef}</Role> : ABSENT}</td>
      <td className={avancement === null ? 'sem' : undefined}>
        {avancement === null ? ABSENT : (
          <div className={enRetard ? 'prog av-r' : 'prog'}>
            <div className="meter-w"><div className="meter"><i style={{ width: `${avancement}%` }} /></div></div>
            <b>{`${avancement}%`}</b>
          </div>
        )}
      </td>
      <td className={fin ? undefined : 'sem'}>
        {/* Passée sans jour de travail perdu (fin de semaine, férié), la date n'est pas encore en retard. */}
        {fin ? <Echeance jours={jours} retard={enRetard} titre={delaiEnMots(chantier, jours, isPt)}>{jourMois(fin)}</Echeance> : ABSENT}
      </td>
    </tr>
  )
}

interface ChantiersEnCoursProps {
  chantiers: readonly LigneChantier[] | Manque
  /** Ce compte ne voit que les chantiers où il est affecté. */
  affectes: boolean
  aujourdhui: Date
  aller: Aller
}

/** Carte « Chantiers en cours » : chef d'équipe, avancement et délai des premiers de la liste. */
export default function ChantiersEnCours({ chantiers, affectes, aujourdhui, aller }: Readonly<ChantiersEnCoursProps>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Obras em curso' : 'Chantiers en cours'
  const colonnes = isPt ? ['Obra', 'Encarregado', 'Progresso', 'Prazo'] : ['Chantier', "Chef d'équipe", 'Progression', 'Délai']
  const aucun = isPt ? 'Nenhuma obra em curso' : 'Aucun chantier en cours'
  const aucunAffecte = isPt ? 'Não lhe está atribuída nenhuma obra em curso' : 'Aucun chantier en cours ne vous est affecté'
  const vide = affectes ? aucunAffecte : aucun
  const lignes = estManque(chantiers) ? [] : chantiers
  return (
    <Carte
      titre={titre} className="a-obras"
      droite={chantiers !== 'ferme' && <LienEcran className="link" vers="chantiers" aller={aller}>{isPt ? 'Ver tudo' : 'Tout voir'}<ArrowRight className="i" aria-hidden="true" /></LienEcran>}
    >
      {lignes.length > 0 ? (
        <ZoneQuiDefile libelle={titre}>
          <table>
            <thead><tr>{colonnes.map((colonne) => <th key={colonne} scope="col">{colonne}</th>)}</tr></thead>
            <tbody>{lignes.map((chantier) => <Ligne key={chantier.id} chantier={chantier} aujourdhui={aujourdhui} aller={aller} />)}</tbody>
          </table>
        </ZoneQuiDefile>
      ) : <p className="vazio">{estManque(chantiers) ? phraseDuManque(chantiers, isPt) : vide}</p>}
    </Carte>
  )
}
