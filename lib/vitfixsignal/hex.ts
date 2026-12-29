// ── Vitfix Signal — signatures en hexadécimal et forme d'un identifiant de la base ──────────────────────────────────
//
// Une seule copie (vague de correction du lot 1, 10/12/2026) de ce qu'écrivaient à l'identique les liens de
// désinscription des diffusions (lib/vitfixsignal/diffusion-lien.ts) et la preuve de signalement du constat
// (lib/vitfixsignal/constat-dde/preuve.ts). Module sans aucun import.

/** Identifiant de la base : UUID en minuscules. Classes de longueur fixe : aucun retour arrière possible. */
export const FORMAT_UUID_QR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Octets → hexadécimal minuscule, deux caractères par octet. */
export const enHexQr = (octets: ArrayBuffer): string =>
  Array.from(new Uint8Array(octets), (o) => o.toString(16).padStart(2, '0')).join('')

/** Hexadécimal (longueur paire, déjà contrôlée par l'appelant) → octets. */
export function depuisHexQr(hex: string) {
  const octets = new Uint8Array(hex.length / 2)
  for (let i = 0; i < octets.length; i++) octets[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return octets
}
