'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useActionsOutillage, type EnvoyerOutillage } from '@/hooks/dashboard/useOutillage'
import {
  CATEGORIES_OUTIL, LIMITES_OUTIL, type ContexteOutillage, type EtatOutil, type OutilEcran, type TypeOutil,
} from '@/lib/btp/outillage-regles'
import {
  brouillonDe, brouillonNeuf, categorieChoisie, responsablesProposes, saisieDeLOutil, type BrouillonOutil,
} from '@/lib/btp/outillage-ecran'
import { libelleGroupe, messageErreurOutillage } from '@/lib/btp/outillage-textes'
import { ChoixEmplacement } from './emplacements'

// Formulaire d'une ferramenta ou d'une viatura (28/11/2026 : les viaturas ont leur onglet, séparé des ferramentas).
// Ferramenta : catégorie obligatoire, quantité, emplacement parmi l'armazém, les obras, les pontos de obra et les
// viaturas. Viatura : matrícula, emplacement parmi l'armazém, les obras et les pontos de obra (jamais dans une autre
// viatura), quantité gardée telle quelle (1 pour une nouvelle), et depuis le 29/11/2026 son responsable : une fiche
// employé active de la société (Equipas), ou personne.

interface Props {
  type: TypeOutil
  /** Élément modifié, ou null pour un nouveau (alors `initial`). */
  element: OutilEcran | null
  initial?: BrouillonOutil
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
  /** Après un enregistrement réussi, ou sur Annuler. */
  onFini: () => void
}

export function FormulaireElement({ type, element, initial, contexte, isPt, envoyer, recharger, onFini }: Readonly<Props>) {
  const [b, setB] = useState<BrouillonOutil>(() => (element ? brouillonDe(element) : initial ?? brouillonNeuf()))
  const actions = useActionsOutillage({ envoyer, recharger })
  const { envoi } = actions
  const modifier = (valeur: Partial<BrouillonOutil>) => setB(x => ({ ...x, ...valeur }))
  const vehicule = type === 'vehicule'
  // Un responsable qui n'est plus dans la liste (fiche désactivée ou supprimée) reste choisi tant qu'on ne le change pas.
  const { choix: membres, horsListe: responsableHorsListe } = responsablesProposes(contexte, b.responsableId, isPt)

  async function enregistrer() {
    if (envoi) return
    const saisie = saisieDeLOutil(type, element === null, b)
    if ('defaut' in saisie) {
      if (saisie.defaut === 'categorie') toast.error(isPt ? 'Escolha a categoria da ferramenta.' : 'Choisissez la catégorie de l’outil.')
      else toast.error(isPt ? 'Indique um nome e uma quantidade entre 1 e 999.' : 'Indiquez un nom et une quantité entre 1 et 999.')
      return
    }
    const { outil } = saisie
    const resultat = await actions.enregistrer(element?.id ?? null, outil)
    if (!resultat) return
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${outil.nom} » guardado.` : `« ${outil.nom} » enregistré.`)
    onFini()
  }

  let titre: string
  if (element) titre = isPt ? 'Editar' : 'Modifier'
  else if (vehicule) titre = isPt ? 'Nova viatura' : 'Nouveau véhicule'
  else titre = isPt ? 'Nova ferramenta' : 'Nouvel outil'

  return (
    <div className="v5-card">
      <div className="v5-st">{titre}</div>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        {!vehicule && (
          <label className="v5-fl">{isPt ? 'Categoria' : 'Catégorie'} *
            <select className="v5-fi" value={b.categorie ?? ''} onChange={e => modifier({ categorie: categorieChoisie(e.target.value) })}>
              {!b.categorie && <option value="" disabled>{isPt ? 'Escolher a categoria' : 'Choisir la catégorie'}</option>}
              {CATEGORIES_OUTIL.map(c => <option key={c} value={c}>{libelleGroupe(c, isPt)}</option>)}
            </select>
          </label>
        )}
        <label className="v5-fl">{isPt ? 'Nome' : 'Nom'} *
          <input className="v5-fi" value={b.nom} maxLength={LIMITES_OUTIL.nom} onChange={e => modifier({ nom: e.target.value })}
            placeholder={vehicule ? (isPt ? 'Ex.: Carrinha Renault Master' : 'Ex. : Camionnette Renault Master') : (isPt ? 'Ex.: Martelo perfurador Hilti' : 'Ex. : Perforateur Hilti')} />
        </label>
        <label className="v5-fl">{vehicule ? (isPt ? 'Matrícula' : 'Immatriculation') : (isPt ? 'Referência / n.º de série' : 'Référence / n° de série')}
          <input className="v5-fi" value={b.reference} maxLength={LIMITES_OUTIL.reference} onChange={e => modifier({ reference: e.target.value })} />
        </label>
        {!vehicule && (
          <label className="v5-fl">{isPt ? 'Quantidade' : 'Quantité'}
            <input className="v5-fi" type="number" inputMode="numeric" min={1} max={LIMITES_OUTIL.quantiteMax} value={b.quantite} onChange={e => modifier({ quantite: e.target.value })} />
          </label>
        )}
        <label className="v5-fl">{isPt ? 'Localização' : 'Emplacement'}
          <ChoixEmplacement contexte={contexte} isPt={isPt} valeur={b.emplacement} onChange={v => modifier({ emplacement: v })} sansViaturas={vehicule} />
        </label>
        {vehicule && (
          <label className="v5-fl">{isPt ? 'Responsável' : 'Responsable'}
            <select className="v5-fi" value={b.responsableId} onChange={e => modifier({ responsableId: e.target.value })}>
              <option value="">{isPt ? 'Sem responsável' : 'Sans responsable'}</option>
              {responsableHorsListe && <option value={b.responsableId}>{isPt ? 'Colaborador já não ativo' : 'Employé qui n’est plus actif'}</option>}
              {membres.map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>
          </label>
        )}
        <label className="v5-fl">{isPt ? 'Estado' : 'État'}
          <select className="v5-fi" value={b.etat} onChange={e => modifier({ etat: e.target.value as EtatOutil })}>
            <option value="ok">{isPt ? 'Operacional' : 'En état'}</option>
            <option value="en_panne">{isPt ? 'Avariada' : 'En panne'}</option>
          </select>
        </label>
      </div>
      <label className="v5-fl" style={{ display: 'block', marginTop: 8 }}>{isPt ? 'Notas' : 'Notes'}
        <textarea className="v5-fi" rows={2} style={{ width: '100%' }} value={b.notes} maxLength={LIMITES_OUTIL.notes} onChange={e => modifier({ notes: e.target.value })} />
      </label>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="v5-btn v5-btn-p" disabled={envoi} onClick={() => { void enregistrer() }}>{isPt ? 'Guardar' : 'Enregistrer'}</button>
        <button type="button" className="v5-btn" disabled={envoi} onClick={onFini}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </div>
  )
}
