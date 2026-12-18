import type { Mode } from '@/lib/administrateur-judiciaire/mode'

/**
 * Nom de la base locale : une base par compte ET par mode (décision du 16/12/2026 du responsable du projet ; note de
 * sécurité du 20/11/2026, point 3 A et partie 8 n° 7). Le nom vient d'une empreinte SHA-256 de l'identifiant du compte,
 * jamais de l'identifiant lui-même. Le chargeur de l'application (ChargeurApplication) fixe la base active AVANT de
 * charger db/schema.ts, qui crée l'instance unique sous ce nom.
 *
 * Aucune reprise (même décision) : l'ancienne base commune NOM_BASE_ANCIENNE n'est ni ouverte, ni copiée, ni supprimée
 * par ce code. Elle reste sur le poste : un retour à l'ancien code la rouvre telle quelle.
 *
 * Ce fichier n'importe pas db/schema.ts (il doit pouvoir être chargé avant lui).
 */

/** Ancienne base commune à tous les comptes du navigateur : laissée intacte, jamais ouverte par ce code. */
export const NOM_BASE_ANCIENNE = 'vitfix-administrateur-judiciaire'

/** Nom par défaut quand aucun compte n'est fixé : les tests seulement (le chargeur refuse de démarrer sous ce nom). */
export const NOM_BASE_SANS_COMPTE = 'vitfix-aj-sans-compte'

export const PREFIXE_BASE_REELLE = 'vitfix-aj-reel-'
export const PREFIXE_BASE_DEMO = 'vitfix-aj-demo-'

export interface BaseActive {
  nom: string
  /** Empreinte du compte (32 caractères hexadécimaux), écrite dans l'en-tête des sauvegardes. */
  empreinte: string
}

let active: BaseActive | null = null

const enHexadecimal = (octets: ArrayBuffer): string =>
  Array.from(new Uint8Array(octets), (octet) => octet.toString(16).padStart(2, '0')).join('')

/** Empreinte d'un compte : SHA-256 de « vitfix-aj: » + identifiant, tronquée à 32 caractères hexadécimaux. */
export async function empreinteCompte(identifiant: string): Promise<string> {
  const condense = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vitfix-aj:${identifiant}`))
  return enHexadecimal(condense).slice(0, 32)
}

export const nomBaseLocale = (mode: Mode, empreinte: string): string =>
  `${mode === 'reel' ? PREFIXE_BASE_REELLE : PREFIXE_BASE_DEMO}${empreinte}`

/** Fixe la base de la session ; une seule base par chargement de page (un autre nom est refusé : il faut recharger). */
export function fixerBaseActive(base: BaseActive): void {
  if (active && active.nom !== base.nom) throw new Error('Base locale déjà fixée pour cette page : rechargement nécessaire.')
  active = { ...base }
}

export const baseActive = (): BaseActive | null => (active ? { ...active } : null)

export const nomBaseActive = (): string => active?.nom ?? NOM_BASE_SANS_COMPTE
