'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { ContexteOutillage, OutilEcran } from '@/lib/btp/outillage-regles'
import {
  DEPOT, champsDe, emplacementDe, emplacementDuChoix, memeEmplacement, valeurChoix, type Emplacement,
} from '@/lib/btp/outillage-emplacements'
import type { EnvoyerOutillage } from './useOutillage'
import { messageErreurOutillage } from './textes'

// Emplacements à l'écran (28/11/2026) : nom d'un emplacement, où est un élément, liste de choix (armazém, obras,
// pontos de obra, viaturas) et barre « Deslocar para… » d'une sélection.

const STATUTS_FERMES = new Set(['Terminé', 'Annulé'])

export const nomDepot = (isPt: boolean) => (isPt ? 'Armazém' : 'Dépôt')

const pourComparer = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')

/**
 * Nom d'une obra dans les listes (demande du 29/11/2026) : le client d'abord, « Sr. Silva · Moradia Gaia » ; le titre
 * seul s'il n'y a pas de client ou s'il le contient déjà (« Moradia Sr. Silva »), sans tenir compte des majuscules.
 */
export function nomObra(l: Readonly<{ titre: string; client?: string }>): string {
  const client = (l.client ?? '').trim()
  const titre = l.titre.trim()
  if (client && titre && !pourComparer(titre).includes(pourComparer(client))) return `${client} · ${titre}`
  return titre || client || '—'
}

/** Tri des obras par nom affiché ; une obra sans titre ni client (« — ») en dernier. */
export const triObras = (a: string, b: string) => Number(a === '—') - Number(b === '—') || a.localeCompare(b, 'pt')

/** Éléments par identifiant (pour retrouver le véhicule d'un outil). */
export const useParId = (outils: readonly OutilEcran[]) => useMemo(() => new Map(outils.map(o => [o.id, o])), [outils])

/** Nom d'un emplacement : « Armazém », le titre de l'obra, le nom du ponto de obra ou de la viatura. */
export function nomEmplacement(e: Emplacement, contexte: ContexteOutillage, isPt: boolean, parId: ReadonlyMap<string, OutilEcran>): string {
  if (e.type === 'depot') return nomDepot(isPt)
  if (e.type === 'chantier') {
    const obra = contexte.lieux.find(l => l.id === e.id)
    return obra ? nomObra(obra) : (isPt ? 'Obra apagada' : 'Chantier supprimé')
  }
  if (e.type === 'point') return contexte.points.find(p => p.id === e.id)?.nom || (isPt ? 'Ponto de obra apagado' : 'Point supprimé')
  return parId.get(e.id)?.nom || (isPt ? 'Viatura retirada' : 'Véhicule retiré')
}

/** Où est un élément, en clair : pour un outil rangé dans une viatura, « 🚐 Carrinha · Moradia Gaia ». */
export function ouEst(o: OutilEcran, contexte: ContexteOutillage, isPt: boolean, parId: ReadonlyMap<string, OutilEcran>): string {
  const e = emplacementDe(o)
  if (e.type !== 'viatura') return `${e.type === 'point' ? '📍 ' : ''}${nomEmplacement(e, contexte, isPt, parId)}`
  const vehicule = parId.get(e.id)
  const ouVehicule = vehicule ? nomEmplacement(emplacementDe(vehicule), contexte, isPt, parId) : null
  return `🚐 ${nomEmplacement(e, contexte, isPt, parId)}${ouVehicule ? ` · ${ouVehicule}` : ''}`
}

/** L'élément est-il à cet emplacement, directement ou dans une viatura qui s'y trouve ? */
export function estA(o: OutilEcran, e: Emplacement, parId: ReadonlyMap<string, OutilEcran>): boolean {
  if (memeEmplacement(emplacementDe(o), e)) return true
  const vehicule = o.viaturaId ? parId.get(o.viaturaId) : undefined
  return vehicule !== undefined && memeEmplacement(emplacementDe(vehicule), e)
}

interface PropsChoix {
  contexte: ContexteOutillage
  isPt: boolean
  valeur: string
  onChange: (valeur: string) => void
  /** Un véhicule ne va pas dans un véhicule : sans la liste des viaturas. */
  sansViaturas?: boolean
  /** Viatura à ne pas proposer (celle qu'on est en train de vider ou de modifier). */
  exclure?: string
  /** Filtre : une première option « Todas as localizações » (valeur vide) et toutes les obras, même terminées. */
  filtre?: boolean
  ariaLabel?: string
  className?: string
}

/**
 * Liste de choix d'un emplacement : armazém, obras (nommées par leur client), pontos de obra, viaturas (ces deux derniers
 * après la migration 20261128e). Hors filtre, un groupe vide reste visible avec une ligne grisée qui dit où le remplir :
 * on voit qu'on peut ranger une ferramenta dans une viatura ou sur une obra même quand il n'y en a pas encore.
 */
export function ChoixEmplacement({ contexte, isPt, valeur, onChange, sansViaturas, exclure, filtre, ariaLabel, className }: Readonly<PropsChoix>) {
  const actuel = emplacementDuChoix(valeur)
  const obras = contexte.lieux
    .filter(l => filtre || !STATUTS_FERMES.has(l.statut) || (actuel?.type === 'chantier' && actuel.id === l.id))
    .map(l => ({ id: l.id, nom: nomObra(l) }))
    .sort((a, b) => triObras(a.nom, b.nom))
  const avecViaturas = !sansViaturas && contexte.pointsDisponibles
  // La ligne grisée « aucune viatura » seulement si la société n'en a vraiment aucune ; une liste vidée par `exclure`
  // (la viatura qu'on décharge est la seule) cache simplement le groupe.
  const societeSansViatura = !contexte.outils.some(o => o.type === 'vehicule')
  const viaturas = avecViaturas
    ? contexte.outils.filter(o => o.type === 'vehicule' && o.id !== exclure).sort((a, b) => a.nom.localeCompare(b.nom, 'pt'))
    : []
  const points = contexte.pointsDisponibles ? contexte.points : []
  // Un filtre ne montre que ce qui existe ; un choix de destination montre aussi les groupes vides.
  const montrer = (nombre: number, possible = true) => possible && (nombre > 0 || !filtre)
  return (
    <select className={className ?? 'v5-fi'} value={valeur} onChange={e => onChange(e.target.value)} aria-label={ariaLabel}>
      {filtre && <option value="">{isPt ? 'Todas as localizações' : 'Tous les emplacements'}</option>}
      <option value={valeurChoix(DEPOT)}>{nomDepot(isPt)}</option>
      {montrer(obras.length) && (
        <optgroup label={isPt ? 'Obras' : 'Chantiers'}>
          {obras.length === 0 && <option value="" disabled>{isPt ? 'Nenhuma obra em curso: crie-a em Obras' : 'Aucun chantier en cours : créez-le dans Chantiers'}</option>}
          {obras.map(l => <option key={l.id} value={valeurChoix({ type: 'chantier', id: l.id })}>{l.nom}</option>)}
        </optgroup>
      )}
      {montrer(points.length, contexte.pointsDisponibles) && (
        <optgroup label={isPt ? 'Pontos de obra' : 'Points de chantier'}>
          {points.length === 0 && <option value="" disabled>{isPt ? 'Nenhum ponto de obra: crie-o em Locais' : 'Aucun point de chantier : créez-le dans Lieux'}</option>}
          {points.map(p => <option key={p.id} value={valeurChoix({ type: 'point', id: p.id })}>{p.nom}</option>)}
        </optgroup>
      )}
      {montrer(viaturas.length, avecViaturas && (viaturas.length > 0 || societeSansViatura)) && (
        <optgroup label={isPt ? 'Viaturas' : 'Véhicules'}>
          {viaturas.length === 0 && <option value="" disabled>{isPt ? 'Nenhuma viatura: adicione-a em Viaturas' : 'Aucun véhicule : ajoutez-le dans Véhicules'}</option>}
          {viaturas.map(v => <option key={v.id} value={valeurChoix({ type: 'viatura', id: v.id })}>{`🚐 ${v.nom}${v.reference ? ` (${v.reference})` : ''}`}</option>)}
        </optgroup>
      )}
    </select>
  )
}

interface PropsBarre {
  ids: readonly string[]
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  /** Après un déplacement réussi (recharger, vider la sélection). */
  onFait: () => void
  onAnnuler: () => void
  sansViaturas?: boolean
  exclure?: string
}

/** « 3 selecionadas · Deslocar para [Armazém] [Deslocar] » : déplace d'un coup les éléments choisis. */
export function BarreDeplacement({ ids, contexte, isPt, envoyer, onFait, onAnnuler, sansViaturas, exclure }: Readonly<PropsBarre>) {
  const [valeur, setValeur] = useState(valeurChoix(DEPOT))
  const [envoi, setEnvoi] = useState(false)
  const parId = useParId(contexte.outils)
  if (ids.length === 0) return null
  const n = ids.length

  async function deplacer() {
    const destination = emplacementDuChoix(valeur)
    if (!destination || envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'deplacer', ids: [...ids], ...champsDe(destination) })
    setEnvoi(false)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    const nom = nomEmplacement(destination, contexte, isPt, parId)
    const faits = typeof resultat.reponse.deplaces === 'number' ? resultat.reponse.deplaces : n
    if (faits === 0) toast.success(isPt ? `Já estava tudo em « ${nom} ».` : `Tout était déjà à « ${nom} ».`)
    else if (faits === 1) toast.success(isPt ? `1 elemento deslocado para « ${nom} ».` : `1 élément déplacé vers « ${nom} ».`)
    else toast.success(isPt ? `${faits} elementos deslocados para « ${nom} ».` : `${faits} éléments déplacés vers « ${nom} ».`)
    onFait()
  }

  return (
    <div className="v5-al info" role="region" aria-label={isPt ? 'Deslocar a seleção' : 'Déplacer la sélection'} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <strong>{isPt ? `${n} selecionado${n > 1 ? 's' : ''}` : `${n} sélectionné${n > 1 ? 's' : ''}`}</strong>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
        {isPt ? 'Deslocar para' : 'Déplacer vers'}
        <ChoixEmplacement contexte={contexte} isPt={isPt} valeur={valeur} onChange={setValeur} sansViaturas={sansViaturas} exclure={exclure} className="v5-filter-sel" />
      </label>
      <button type="button" className="v5-btn v5-btn-sm v5-btn-p" disabled={envoi} onClick={() => { void deplacer() }}>{isPt ? 'Deslocar' : 'Déplacer'}</button>
      <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={onAnnuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>
    </div>
  )
}
