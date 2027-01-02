'use client'

import { useRef, type KeyboardEvent } from 'react'
import { Boxes, Check, Contact, FileText, Layers, Package, Plus, Ruler } from 'lucide-react'
import { CATEGORIES, libelleCategorie, libelleUnite, UNITES, type ProduitSaisi } from '@/lib/btp/demandes-de-prix'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { LONGUEURS, puisViserLeProduit, type ChampDeLaDemande } from './saisie'

interface ProduitATaperProps {
  /** Le titre « Matériaux / Produits » de la fenêtre mène à ce champ. */
  idNom: string
  produit: ProduitSaisi
  pays: Country
  /** Ce produit est déjà dans la demande : on le corrige. */
  repris: boolean
  champEnErreur?: ChampDeLaDemande
  modifier: (champ: keyof ProduitSaisi, valeur: string) => void
  /** Ajoute le produit, ou finit sa correction. `lisible` : la quantité tapée est bien un nombre. */
  terminer: (lisible: boolean) => void
}

/** Champs d'un produit. Entrée l'ajoute, au lieu d'envoyer toute la demande. */
export function ProduitATaper({ idNom, produit, pays, repris, champEnErreur, modifier, terminer }: Readonly<ProduitATaperProps>) {
  const isPt = useLocale() === 'pt'
  const cadre = useRef<HTMLDivElement>(null)
  const finir = () => {
    if (!cadre.current) return
    const illisible = cadre.current.querySelector<HTMLInputElement>('input[type="number"]')?.validity.badInput
    puisViserLeProduit(cadre.current, () => terminer(!illisible))
  }
  const surTouche = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (!e.repeat) finir()
  }
  const lier = (champ: keyof ProduitSaisi) => ({ value: produit[champ], onChange: (e: { target: { value: string } }) => modifier(champ, e.target.value) })
  return (
    // La touche Entrée des champs passe par le cadre, qui n'est pas lui-même une commande.
    <div className="cf-add" role="presentation" ref={cadre} onKeyDown={surTouche}>
      <div className="oc-g2">
        <Champ
          id={idNom} libelle={isPt ? 'Nome do produto' : 'Nom du produit'} icone={Package} couleur="a" type="text" required maxLength={LONGUEURS.product_name}
          enErreur={champEnErreur === 'product_name'} {...lier('product_name')}
        />
        <Champ libelle={isPt ? 'Ref. do fabricante' : 'Réf. fabricant'} icone={Contact} couleur="m" type="text" maxLength={LONGUEURS.product_ref} {...lier('product_ref')} />
      </div>
      <div className="oc-g4">
        <Champ
          libelle={isPt ? 'Quantidade' : 'Quantité'} icone={Boxes} couleur="a" type="number" min="0" step="any" enErreur={champEnErreur === 'quantity'} {...lier('quantity')}
        />
        <Champ libelle={isPt ? 'Unidade' : 'Unité'} genre="liste" icone={Ruler} couleur="a" {...lier('unit')}>
          {UNITES[pays].map((unite) => <option key={unite} value={unite}>{libelleUnite(unite, isPt)}</option>)}
        </Champ>
        <Champ libelle={isPt ? 'Categoria' : 'Catégorie'} genre="liste" icone={Layers} couleur="v" {...lier('category')}>
          <option value="">{isPt ? 'Sem categoria' : 'Sans catégorie'}</option>
          {CATEGORIES[pays].map((categorie) => <option key={categorie.value} value={categorie.value}>{libelleCategorie(categorie, isPt)}</option>)}
        </Champ>
        <Champ libelle={isPt ? 'Notas (opcional)' : 'Notes (optionnel)'} icone={FileText} couleur="a" type="text" maxLength={LONGUEURS.notes} {...lier('notes')} />
      </div>
      {repris
        ? <button type="button" className="btn" onClick={finir}><Check className="i" aria-hidden="true" />{isPt ? 'Concluir' : 'Terminé'}</button>
        : <button type="button" className="btn" onClick={finir}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>}
    </div>
  )
}
