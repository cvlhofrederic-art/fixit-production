'use client'

import { Pencil, X } from 'lucide-react'
import { libelleCategorieDe, type ProduitSaisi } from '@/lib/btp/demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { ABSENT } from '../commun/formats'
import { puisViserLeProduit } from './saisie'
import { quantiteEnMots } from './TableauDesProduits'

interface ProduitsDeLaDemandeProps {
  produits: readonly ProduitSaisi[]
  /** Rang du produit repris dans les champs du bas. */
  repris: number | null
  reprendre: (rang: number) => void
  retirer: (rang: number) => void
}

/** Un tableau du design a une largeur minimale : sur téléphone, les boutons de la ligne sortiraient de la fenêtre. */
const DANS_LA_FENETRE = { minWidth: 0 } as const

/** Produits déjà ajoutés à la demande qui s'écrit. */
export function ProduitsDeLaDemande({ produits, repris, reprendre, retirer }: Readonly<ProduitsDeLaDemandeProps>) {
  const isPt = useLocale() === 'pt'
  if (produits.length === 0) return <p className="cap">{isPt ? 'Nenhum produto adicionado.' : 'Aucun produit ajouté.'}</p>
  const [modifier, enlever] = isPt ? ['Alterar', 'Retirar'] : ['Modifier', 'Retirer']
  return (
    <table className="tbl cf-it" style={DANS_LA_FENETRE}>
      <tbody>
        {produits.map(({ product_name: nom, product_ref: reference, category, quantity, unit, notes }, rang) => (
          // Deux produits peuvent être identiques : seul leur rang les distingue.
          <tr key={rang} aria-current={rang === repris || undefined}>
            <td style={COUPER}><b>{nom.trim() || ABSENT}</b><small>{[reference.trim(), libelleCategorieDe(category, isPt), notes.trim()].filter(Boolean).join(' · ')}</small></td>
            <td className="num">{quantiteEnMots(Number(quantity), unit, isPt)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>
              <button type="button" className="oc-x" aria-label={`${modifier} ${nom}`} title={modifier} onClick={(e) => puisViserLeProduit(e.currentTarget, () => reprendre(rang))}><Pencil className="i" aria-hidden="true" /></button>
              <button type="button" className="oc-x" aria-label={`${enlever} ${nom}`} title={enlever} onClick={(e) => puisViserLeProduit(e.currentTarget, () => retirer(rang))}><X className="i" aria-hidden="true" /></button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
