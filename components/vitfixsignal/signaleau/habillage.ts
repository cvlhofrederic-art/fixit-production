// ── Vitfix Signal — constat Signal'Eau : couleurs de l'outil aux couleurs du cabinet ──────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. Les couleurs réglées par le cabinet (tâche 8, contrôlées par le serveur)
// deviennent des variables CSS posées sur la racine de l'outil ; signaleau.module.css ne lit que ces variables : aucune
// couleur de cabinet n'est écrite dans le code. Sans couleur : le bleu Signal'Eau, et l'accent prend la principale.
// Une couleur mal formée ou trop claire (le serveur l'aurait refusée) est ignorée, comme absente.
// Variantes calculées : foncée (titres), douce (fonds), accent en texte (liens) assez foncé pour le blanc (4,5).

import type { CSSProperties } from 'react'
import {
  CONTRASTE_PRINCIPALE_MIN_QR, contrasteCouleursQr, couleurAccentAcceptableQr, couleurPrincipaleAcceptableQr,
} from '@/lib/vitfixsignal/constat-dde/couleurs'
import { FORMAT_COULEUR_SIGNALEAU, type HabillageSignalEauQr } from '@/lib/vitfixsignal/constat-dde/reglage'

/** Bleu Signal'Eau : couleur principale de l'outil quand le cabinet n'en a pas réglé. */
export const COULEUR_SIGNALEAU_DEFAUT = '#1565c0'

const BLANC = '#ffffff'
const NOIR = '#000000'
/** Part de noir dans la variante foncée, de blanc dans la variante douce. */
const PART_FONCE = 0.2
const PART_DOUX = 0.9
/** Pas d'assombrissement de l'accent jusqu'à un texte lisible sur blanc ; borne du nombre de pas. */
const PAS_TEXTE = 0.1
const PAS_MAX = 10

const canaux = (couleur: string): number[] => [1, 3, 5].map((debut) => Number.parseInt(couleur.slice(debut, debut + 2), 16))
const hex = (n: number): string => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')

/** Mélange de `couleur` avec `vers` (part de `vers` de 0 à 1), en « #rrggbb ». */
function melanger(couleur: string, vers: string, part: number): string {
  const a = canaux(couleur)
  const b = canaux(vers)
  return `#${a.map((c, i) => hex(c + (b[i] - c) * part)).join('')}`
}

/** Couleur réglée si elle a la forme de la base et le contraste voulu ; null sinon. */
function retenue(couleur: string | null, acceptable: (c: string) => boolean): string | null {
  return couleur !== null && FORMAT_COULEUR_SIGNALEAU.test(couleur) && acceptable(couleur) ? couleur : null
}

/** La couleur, assombrie s'il le faut, jusqu'à un texte lisible sur blanc (contraste 4,5). */
function lisibleSurBlanc(couleur: string): string {
  let c = couleur
  for (let pas = 0; pas < PAS_MAX && contrasteCouleursQr(c, BLANC) < CONTRASTE_PRINCIPALE_MIN_QR; pas++) c = melanger(c, NOIR, PAS_TEXTE)
  return c
}

/** Variables CSS de l'outil (racine de OutilSignalEauQr). */
export function styleHabillageSignalEau(h: HabillageSignalEauQr): CSSProperties {
  const principale = retenue(h.couleurPrincipale, couleurPrincipaleAcceptableQr) ?? COULEUR_SIGNALEAU_DEFAUT
  const accent = retenue(h.couleurAccent, couleurAccentAcceptableQr) ?? principale
  const variables: Record<`--se-${string}`, string> = {
    '--se-principale': principale,
    '--se-principale-fonce': melanger(principale, NOIR, PART_FONCE),
    '--se-principale-doux': melanger(principale, BLANC, PART_DOUX),
    '--se-accent': accent,
    '--se-accent-texte': lisibleSurBlanc(accent),
    '--se-accent-doux': melanger(accent, BLANC, PART_DOUX),
  }
  return variables as CSSProperties
}
