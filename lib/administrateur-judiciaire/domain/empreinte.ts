/**
 * Empreinte d'un contenu figé : un code calculé sur le contenu, qui change si un seul chiffre change. Fonctions pures et
 * synchrones, sans dépendance, utilisables dans le navigateur comme sur le serveur.
 *
 * Décision du 30/11/2026 (questions produit, F97) : l'état trimestriel est figé avec « l'empreinte du contenu (un code
 * calculé sur l'état, qui change si un seul chiffre change) » ; fonds-detenus.figerEtatTrimestriel s'en sert.
 *
 * 🔵 Choix de ce module (aucun texte ne fixe de fonction d'empreinte) : SHA-256 (norme FIPS 180-4) du contenu sérialisé de
 * façon canonique, en UTF-8 ; résultat en hexadécimal, 64 caractères. La sérialisation trie les clés des objets (ordre
 * des unités de code, sans règle de langue), garde l'ordre des listes, ignore les champs non définis et refuse un nombre
 * non fini : deux contenus égaux donnent toujours la même empreinte, quel que soit l'ordre de construction des objets.
 */

const CONSTANTES_SHA256: readonly number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

const VALEURS_INITIALES_SHA256: readonly number[] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]

const TAILLE_BLOC = 64
const DEUX_PUISSANCE_32 = 4_294_967_296

/** Rotation à droite d'un mot de 32 bits. */
const rotation = (mot: number, bits: number): number => (mot >>> bits) | (mot << (32 - bits))

/** Message complété (FIPS 180-4, § 5.1.1) : un bit à 1, des zéros, puis la longueur en bits sur 64 bits. */
function messageComplete(octets: Uint8Array): DataView {
  const taille = (((octets.length + 8) >> 6) + 1) * TAILLE_BLOC
  const complete = new Uint8Array(taille)
  complete.set(octets)
  complete[octets.length] = 0x80
  const vue = new DataView(complete.buffer)
  const bits = octets.length * 8
  vue.setUint32(taille - 8, Math.floor(bits / DEUX_PUISSANCE_32))
  vue.setUint32(taille - 4, bits % DEUX_PUISSANCE_32)
  return vue
}

/** Les 64 mots d'un bloc (FIPS 180-4, § 6.2.2, étape 1). */
function motsDuBloc(vue: DataView, debut: number, mots: Uint32Array): void {
  for (let t = 0; t < 16; t += 1) mots[t] = vue.getUint32(debut + t * 4)
  for (let t = 16; t < 64; t += 1) {
    const s0 = rotation(mots[t - 15], 7) ^ rotation(mots[t - 15], 18) ^ (mots[t - 15] >>> 3)
    const s1 = rotation(mots[t - 2], 17) ^ rotation(mots[t - 2], 19) ^ (mots[t - 2] >>> 10)
    mots[t] = mots[t - 16] + s0 + mots[t - 7] + s1
  }
}

/** Compression d'un bloc dans l'état (FIPS 180-4, § 6.2.2, étapes 2 à 4). */
function compresser(etat: Uint32Array, mots: Uint32Array): void {
  let [a, b, c, d, e, f, g, h] = etat
  for (let t = 0; t < 64; t += 1) {
    const s1 = rotation(e, 6) ^ rotation(e, 11) ^ rotation(e, 25)
    const choix = (e & f) ^ (~e & g)
    const t1 = (h + s1 + choix + CONSTANTES_SHA256[t] + mots[t]) >>> 0
    const s0 = rotation(a, 2) ^ rotation(a, 13) ^ rotation(a, 22)
    const majorite = (a & b) ^ (a & c) ^ (b & c)
    const t2 = (s0 + majorite) >>> 0
    h = g
    g = f
    f = e
    e = (d + t1) >>> 0
    d = c
    c = b
    b = a
    a = (t1 + t2) >>> 0
  }
  const sortie = [a, b, c, d, e, f, g, h]
  for (let i = 0; i < 8; i += 1) etat[i] += sortie[i]
}

/** SHA-256 d'un texte (UTF-8), en hexadécimal : 64 caractères. */
export function sha256Hex(texte: string): string {
  const vue = messageComplete(new TextEncoder().encode(texte))
  const etat = Uint32Array.from(VALEURS_INITIALES_SHA256)
  const mots = new Uint32Array(64)
  for (let debut = 0; debut < vue.byteLength; debut += TAILLE_BLOC) {
    motsDuBloc(vue, debut, mots)
    compresser(etat, mots)
  }
  return Array.from(etat, (mot) => mot.toString(16).padStart(8, '0')).join('')
}

/** Ordre des unités de code : le même sur tout poste, sans règle de langue. */
const comparerCles = (a: string, b: string): number => {
  if (a < b) return -1
  return a > b ? 1 : 0
}

/**
 * Sérialisation canonique d'un contenu fait de valeurs simples, de listes et d'objets : clés triées, ordre des listes
 * gardé, champs non définis ignorés. Refuse un nombre non fini (il ne se sérialise pas).
 */
export function serialisationCanonique(valeur: unknown): string {
  if (typeof valeur === 'number' && !Number.isFinite(valeur)) throw new Error(`Empreinte impossible : nombre non fini (${valeur}).`)
  if (valeur === null || typeof valeur !== 'object') return JSON.stringify(valeur) ?? 'null'
  if (Array.isArray(valeur)) return `[${valeur.map(serialisationCanonique).join(',')}]`
  const objet = valeur as Record<string, unknown>
  const cles = Object.keys(objet)
    .filter((cle) => objet[cle] !== undefined)
    .sort(comparerCles)
  return `{${cles.map((cle) => `${JSON.stringify(cle)}:${serialisationCanonique(objet[cle])}`).join(',')}}`
}

/** Empreinte d'un contenu : SHA-256 de sa sérialisation canonique. */
export const empreinteDuContenu = (contenu: unknown): string => sha256Hex(serialisationCanonique(contenu))
