'use client'

import { useLayoutEffect, useState, type FormEvent } from 'react'
import { Check, Pencil, Plus, Ruler } from 'lucide-react'
import { indicationEpaisseur, type ProjectItem } from '@/lib/btp/estimation-materiaux'
import type { Geometry, Recipe } from '@/lib/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { useSaisie } from '../commun/useSaisie'
import { materiauxDe } from './calcul'
import { Croquis } from './Croquis'
import { defilerVers } from './defiler'
import { champsDe, DIMENSIONS, fauteDe, geometrieEnCours, saisieDe, surfaceDe, type ChampDeDimension, type Dimension } from './dimensions'
import { nomDuMetier, reperesDuMetier } from './metiers'
import { dire, quantite, uniteEcrite } from './textes'

/** Sous cette largeur, les deux colonnes se suivent : la fiche est loin sous le catalogue. */
const UNE_COLONNE = 1000

interface FicheDimensionsProps {
  recette: Recipe
  /** Ouvrage du chantier à modifier ; absent pour un nouvel ouvrage. */
  aModifier: ProjectItem | null
  enregistrer: (geometrie: Geometry, etiquette?: string) => void
  annuler: () => void
}

/** Ce qu'un nouvel ouvrage a d'habitude : aucune ouverture, et les deux couches que le moteur compterait de toute façon. */
const HABITUELLES = { ouvertures: '0', couches: '2' }

/** Dimensions d'un ouvrage : croquis et quantités se refont pendant la saisie. */
export function FicheDimensions({ recette, aModifier, enregistrer, annuler }: Readonly<FicheDimensionsProps>) {
  const isPt = useLocale() === 'pt'
  const [champs] = useState(() => champsDe(recette, aModifier?.geometry))
  const [saisie, setSaisie] = useState(() => (aModifier ? saisieDe(aModifier.geometry, aModifier.label) : { ...saisieDe(), ...HABITUELLES }))
  const { formulaire, champ, illisible, refuser } = useSaisie(saisie, setSaisie)
  const { teinte, icone } = reperesDuMetier(recette.trade)

  useLayoutEffect(() => {
    const fiche = formulaire.current
    if (window.innerWidth > UNE_COLONNE) fiche?.querySelector('input')?.focus()
    // Sans y mettre le focus : le clavier du téléphone cacherait le croquis.
    else defilerVers(fiche)
  }, [formulaire])

  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    const faute = fauteDe(champs, saisie, illisible, isPt)
    if (faute) refuser(faute)
    else enregistrer(geometrieEnCours(champs, saisie), saisie.etiquette.trim() || undefined)
  }
  const geometrie = geometrieEnCours(champs, saisie)
  const complete = fauteDe(champs, saisie, () => false, isPt) === undefined
  const Action = aModifier ? Check : Plus
  return (
    <form className="card es-dim" ref={formulaire} noValidate onSubmit={envoyer} aria-label={recette.name}>
      <div className="card-h">
        <div className="es-dh">
          <Tuile icone={icone} teinte={teinte} grande />
          <div><h2 className="card-t" style={couperUnMotLong(recette.name)}>{recette.name}</h2><small>{nomDuMetier(recette.trade, isPt)}</small></div>
        </div>
      </div>
      <Croquis recette={recette} geometrie={geometrie} />
      <div className="es-nums">
        {complete
          ? quantitesEnDirect(recette, geometrie, isPt).map(([nom, valeur]) => <span key={nom}><small>{nom}</small><b>{valeur}</b></span>)
          : <span className="cap">{isPt ? 'Indique as dimensões para ver as quantidades' : 'Indiquez les dimensions pour voir les quantités'}</span>}
      </div>
      <div className="es-f">
        <Champ
          {...champ('etiquette')} libelle={isPt ? 'Etiqueta (opcional)' : 'Étiquette (optionnel)'} icone={Pencil} couleur="a" type="text" maxLength={80} autoComplete="off"
          placeholder={isPt ? 'Ex.: Sala, Fachada norte' : 'Ex. : Séjour, Façade nord'}
        />
        {champs.map((dimension) => (
          <Champ key={dimension.nom} {...champ(dimension.nom)} {...reglagesDuChamp(dimension)} libelle={libelleDe(dimension.nom, isPt)} aide={aideDe(dimension, recette, isPt)} />
        ))}
      </div>
      <div className="es-la">
        <button type="submit" className="btn btn-y"><Action className="i" aria-hidden="true" />{actionDe(aModifier !== null, isPt)}</button>
        <button type="button" className="btn" onClick={annuler}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </form>
  )
}

function actionDe(modifie: boolean, isPt: boolean): string {
  if (modifie) return isPt ? 'Guardar alterações' : 'Enregistrer les modifications'
  return isPt ? 'Adicionar à obra' : 'Ajouter au chantier'
}

const libelleDe = (nom: Dimension, isPt: boolean): string => {
  const unite = dire(DIMENSIONS[nom].unite, isPt)
  return dire(DIMENSIONS[nom].nom, isPt) + (unite && ` (${unite})`)
}

const LONGUEURS = new Set<Dimension>(['longueur', 'largeur', 'hauteur', 'epaisseur', 'perimetre'])
const reglagesDuChamp = ({ nom, facultatif = false }: ChampDeDimension) => ({
  icone: LONGUEURS.has(nom) ? Ruler : Pencil, couleur: 'a', type: 'number', min: '0', step: DIMENSIONS[nom].entier ? '1' : '0.01',
  inputMode: DIMENSIONS[nom].entier ? 'numeric' : 'decimal', 'aria-required': !facultatif,
} as const)

function aideDe({ nom }: ChampDeDimension, recette: Recipe, isPt: boolean): string | undefined {
  if (nom === 'epaisseur') return indicationEpaisseur(recette, isPt) ?? undefined
  if (nom === 'perimetre') return isPt ? 'opcional, para os materiais do contorno' : 'facultatif, pour les matériaux du pourtour'
  return undefined
}

function volumeDe({ volume, thickness }: Geometry, surface: number | undefined): number | undefined {
  if (volume !== undefined || surface === undefined || thickness === undefined) return volume
  return surface * thickness
}

/** Quatre quantités au plus, au-dessus des champs. */
function quantitesEnDirect(recette: Recipe, geometrie: Geometry, isPt: boolean): [nom: string, valeur: string][] {
  const { openings = 0, coats, length, count } = geometrie
  const surface = surfaceDe(geometrie)
  const lignes: [string, string][] = []
  if (surface !== undefined && openings > 0) lignes.push([isPt ? 'Superfície bruta' : 'Surface brute', `${quantite(surface + openings)} m²`])
  if (surface !== undefined) lignes.push([nomDeLaSurface(openings > 0, isPt), `${quantite(surface)} m²`])
  const volume = volumeDe(geometrie, surface)
  if (volume !== undefined) lignes.push(['Volume', `${quantite(volume)} m³`])
  if (surface !== undefined && coats !== undefined) lignes.push([isPt ? 'A cobrir' : 'À couvrir', `${quantite(surface * coats)} m²`])
  if (surface === undefined && length !== undefined) lignes.push([dire(DIMENSIONS.longueur.nom, isPt), `${quantite(length)} m`])
  if (count !== undefined) lignes.push([dire(DIMENSIONS.nombre.nom, isPt), `${quantite(count)} ${uniteEcrite('u', isPt)}`])
  lignes.push([isPt ? 'Materiais' : 'Matériaux', String(materiauxDe(recette))])
  return lignes.slice(-4)
}

function nomDeLaSurface(nette: boolean, isPt: boolean): string {
  if (nette) return isPt ? 'Superfície líquida' : 'Surface nette'
  return isPt ? 'Superfície' : 'Surface'
}
