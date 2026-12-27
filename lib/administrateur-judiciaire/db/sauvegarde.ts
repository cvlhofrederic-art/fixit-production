import { z } from 'zod'
import { baseActive, nomBaseLocale } from '@/lib/administrateur-judiciaire/db/base-active'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import {
  ErreurSauvegarde,
  TAILLE_MAX_FICHIER,
  chiffrerSauvegarde,
  dechiffrerSauvegarde,
  lireEnveloppe,
} from '@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement'
import {
  ErreurSerialisation,
  deserialiserTables,
  empreinteSha256,
  ordreCanonique,
  serialiserTables,
  type TablesSauvegarde,
} from '@/lib/administrateur-judiciaire/domain/sauvegarde/serialisation'
import { MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

/**
 * Export et import complets de la base locale, dans un fichier chiffré (décision du 16/12/2026 du responsable du projet ;
 * note de sécurité du 20/11/2026, point 5 A).
 *
 * Export : mode données réelles seulement ; TOUTES les tables de la base (lues de ajDb.tables, journal d'activité
 * compris) dans un instantané pris en une transaction ; le fichier porte la version du schéma, le mode, l'empreinte du
 * compte et, dans la partie chiffrée, l'empreinte SHA-256 du contenu. Un fichier plus gros que ce que l'import accepte
 * (TAILLE_MAX_FICHIER) n'est pas produit : l'export est refusé, plutôt que de laisser croire à une sauvegarde utilisable.
 *
 * Import : seulement dans une base VIDE, de la même version de schéma, du même compte et du même mode. Tout ou rien : une
 * seule transaction, qui recontrôle que la base est vide, écrit, relit et compare ; au moindre écart, rien n'est écrit.
 * Aucune fonction ne vide ni ne remplace une base de données réelles.
 *
 * Limites voulues, à connaître : le fichier n'est lisible que par ce module (ce n'est pas un outil de restitution à un
 * successeur) ; une montée de version de la base rend les sauvegardes antérieures inutilisables (exporter de nouveau
 * après chaque mise à jour qui change la version) ; la phrase de passe perdue ne se récupère pas.
 *
 * Les empreintes et le chiffrement sont calculés HORS transaction : attendre Web Crypto dans une transaction Dexie la clôt.
 */

export interface SauvegardeExportee {
  nomFichier: string
  /** Texte du fichier (en-tête lisible, contenu chiffré). */
  contenu: string
  /** Nombre de lignes exportées, toutes tables confondues. */
  lignes: number
}

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** vitfix-aj-sauvegarde-AAAA-MM-JJ-HHMM.vitfixaj, à l'heure locale du poste. */
const nomFichierSauvegarde = (d: Date): string =>
  `vitfix-aj-sauvegarde-${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}-${deuxChiffres(d.getHours())}${deuxChiffres(d.getMinutes())}.vitfixaj`

const compterLignes = (tables: TablesSauvegarde): number => Object.values(tables).reduce((total, lignes) => total + lignes.length, 0)

/** Empreinte du compte de la base ouverte ; refus si la base n'est pas celle du compte vérifié au chargement. */
function compteDeLaBase(): string {
  const active = baseActive()
  if (!active || ajDb.name !== nomBaseLocale(MODE_ACTIF, active.empreinte)) throw new ErreurSauvegarde('compte_inconnu')
  return active.empreinte
}

/** Toutes les tables, lues dans la transaction en cours. */
async function lireTables(): Promise<TablesSauvegarde> {
  const contenus = await Promise.all(ajDb.tables.map((table) => table.toArray()))
  return Object.fromEntries(ajDb.tables.map((table, rang) => [table.name, contenus[rang]]))
}

/**
 * Exporte la base réelle du compte dans un fichier chiffré par `phrase`.
 * `options` est réservé aux tests (itérations réduites, horloge, taille maximale) : l'écran n'en passe pas.
 */
export async function exporterBase(
  phrase: string,
  options: { iterations?: number; maintenant?: Date; tailleMaximale?: number } = {},
): Promise<SauvegardeExportee> {
  if (MODE_ACTIF !== 'reel') throw new ErreurSauvegarde('mode_demonstration')
  const compte = compteDeLaBase()
  const tables = await ajDb.transaction('r', ajDb.tables, lireTables)
  let texte: string
  try {
    texte = serialiserTables(tables)
  } catch (erreur) {
    if (erreur instanceof ErreurSerialisation) throw new ErreurSauvegarde('donnee_non_prise_en_charge', erreur.message)
    throw erreur
  }
  const empreinte = await empreinteSha256(texte)
  const maintenant = options.maintenant ?? new Date()
  const contenu = await chiffrerSauvegarde({
    clair: `{"empreinte":"${empreinte}","tables":${texte}}`,
    phrase,
    versionSchema: ajDb.verno,
    mode: 'reel',
    compte,
    creeLe: maintenant.toISOString(),
    iterations: options.iterations,
  })
  if (contenu.length > (options.tailleMaximale ?? TAILLE_MAX_FICHIER)) throw new ErreurSauvegarde('sauvegarde_trop_volumineuse')
  return { nomFichier: nomFichierSauvegarde(maintenant), contenu, lignes: compterLignes(tables) }
}

const schemaContenu = z.strictObject({
  empreinte: z.string().regex(/^[0-9a-f]{64}$/),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
})

/** Contenu déchiffré → tables et texte canonique, après contrôle de la liste des tables et de l'empreinte. */
async function lireContenu(clair: string): Promise<{ tables: TablesSauvegarde; texte: string }> {
  let tables: TablesSauvegarde
  let texte: string
  let empreinte: string
  try {
    const contenu = schemaContenu.parse(JSON.parse(clair))
    empreinte = contenu.empreinte
    tables = deserialiserTables(contenu.tables)
    texte = serialiserTables(tables)
  } catch {
    throw new ErreurSauvegarde('fichier_illisible')
  }
  const attendues = ajDb.tables.map((table) => table.name).sort(ordreCanonique)
  const recues = Object.keys(tables).sort(ordreCanonique)
  if (recues.length !== attendues.length || recues.some((nom, rang) => nom !== attendues[rang])) {
    throw new ErreurSauvegarde('fichier_illisible')
  }
  if ((await empreinteSha256(texte)) !== empreinte) throw new ErreurSauvegarde('fichier_illisible')
  return { tables, texte }
}

const baseEstVide = async (): Promise<boolean> =>
  (await Promise.all(ajDb.tables.map((table) => table.count()))).every((nombre) => nombre === 0)

/**
 * Importe le texte d'un fichier de sauvegarde dans la base, qui doit être vide. L'appelant recharge ensuite la page.
 * `options` est réservé aux tests (fichiers dérivés avec peu d'itérations).
 */
export async function importerBase(
  texteFichier: string,
  phrase: string,
  options: { iterationsMinimales?: number } = {},
): Promise<{ lignes: number }> {
  // 1. Taille et en-tête, sans rien déchiffrer ni demander la phrase.
  const enveloppe = lireEnveloppe(texteFichier, options)
  const { entete } = enveloppe
  if (entete.versionSchema !== ajDb.verno) throw new ErreurSauvegarde('autre_version')
  if (entete.mode !== MODE_ACTIF) throw new ErreurSauvegarde('autre_mode')
  if (MODE_ACTIF !== 'reel') throw new ErreurSauvegarde('mode_demonstration')
  if (entete.compte !== compteDeLaBase()) throw new ErreurSauvegarde('autre_compte')
  if (!(await baseEstVide())) throw new ErreurSauvegarde('base_non_vide')

  // 2. Déchiffrement et contrôles du contenu, hors transaction.
  const { tables, texte } = await lireContenu(await dechiffrerSauvegarde(enveloppe, phrase))

  // 3. Écriture : une seule transaction. Toute erreur levée ici l'annule en entier (aucun import partiel).
  await ajDb.transaction('rw', ajDb.tables, async () => {
    // Un autre onglet a pu écrire depuis le premier contrôle.
    if (!(await baseEstVide())) throw new ErreurSauvegarde('base_non_vide')
    await Promise.all(ajDb.tables.map((table) => table.bulkAdd(tables[table.name])))
    if (serialiserTables(await lireTables()) !== texte) throw new ErreurSauvegarde('fichier_illisible')
  })
  return { lignes: compterLignes(tables) }
}
