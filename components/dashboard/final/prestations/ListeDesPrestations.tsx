'use client'

import type { ReactNode } from 'react'
import { EyeOff, Pencil, Plus, Trash2 } from 'lucide-react'
import type { PrestationsBtp } from '@/hooks/dashboard/usePrestationsBtp'
import { filtrerPrestations, margeDuMateriau, uniteAffichee, type PrestationItem } from '@/lib/btp/prestations'
import { useLocale } from '@/lib/i18n/context'
import { Filtres, Recherche } from '../commun/BarreOutils'
import { EtatVide } from '../commun/EtatVide'
import { BoutonAction, Tuile } from '../commun/Etiquettes'
import { ABSENT, INSECABLE } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { Onglets } from '../commun/Onglets'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { atteintLeRepere, habillageDuLot, margeEcrite, nomDuLot, prixEcrit, tuileDeLaDepense, TYPES, VUES } from './lignes'

type ColonneDuCatalogue = Colonne<PrestationItem>

interface ListeDesPrestationsProps {
  catalogue: PrestationsBtp
  /** Absent : ce compte lit le catalogue sans le modifier. */
  gestes?: { ajouter: () => void; modifier: (element: PrestationItem) => void; supprimer: (element: PrestationItem) => void }
}

/** Catalogue en trois vues : prestations d'un lot, matériaux, dépenses. La recherche reste d'une vue et d'un lot à l'autre. */
export default function ListeDesPrestations({ catalogue, gestes }: Readonly<ListeDesPrestationsProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const { items, vue, changerVue, lots, lotActif, changerLot, recherche, rechercher, visibles, tauxTva } = catalogue
  const lot = lots.find(({ key }) => key === lotActif)
  const vide = filtrerPrestations(items, { type: vue, lot: lotActif, recherche: '' }).length === 0

  const actions: ColonneDuCatalogue[] = gestes ? [{
    id: 'actions', titre: isPt ? 'Ações' : 'Actions', telephone: ['actions'],
    cellule: (element) => (
      <div className="acoes-b">
        <BoutonAction icone={Pencil} libelle={isPt ? 'Editar' : 'Modifier'} objet={element.name} onClick={() => gestes.modifier(element)} />
        <BoutonAction icone={Trash2} libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={element.name} danger onClick={() => gestes.supprimer(element)} />
      </div>
    ),
  }] : []
  return (
    <div className="card list">
      <div className="svc-bar">
        <Recherche
          libelle={isPt ? 'Pesquisar no catálogo' : 'Rechercher dans le catalogue'}
          invite={isPt ? 'Pesquisar um serviço, um material…' : 'Rechercher une prestation, un matériau…'} valeur={recherche} onChanger={rechercher}
        />
        <Onglets
          genre="affichage" libelle={isPt ? 'Catálogo' : 'Catalogue'} actif={vue} onChoisir={changerVue}
          choix={TYPES.map((id) => ({ id, libelle: VUES[id][langue] }))}
        />
        {gestes && <button type="button" className="btn btn-y" onClick={gestes.ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>}
      </div>
      {vue === 'prest' && (
        <Filtres
          classe="lotes" libelle={isPt ? 'Especialidade / Lote' : 'Spécialité / Lot'} actif={lotActif} onChoisir={changerLot}
          choix={lots.map((choix) => {
            const { icone: Icone, teinte } = habillageDuLot(choix.key)
            return {
              id: choix.key, teinte, nombre: filtrerPrestations(items, { type: 'prest', lot: choix.key, recherche: '' }).length,
              libelle: <><Icone className="i" aria-hidden="true" />{nomDuLot(choix, isPt)}</>,
            }
          })}
        />
      )}
      {vue === 'frais' && (
        <div className="interno">
          <EyeOff className="i" aria-hidden="true" />
          <span>
            <b>{isPt ? 'Catálogo interno' : 'Catalogue interne'}</b>
            {isPt ? 'Estas despesas nunca são mostradas aos clientes.' : 'Ces dépenses ne sont jamais montrées aux clients.'}
          </span>
        </div>
      )}
      {vide ? (
        <>
          <p className="vazio">{VUES[vue].vide[langue]}</p>
          {gestes && (
            <button type="button" className="btn btn-sm" onClick={gestes.ajouter}>
              <Plus className="i" aria-hidden="true" />{VUES[vue].ajouter[langue]}{vue === 'prest' && lot && ` (${nomDuLot(lot, isPt)})`}
            </button>
          )}
        </>
      ) : (
        <TableauAdaptatif
          libelle={VUES[vue][langue]} className={vue === 'mat' ? 'wide' : undefined} data-filter="svc"
          colonnes={[...COLONNES[vue](isPt, tauxTva), ...actions]} lignes={visibles} cleDe={({ id }) => id} filtre={`${vue}|${lotActif}|${recherche}`}
        />
      )}
      {!vide && visibles.length === 0 && <EtatVide />}
    </div>
  )
}

// ── Colonnes de chaque vue ───────────────────────────────────────────────────

/** Les deux colonnes de prix : le prix saisi, et celui que paie le client. */
function colonnesDePrix(isPt: boolean, tva: number, prixHT: ColonneDuCatalogue['cellule'], [ht, ttc]: readonly ColonneDuCatalogue['telephone'][]): ColonneDuCatalogue[] {
  const taux = tva > 0 && ` (${isPt ? 'IVA' : 'TVA'} ${tva}${INSECABLE}%)`
  return [
    { id: 'ht', titre: isPt ? 'Preço s/ IVA' : 'Prix HT', classe: 'num', classeCellule: 'nw', telephone: ht, cellule: prixHT },
    {
      id: 'ttc', titre: `${isPt ? 'Preço c/ IVA' : 'Prix TTC'}${taux || ''}`, classe: 'num', classeCellule: 'nw', telephone: ttc,
      cellule: ({ price }) => prixEcrit(price, isPt, tva) ?? ABSENT,
    },
  ]
}

const colonneUnite = (isPt: boolean, telephone: ColonneDuCatalogue['telephone']): ColonneDuCatalogue =>
  ({ id: 'unite', titre: isPt ? 'Unidade' : 'Unité', telephone, cellule: ({ unit }) => uniteAffichee(unit, isPt) })

/** « 48 € », et au téléphone « 48 € / m² » : l'unité n'y a pas sa colonne. */
function prixDeLaPrestation({ price, unit }: PrestationItem, isPt: boolean): ReactNode {
  const prix = prixEcrit(price, isPt)
  if (prix === null) return isPt ? 'Sob orçamento' : 'Sur devis'
  return <>{prix}<span className="pr-un">{`${INSECABLE}/${INSECABLE}${uniteAffichee(unit, isPt)}`}</span></>
}

function prixDuMateriau(element: PrestationItem, isPt: boolean): ReactNode {
  const marge = margeDuMateriau(element)
  const etiquette = marge !== null && <span className={`st ${atteintLeRepere(marge) ? 'ok' : 'warn'} st-mg`}>{margeEcrite(marge, '+')}</span>
  return <>{prixEcrit(element.price, isPt) ?? ABSENT} {etiquette}</>
}

const COLONNES: Readonly<Record<PrestationItem['type'], (isPt: boolean, tva: number) => ColonneDuCatalogue[]>> = {
  prest: (isPt, tva) => [
    {
      id: 'nom', titre: isPt ? 'Serviço' : 'Prestation', telephone: ['titre'],
      cellule: ({ name, description, lot }) => (
        <span className="svc-n">
          <Tuile icone={habillageDuLot(lot).icone} />
          <span className="c2"><b>{name}</b>{description && <small className="desc1">{description}</small>}</span>
        </span>
      ),
    },
    colonneUnite(isPt, ['masquee']),
    ...colonnesDePrix(isPt, tva, (element) => prixDeLaPrestation(element, isPt), [['moitie', 5], ['moitie', 6]]),
  ],
  mat: (isPt) => [
    {
      id: 'nom', titre: isPt ? 'Designação do material' : 'Désignation du matériau', telephone: ['titre'],
      cellule: ({ name }) => <span className="c-ic"><Tuile {...metierDe(name)} /><b>{name}</b></span>,
    },
    {
      id: 'ref', titre: isPt ? 'Ref. / Marca' : 'Réf. / Marque', etroit: { etape: 0, sous: 'nom' }, telephone: ['moitie', 4],
      cellule: ({ ref }) => (ref ? <span className="ref">{ref}</span> : ABSENT),
    },
    colonneUnite(isPt, ['moitie', 5]),
    {
      id: 'achat', titre: isPt ? 'Preço de compra s/ IVA' : "Prix d'achat HT", classe: 'num', classeCellule: 'nw', telephone: ['moitie', 6],
      cellule: ({ priceAchat }) => prixEcrit(priceAchat, isPt) ?? ABSENT,
    },
    {
      id: 'vente', titre: isPt ? 'Preço de venda s/ IVA' : 'Prix de vente HT', classe: 'num', classeCellule: 'nw', telephone: ['moitie', 7],
      cellule: (element) => prixDuMateriau(element, isPt),
    },
    {
      id: 'fournisseur', titre: isPt ? 'Fornecedor' : 'Fournisseur', etroit: { etape: 1, sous: 'nom' }, telephone: ['ligne', 8],
      cellule: ({ supplier }) => supplier || ABSENT,
    },
  ],
  frais: (isPt, tva) => [
    {
      id: 'nom', titre: isPt ? 'Designação' : 'Désignation', telephone: ['titre'],
      cellule: ({ name }) => <span className="c-ic"><Tuile {...tuileDeLaDepense(name)} /><span className="c2"><b>{name}</b></span></span>,
    },
    colonneUnite(isPt, ['moitie']),
    ...colonnesDePrix(isPt, tva, ({ price }) => prixEcrit(price, isPt) ?? ABSENT, [['moitie'], ['ligne']]),
  ],
}
