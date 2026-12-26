import { HardHat, MapPin, Plus, Warehouse } from 'lucide-react'
import type { ReactNode } from 'react'
import { obrasOccupees } from '@/lib/btp/outillage-ecran'
import { DEPOT, LIMITES_POINT, type PointOutillage } from '@/lib/btp/outillage-emplacements'
import { Tuile } from '../commun/Etiquettes'
import { compte } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { messageDuRefus, nomDeLEntrepot, presentsA, type Lieux } from './lignes'
import { BoutonsDeLigne, type GestesDeLigne } from './ListeDesOutils'

interface AdressesProps extends GestesDeLigne<PointOutillage> {
  lieux: Lieux
  ajouter: () => void
}

interface LigneDeLieu {
  cle: string
  tuile: ReactNode
  nom: string
  adresse?: string
  presents: ReturnType<typeof presentsA>
  point?: PointOutillage
}

/** Onglet « Adresses » : les points de chantier de la société, puis ce qui se trouve à l'entrepôt et sur chaque chantier. */
export default function Adresses({ lieux, ajouter, ...gestes }: Readonly<AdressesProps>) {
  const { contexte: { points, pointsDisponibles }, isPt } = lieux
  const lignes = points.map((point): LigneDeLieu => ({
    cle: point.id, tuile: <Tuile icone={MapPin} teinte="p" />, nom: point.nom, adresse: point.adresse ?? '',
    presents: presentsA({ type: 'point', id: point.id }, lieux), point,
  }))
  const aucun = isPt ? 'Sem pontos de obra.' : 'Aucun point de chantier.'
  return (
    <>
      <article className="card list">
        <div className="card-h">
          <h2 className="card-t">{isPt ? 'Pontos de obra' : 'Points de chantier'} <span className="cap">{`${points.length}/${LIMITES_POINT.parSociete}`}</span></h2>
          {pointsDisponibles && (
            <button type="button" className="btn btn-y" disabled={points.length >= LIMITES_POINT.parSociete} onClick={ajouter}>
              <Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}
            </button>
          )}
        </div>
        <TableauAdaptatif
          libelle={isPt ? 'Pontos de obra' : 'Points de chantier'} colonnes={colonnesDesLieux(isPt, gestes)} lignes={lignes} cleDe={({ cle }) => cle}
          vide={pointsDisponibles ? aucun : messageDuRefus('migration_points', isPt)}
        />
      </article>
      <AutresLieux lieux={lieux} />
    </>
  )
}

/** L'entrepôt et les chantiers où il y a du matériel : ils n'ont rien à modifier ici. */
function AutresLieux({ lieux }: Readonly<{ lieux: Lieux }>) {
  const { contexte, parId, isPt } = lieux
  const titre = isPt ? 'Armazém e obras com material' : 'Entrepôt et chantiers avec du matériel'
  const lignes: LigneDeLieu[] = [
    { cle: 'depot', tuile: <Tuile icone={Warehouse} teinte="p" />, nom: nomDeLEntrepot(isPt), presents: presentsA(DEPOT, lieux) },
    ...obrasOccupees(contexte, parId).map(({ id, nom }) => ({
      cle: id, tuile: <Tuile icone={HardHat} teinte="y" />, nom, presents: presentsA({ type: 'chantier', id }, lieux),
    })),
  ]
  return (
    <article className="card list mt">
      <div className="card-h"><h2 className="card-t">{titre}</h2></div>
      <TableauAdaptatif libelle={titre} colonnes={colonnesDesLieux(isPt)} lignes={lignes} cleDe={({ cle }) => cle} />
    </article>
  )
}

function colonnesDesLieux(isPt: boolean, gestes?: GestesDeLigne<PointOutillage>): readonly Colonne<LigneDeLieu>[] {
  const nom: Colonne<LigneDeLieu> = {
    id: 'nom', titre: isPt ? 'Nome' : 'Nom', telephone: ['titre'], cellule: ({ tuile, nom: texte }) => <span className="c-ic">{tuile}<b>{texte}</b></span>,
  }
  const outils: Colonne<LigneDeLieu> = {
    id: 'outils', titre: isPt ? 'Ferramentas' : 'Outils', classe: 'num', telephone: ['moitie'],
    cellule: ({ presents: { unites, vehicules } }) => (
      <>{unites}{vehicules > 0 && <small className="fv-sub">{compte(vehicules, isPt ? 'viatura' : 'véhicule', isPt ? 'viaturas' : 'véhicules', isPt)}</small>}</>
    ),
  }
  if (!gestes) return [nom, outils]
  return [
    nom,
    { id: 'adresse', titre: isPt ? 'Morada' : 'Adresse', telephone: ['ligne'], cellule: ({ adresse }) => adresse },
    outils,
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classeCellule: 'nw', telephone: ['actions'],
      cellule: ({ point }) => point && (
        <BoutonsDeLigne objet={point.nom} modifier={() => gestes.modifier(point)} supprimer={() => gestes.supprimer(point)} isPt={isPt} />
      ),
    },
  ]
}
