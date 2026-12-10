// ── Vitfix Signal — constat Signal'Eau : demande de devis adressée à Vitfix ─────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 7 (décisions du 10/12/2026). Le résident qui vient de signaler une fuite chez
// lui demande, depuis le constat, un devis de réparation de ses dommages. La demande part par e-mail à l'adresse de
// contact de la société Vitfix (lib/vitfixsignal/email-constat.ts), sans compte et sans pièce jointe ; seule la preuve
// de signalement rendue par le dépôt l'ouvre (route POST /api/vitfixsignal/constat/devis).
// Le corps ne porte que les champs ci-dessous : tout autre champ (une réponse de l'autre partie, par exemple) est
// écarté par le schéma et n'atteint jamais l'e-mail. Champs facultatifs vides ou nuls : absents. Caractères invisibles
// (lib/vitfixsignal/regles-saisie.ts) retirés de chaque champ avant ses contrôles : un champ qui n'a qu'eux est vide.
// Module pur, partagé par le navigateur (écran de la demande) et le serveur : bornes et schéma du corps.

import { z } from 'zod'
import { UNE_LIGNE_SANS_CONTROLE_QR, plusieursLignesSansControleQr, retirerInvisiblesQr } from '@/lib/vitfixsignal/regles-saisie'
import { PREUVE_LONGUEUR_MAX } from '@/lib/vitfixsignal/constat-dde/formes'
import { texteSansInvisiblesQr, texteStockableQr } from '@/lib/vitfixsignal/constat-dde/liens'

export const DEVIS_NOM_MAX = 120
export const DEVIS_TELEPHONE_MAX = 30
/** Longueur maximale d'une adresse e-mail (RFC 5321). */
export const DEVIS_EMAIL_MAX = 254
export const DEVIS_ADRESSE_MAX = 300
export const DEVIS_DOMMAGES_MAX = 1000
export const DEVIS_ASSUREUR_MAX = 120
export const DEVIS_CONTRAT_MAX = 60
/** Preuve de signalement : bornée ici ; sa forme et sa signature sont vérifiées par le serveur (403, jamais 400). */

/**
 * Adresse e-mail du résident (schéma Zod `email` : ni espace ni saut de ligne). Seule une adresse qu'il accepte devient
 * l'adresse de réponse de l'e-mail.
 */
export const EMAIL_DEVIS_SCHEMA = z.email().max(DEVIS_EMAIL_MAX)

const uneLigne = (max: number) => texteSansInvisiblesQr(z.string().trim().min(1).max(max)
  .refine((v) => UNE_LIGNE_SANS_CONTROLE_QR.test(v) && texteStockableQr(v), { message: 'une ligne, sans caractère de contrôle' }))

const plusieursLignes = (max: number) => texteSansInvisiblesQr(z.string().trim().min(1).max(max)
  .refine((v) => plusieursLignesSansControleQr(v) && texteStockableQr(v), { message: 'sans caractère de contrôle' }))

/** Champ facultatif : texte vide (espaces et caractères invisibles compris) ou null → absent. */
const absentSiVide = (valeur: unknown): unknown => {
  if (valeur === null) return undefined
  return typeof valeur === 'string' && retirerInvisiblesQr(valeur).trim() === '' ? undefined : valeur
}
const facultatif = <T extends z.ZodType>(schema: T) => z.preprocess(absentSiVide, schema.optional())

/** Demande de devis (POST /api/vitfixsignal/constat/devis). */
export const demandeDevisSchema = z.object({
  preuve: z.string().max(PREUVE_LONGUEUR_MAX),
  nom: uneLigne(DEVIS_NOM_MAX),
  telephone: uneLigne(DEVIS_TELEPHONE_MAX),
  email: facultatif(z.string().trim().pipe(EMAIL_DEVIS_SCHEMA)),
  adresse: plusieursLignes(DEVIS_ADRESSE_MAX),
  dommages: plusieursLignes(DEVIS_DOMMAGES_MAX),
  assureur: facultatif(uneLigne(DEVIS_ASSUREUR_MAX)),
  contrat: facultatif(uneLigne(DEVIS_CONTRAT_MAX)),
})
export type DemandeDevisQr = z.infer<typeof demandeDevisSchema>
