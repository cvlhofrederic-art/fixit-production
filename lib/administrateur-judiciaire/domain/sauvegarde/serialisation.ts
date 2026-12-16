/**
 * Sérialisation canonique de la base locale pour la sauvegarde (décision du 16/12/2026 du responsable du projet).
 *
 * Règle des types (vérifiée sur le jeu de démonstration complet : tests/administrateur-judiciaire/sauvegarde-base.test.ts) :
 * - null, booléen, chaîne, nombre fini, tableau et objet simple passent tels quels ;
 * - Date (dates métier de la base), undefined (IndexedDB garde une clé posée à undefined), NaN, ±Infinity et -0, que JSON
 *   ne sait pas écrire, sont remplacés par un marqueur { "$type": … } et rétablis à la lecture ;
 * - tout autre type (Map, Set, Blob, tableau d'octets, fonction, instance de classe…) est REFUSÉ par une erreur qui nomme
 *   la table, la ligne et le champ : rien n'est perdu en silence. Aucune table n'en contient aujourd'hui.
 * Forme canonique : tables triées par nom, lignes triées par leur texte, clés d'objet triées. Deux bases de même contenu
 * donnent donc le même texte, et la même empreinte SHA-256.
 */

export type TablesSauvegarde = Record<string, unknown[]>

export class ErreurSerialisation extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ErreurSerialisation'
  }
}

const CLE_MARQUEUR = '$type'

const estObjetSimple = (valeur: object): boolean => {
  const prototype: unknown = Object.getPrototypeOf(valeur)
  return prototype === Object.prototype || prototype === null
}

/** Marqueur d'un nombre que JSON ne sait pas écrire, ou null pour un nombre ordinaire. */
function marqueurNombre(nombre: number): Record<string, string> | null {
  if (Number.isNaN(nombre)) return { [CLE_MARQUEUR]: 'nan' }
  if (nombre === Number.POSITIVE_INFINITY) return { [CLE_MARQUEUR]: 'infini' }
  if (nombre === Number.NEGATIVE_INFINITY) return { [CLE_MARQUEUR]: '-infini' }
  if (Object.is(nombre, -0)) return { [CLE_MARQUEUR]: '-0' }
  return null
}

/**
 * Ordre des unités de code UTF-16, celui de sort() sans argument : le même sur tous les postes, quelle que soit la
 * langue du navigateur (localeCompare ne le garantit pas). Le texte canonique de la sauvegarde en dépend.
 */
export function ordreCanonique(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

/** Valeur de la base → valeur que JSON sait écrire. `chemin` situe la valeur dans les messages d'erreur. */
function encoder(valeur: unknown, chemin: string): unknown {
  if (valeur === null || typeof valeur === 'boolean' || typeof valeur === 'string') return valeur
  if (valeur === undefined) return { [CLE_MARQUEUR]: 'undefined' }
  if (typeof valeur === 'number') return marqueurNombre(valeur) ?? valeur
  if (valeur instanceof Date) {
    return { [CLE_MARQUEUR]: 'date', v: Number.isNaN(valeur.getTime()) ? null : valeur.toISOString() }
  }
  if (Array.isArray(valeur)) return Array.from(valeur, (element, index) => encoder(element, `${chemin}[${index}]`))
  if (typeof valeur === 'object' && estObjetSimple(valeur)) {
    if (CLE_MARQUEUR in valeur) throw new ErreurSerialisation(`${chemin} : la clé « ${CLE_MARQUEUR} » est réservée à la sauvegarde.`)
    const encode: Record<string, unknown> = {}
    for (const cle of Object.keys(valeur).sort(ordreCanonique)) {
      encode[cle] = encoder((valeur as Record<string, unknown>)[cle], chemin.endsWith(' ') ? `${chemin}${cle}` : `${chemin}.${cle}`)
    }
    return encode
  }
  throw new ErreurSerialisation(`${chemin} : type de donnée non pris en charge par la sauvegarde.`)
}

const MARQUEURS: Record<string, (v: unknown) => unknown> = {
  undefined: () => undefined,
  nan: () => Number.NaN,
  infini: () => Number.POSITIVE_INFINITY,
  '-infini': () => Number.NEGATIVE_INFINITY,
  '-0': () => -0,
  date: (v) => new Date(typeof v === 'string' ? v : Number.NaN),
}

function decoder(valeur: unknown): unknown {
  if (valeur === null || typeof valeur !== 'object') return valeur
  if (Array.isArray(valeur)) return valeur.map(decoder)
  const objet = valeur as Record<string, unknown>
  if (CLE_MARQUEUR in objet) {
    const retablir = MARQUEURS[String(objet[CLE_MARQUEUR])]
    if (!retablir) throw new ErreurSerialisation('Marqueur inconnu dans la sauvegarde.')
    return retablir(objet.v)
  }
  const decode: Record<string, unknown> = {}
  for (const cle of Object.keys(objet)) decode[cle] = decoder(objet[cle])
  return decode
}

/** Ligne située pour un message d'erreur : son identifiant s'il existe, sinon son rang. */
function cheminLigne(table: string, ligne: unknown, rang: number): string {
  const id = typeof ligne === 'object' && ligne !== null ? (ligne as { id?: unknown }).id : undefined
  return `table « ${table} », ligne « ${typeof id === 'string' || typeof id === 'number' ? id : rang} », champ `
}

/** Texte canonique de toutes les tables : { "table": [lignes…], … }. */
export function serialiserTables(tables: TablesSauvegarde): string {
  const parties = Object.keys(tables)
    .sort(ordreCanonique)
    .map((table) => {
      const lignes = tables[table]
        .map((ligne, rang) => {
          const prefixe = cheminLigne(table, ligne, rang)
          if (typeof ligne !== 'object' || ligne === null || Array.isArray(ligne)) {
            throw new ErreurSerialisation(`${prefixe}aucun : une ligne doit être un objet.`)
          }
          const encodee = encoder(ligne, prefixe) as Record<string, unknown>
          return JSON.stringify(encodee)
        })
        .sort(ordreCanonique)
      return `${JSON.stringify(table)}:[${lignes.join(',')}]`
    })
  return `{${parties.join(',')}}`
}

/** Tables relues d'une sauvegarde (objet déjà passé par JSON.parse) : dates et autres valeurs marquées rétablies. */
export function deserialiserTables(contenu: unknown): TablesSauvegarde {
  if (typeof contenu !== 'object' || contenu === null || Array.isArray(contenu)) {
    throw new ErreurSerialisation('Contenu de sauvegarde inattendu.')
  }
  const tables: TablesSauvegarde = {}
  for (const [table, lignes] of Object.entries(contenu)) {
    if (!Array.isArray(lignes)) throw new ErreurSerialisation(`Table « ${table} » : contenu inattendu.`)
    tables[table] = lignes.map(decoder)
  }
  return tables
}

/** Empreinte SHA-256 d'un texte, en hexadécimal (64 caractères). */
export async function empreinteSha256(texte: string): Promise<string> {
  const condense = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte))
  return Array.from(new Uint8Array(condense), (octet) => octet.toString(16).padStart(2, '0')).join('')
}
