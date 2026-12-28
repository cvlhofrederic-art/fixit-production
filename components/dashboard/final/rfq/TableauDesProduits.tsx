'use client'

import type { ProduitLu } from '@/lib/btp/bilan-demandes-de-prix'
import { libelleCategorieDe, libelleUnite } from '@/lib/btp/demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, nombre } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { TuileDuMetier } from './ListeDesDemandes'

/** « 470 m² », « 2,50 m³ » ; une troisième décimale ne se perd pas. */
export function quantiteEnMots(quantite: number | null, unite: string, isPt: boolean): string {
  if (quantite === null) return ABSENT
  const decimales = String(quantite).split('.')[1]?.length ?? 0
  return `${nombre(quantite, decimales && Math.min(4, Math.max(2, decimales)))} ${libelleUnite(unite, isPt)}`.trim()
}

const mots = (texte: string) => { const coupe = couperUnMotLong(texte); return coupe ? <span style={coupe}>{texte}</span> : texte || ABSENT }

/** Ce qui est demandé aux fournisseurs. */
export function TableauDesProduits({ produits }: Readonly<{ produits: readonly ProduitLu[] }>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Materiais solicitados' : 'Matériaux demandés'
  const colonnes: readonly Colonne<ProduitLu>[] = [
    {
      id: 'produit', titre: isPt ? 'Produto' : 'Produit', telephone: ['titre'],
      cellule: ({ nom }) => <span className="c-ic"><TuileDuMetier intitule={nom} /><b style={couperUnMotLong(nom)}>{nom || ABSENT}</b></span>,
    },
    { id: 'reference', titre: isPt ? 'Ref.' : 'Réf.', telephone: ['moitie', 4], cellule: ({ reference }) => mots(reference) },
    { id: 'quantite', titre: isPt ? 'Qtd.' : 'Qté', classe: 'num', telephone: ['moitie', 5], cellule: ({ quantite, unite }) => quantiteEnMots(quantite, unite, isPt) },
    { id: 'categorie', titre: isPt ? 'Categoria' : 'Catégorie', telephone: ['moitie', 6], cellule: ({ categorie }) => mots(libelleCategorieDe(categorie, isPt) || categorie) },
    { id: 'notes', titre: isPt ? 'Notas' : 'Notes', telephone: ['moitie', 7], cellule: ({ notes }) => mots(notes) },
  ]
  return (
    <Carte titre={titre} fort className="tcard">
      <TableauAdaptatif libelle={titre} className="tbl" colonnes={colonnes} lignes={produits} cleDe={({ id }) => id} vide={isPt ? 'Sem materiais' : 'Aucun matériau'} />
    </Carte>
  )
}
