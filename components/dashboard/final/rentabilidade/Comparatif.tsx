'use client'

import { ABSENT, compte, euros, INSECABLE, nombre, pourcent } from '../commun/formats'
import { CelluleChantier } from '../commun/CelluleChantier'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { Tuile } from '../commun/Etiquettes'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { montantEnMots } from '../commun/Postes'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import type { CleDePoste, LigneRentabilite } from './lignes'
import { ecartDit, tonDeLaMarge } from './mots'

interface ComparatifProps {
  lignes: readonly LigneRentabilite[]
  /** Il existe d'autres chantiers, que le serveur n'a pas rendus. */
  coupee: boolean
  /** Factures qu'aucun chantier ne compte ; `versLesFactures` : ce compte peut les ouvrir. */
  aRattacher: number
  objectif: number | null
  /** Chantier que montre un lien d'une carte : sa ligne reste surlignée un instant. */
  vise: { id: string; surligne: boolean } | null
  ouvrir: (id: string) => void
  aller: Aller
  isPt: boolean
}

const VERS_LE_CHANTIER = 'rn-r-'
/** Ancre de la ligne d'un chantier dans le tableau. */
export const ancreDe = (id: string): string => VERS_LE_CHANTIER + id

/** Coûts prévus et réalisés, chantier par chantier. */
export default function Comparatif({ lignes, coupee, aRattacher, objectif, vise, ouvrir, aller, isPt }: Readonly<ComparatifProps>) {
  const titre = isPt ? 'Comparativo orçamental' : 'Comparatif budgétaire'
  return (
    <div className="rn-top so">
      <article className="card tcard">
        <div className="card-h">
          <h2 className="card-t strong">{titre}</h2>
          <span className="cap">{isPt ? 'Custos previstos ao avanço atual' : "Coûts prévus à l'avancement actuel"}</span>
        </div>
        <TableauAdaptatif
          className="tbl rn-cmp fixa" libelle={titre} colonnes={colonnes(objectif, isPt)} lignes={lignes} cleDe={({ chantier }) => chantier.id}
          jusqua={vise?.id} onOuvrir={({ chantier }) => ouvrir(chantier.id)}
          attributsLigne={({ chantier }) => ({ id: ancreDe(chantier.id), className: vise?.surligne && vise.id === chantier.id ? 'co-row rn-flash' : 'co-row' })}
        />
        {coupee && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
        {aRattacher > 0 && (
          <p className="cap">
            {isPt ? 'Não contadas: ' : `Non comptées${INSECABLE}: `}
            <LienEcran vers="factures" aller={aller}>
              {compte(aRattacher, isPt ? 'fatura por associar a uma obra' : 'facture à rattacher à un chantier', isPt ? 'faturas por associar a uma obra' : 'factures à rattacher à un chantier', isPt)}
            </LienEcran>
          </p>
        )}
      </article>
    </div>
  )
}

/** Un montant nul s'efface ; un montant qui manque se dit au survol. */
const classeDuMontant = (montant: number | Manque | null, partiel = false) => (montant === 0 && !partiel ? 'z' : undefined)

function Montant({ montant, partiel = false, isPt }: Readonly<{ montant: number | Manque; partiel?: boolean; isPt: boolean }>) {
  if (!estManque(montant)) return montantEnMots(montant, partiel, isPt)
  return <span title={phraseDuManque(montant, isPt)}>{ABSENT}</span>
}

function Ecart({ ecart, isPt }: Readonly<{ ecart: number | null; isPt: boolean }>) {
  if (ecart === null) return ABSENT
  return ecart > 0
    ? <span className="bad" title={isPt ? 'acima do previsto' : 'au-dessus du prévu'}><b>{ecartDit(ecart)}</b></span>
    : <span className="ok">{ecartDit(ecart)}</span>
}

const margeDe = ({ resultat }: LigneRentabilite): number | null => (estManque(resultat) ? null : resultat.marge)

/** D'où vient la marge prévue d'un chantier dont la fiche n'en dit rien. */
const aideDeLaMargePrevue = (objectif: number, isPt: boolean): string => (isPt
  ? `Sem margem na ficha da obra: objetivo de margem da Contabilidade IA, ${pourcent(objectif)}`
  : `Sans marge sur la fiche du chantier : objectif de marge de la Comptabilité IA, ${pourcent(objectif)}`)

function colonnes(objectif: number | null, isPt: boolean): Colonne<LigneRentabilite>[] {
  const poste = (id: CleDePoste, titre: string, etroit: { etape: number; avant: string }): Colonne<LigneRentabilite> => ({
    id, titre, classe: 'num', classeCellule: ({ montants, partiels }) => classeDuMontant(montants[id], partiels.has(id)), telephone: ['masquee'],
    cellule: ({ montants, partiels }) => <Montant montant={montants[id]} partiel={partiels.has(id)} isPt={isPt} />, etroit: { ...etroit, sous: 'materiaux' },
  })
  return [
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titre'],
      cellule: ({ chantier: { titre, numero, avancement } }, rangees) => (
        <span className="c-ic">
          <Tuile {...metierDe(titre)} />
          <CelluleChantier nom={titre} precisions={[numero, avancement !== null && `${nombre(avancement)} %`]} rangees={rangees} />
        </span>
      ),
    },
    {
      id: 'budget', titre: isPt ? 'Orçamento previsto' : 'Budget prévu', classe: 'num', telephone: ['moitie', 4],
      classeCellule: ({ budget }) => classeDuMontant(budget),
      cellule: ({ budget }) => (budget === null ? ABSENT : euros(budget)), etroit: { etape: 2, sous: 'realise', avant: isPt ? 'previsto' : 'prévu' },
    },
    {
      id: 'realise', titre: isPt ? 'Realizado' : 'Réalisé', classe: 'num', telephone: ['moitie', 5],
      aide: isPt ? 'Custos da obra, sem os encargos fixos' : 'Coûts du chantier, sans les charges fixes',
      classeCellule: ({ realise, partiels }) => classeDuMontant(realise, partiels.size > 0),
      cellule: ({ realise, partiels }) => <Montant montant={realise} partiel={partiels.size > 0} isPt={isPt} />,
    },
    {
      id: 'ecart', titre: isPt ? 'Desvio' : 'Écart', classe: 'num', telephone: ['ligne', 6],
      classeCellule: ({ ecart }) => classeDuMontant(ecart), cellule: ({ ecart }) => <Ecart ecart={ecart} isPt={isPt} />,
    },
    {
      id: 'prevue', titre: isPt ? 'Margem prev.' : 'Marge prév.', classe: 'num', telephone: ['moitie', 7], aide: objectif === null ? undefined : aideDeLaMargePrevue(objectif, isPt),
      cellule: ({ margePrevue }) => (margePrevue === null ? ABSENT : pourcent(margePrevue)),
      etroit: { etape: 1, sous: 'reelle', avant: isPt ? 'prevista' : 'prévue' },
    },
    {
      id: 'reelle', titre: isPt ? 'Margem real' : 'Marge réelle', classe: 'num', telephone: ['moitie', 8],
      classeCellule: (ligne) => tonDeLaMarge(margeDe(ligne), ligne.margePrevue),
      cellule: (ligne) => {
        const marge = margeDe(ligne)
        if (marge !== null) return pourcent(marge)
        return estManque(ligne.resultat) ? <Montant montant={ligne.resultat} isPt={isPt} /> : ABSENT
      },
    },
    {
      id: 'materiaux', titre: isPt ? 'Materiais' : 'Matériaux', classe: 'num', telephone: ['masquee'],
      classeCellule: ({ montants, partiels }) => classeDuMontant(montants.materiaux, partiels.has('materiaux')),
      cellule: ({ montants, partiels }) => <Montant montant={montants.materiaux} partiel={partiels.has('materiaux')} isPt={isPt} />,
    },
    poste('carburant', isPt ? 'Gasolina' : 'Carburant', { etape: 3, avant: isPt ? 'gasolina' : 'carburant' }),
    poste('peages', isPt ? 'Portagens' : 'Péages', { etape: 4, avant: isPt ? 'portagens' : 'péages' }),
  ]
}
