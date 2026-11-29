'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import {
  CATEGORIES_OUTIL, LIMITES_OUTIL, type CategorieOutil, type ContexteOutillage, type EtatOutil, type OutilEcran, type OutilSaisi,
  type TypeOutil,
} from '@/lib/btp/outillage-regles'
import { DEPOT, champsDe, emplacementDe, emplacementDuChoix, valeurChoix } from '@/lib/btp/outillage-emplacements'
import type { EnvoyerOutillage } from './useOutillage'
import { ChoixEmplacement } from './emplacements'
import { libelleGroupe, libellesMembres, messageErreurOutillage } from './textes'

// Formulaire d'une ferramenta ou d'une viatura (28/11/2026 : les viaturas ont leur onglet, séparé des ferramentas).
// Ferramenta : catégorie obligatoire, quantité, emplacement parmi l'armazém, les obras, les pontos de obra et les
// viaturas. Viatura : matrícula, emplacement parmi l'armazém, les obras et les pontos de obra (jamais dans une autre
// viatura), quantité gardée telle quelle (1 pour une nouvelle), et depuis le 29/11/2026 son responsable : une fiche
// employé active de la société (Equipas), ou personne.

export interface Brouillon {
  categorie: CategorieOutil | null; nom: string; reference: string; quantite: string; emplacement: string; etat: EtatOutil; notes: string
  /** Viatura : fiche employé responsable (vide = personne). */
  responsableId: string
}

const versBrouillon = (o: OutilEcran): Brouillon => ({
  categorie: o.categorie, nom: o.nom, reference: o.reference ?? '', quantite: String(o.quantite),
  emplacement: valeurChoix(emplacementDe(o)), etat: o.etat, notes: o.notes ?? '', responsableId: o.responsableId ?? '',
})

/** Brouillon d'un nouvel élément, à l'emplacement et dans la catégorie proposés. */
export function brouillonNeuf(emplacement = valeurChoix(DEPOT), categorie: CategorieOutil | null = null): Brouillon {
  return { categorie, nom: '', reference: '', quantite: '1', emplacement, etat: 'ok', notes: '', responsableId: '' }
}

/** Brouillon prêt à envoyer, ou null si le nom, la quantité ou l'emplacement ne vont pas. */
function versSaisie(type: TypeOutil, b: Brouillon): OutilSaisi | null {
  const quantite = Number(b.quantite)
  const emplacement = emplacementDuChoix(b.emplacement)
  if (!b.nom.trim() || !Number.isInteger(quantite) || quantite < 1 || quantite > LIMITES_OUTIL.quantiteMax || !emplacement) return null
  return {
    type, categorie: type === 'vehicule' ? null : b.categorie, nom: b.nom.trim(), reference: b.reference.trim() || null,
    quantite, ...champsDe(emplacement), etat: b.etat, notes: b.notes.trim() || null,
    ...(type === 'vehicule' ? { responsableId: b.responsableId || null } : {}),
  }
}

interface Props {
  type: TypeOutil
  /** Élément modifié, ou null pour un nouveau (alors `initial`). */
  element: OutilEcran | null
  initial?: Brouillon
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  /** enregistre = vrai après un enregistrement réussi (l'onglet recharge), faux sur Annuler. */
  onFini: (enregistre: boolean) => void
}

export function FormulaireElement({ type, element, initial, contexte, isPt, envoyer, onFini }: Readonly<Props>) {
  const [b, setB] = useState<Brouillon>(() => (element ? versBrouillon(element) : initial ?? brouillonNeuf()))
  const [envoi, setEnvoi] = useState(false)
  const modifier = (valeur: Partial<Brouillon>) => setB(x => ({ ...x, ...valeur }))
  const vehicule = type === 'vehicule'
  // Un responsable qui n'est plus dans la liste (fiche désactivée ou supprimée) reste choisi tant qu'on ne le change pas.
  const membres = contexte.membres ?? []
  // Deux employés au même nom se distinguent par leur fonction.
  const libelles = libellesMembres(membres, isPt)
  const responsableHorsListe = b.responsableId !== '' && !membres.some(m => m.id === b.responsableId)

  async function enregistrer() {
    if (envoi) return
    // Obligatoire pour une ferramenta nouvelle ; un outil saisi avant les catégories se modifie (déplacement, panne)
    // sans être forcé de la choisir.
    if (!vehicule && !element && !b.categorie) {
      toast.error(isPt ? 'Escolha a categoria da ferramenta.' : 'Choisissez la catégorie de l’outil.')
      return
    }
    const outil = versSaisie(type, b)
    if (!outil) {
      toast.error(isPt ? 'Indique um nome e uma quantidade entre 1 e 999.' : 'Indiquez un nom et une quantité entre 1 et 999.')
      return
    }
    setEnvoi(true)
    const resultat = await envoyer(element ? { action: 'modifier', id: element.id, outil } : { action: 'creer', outil })
    setEnvoi(false)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${outil.nom} » guardado.` : `« ${outil.nom} » enregistré.`)
    onFini(true)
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
            <select className="v5-fi" value={b.categorie ?? ''} onChange={e => modifier({ categorie: (CATEGORIES_OUTIL as readonly string[]).includes(e.target.value) ? e.target.value as CategorieOutil : null })}>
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
              {membres.map(m => <option key={m.id} value={m.id}>{libelles.get(m.id) ?? m.nom}</option>)}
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
        <button type="button" className="v5-btn" disabled={envoi} onClick={() => onFini(false)}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </div>
  )
}
