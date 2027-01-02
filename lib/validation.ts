// ── Zod validation schemas for API routes ────────────────────────────────────
// Centralized input validation — replaces manual regex checks
import { z } from 'zod'
import { TRACKING_TOKEN_PATTERN } from './security/tracking-token'
import { FILTRE_SANS_BUREAU_QR, NOM_BUREAU_MAX_QR, contientControleQr } from './vitfixsignal/bureaux'
import {
  FORMAT_IDENTIFIANT_CABINET_QR, LONGUEUR_MAX_IDENTIFIANT_CABINET_QR, LONGUEUR_MIN_IDENTIFIANT_CABINET_QR, validerIdentifiantCabinetQr,
} from './vitfixsignal/chemin-cabinet'
import { batimentDeLaListeQr } from './vitfixsignal/batiments'
import {
  COMMENTAIRE_CLOTURE_MAX_QR, estStatutClotureQr, longueurCommentaireClotureQr, nettoyerCommentaireClotureQr,
} from './vitfixsignal/cloture'
import { validerDomaineCabinetQr } from './vitfixsignal/gestionnaires'
import { LOGO_BASE64_MAX_QR, LOGO_OCTETS_MIN_QR } from './vitfixsignal/logo'
import { ADRESSE_CONSTAT_DDE_MAX, adresseConstatDdeValideQr } from './vitfixsignal/constat-dde/reglage'
import { normaliserCouleurQr } from './vitfixsignal/constat-dde/couleurs'
import { ACTIONS_JOURNAL_QR, ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR } from './vitfixsignal/types'
import { DELAI_VISITE_MAX, UNITES_DELAI_VISITE, estDateIsoValide as estDateCalendaire, estPrixVisiteValide } from './conditions-intervention'
import { motDePasseConforme } from './auth/lien-email'
import { estMarqueReservee } from './syndic/ordres-module-judiciaire'

// ── Email strict : exige un TLD valide (rejette test@localhost, user@192.168.1.1) ──
// Zod .email() accepte des formats comme test@localhost → on ajoute un .refine()
export const strictEmail = z.string().email().refine(
  (val) => /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(val),
  { message: 'Email invalide : un domaine avec TLD est requis (ex: nom@example.com)' }
)

// ── Booking schemas ──────────────────────────────────────────────────────────
export const createBookingSchema = z.object({
  artisan_id: z.string().uuid('Identifiant artisan invalide'),
  service_id: z.string().uuid('Identifiant service invalide').optional(),
  booking_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Veuillez sélectionner une date valide'),
  booking_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Veuillez sélectionner une heure valide'),
  duration_minutes: z.number().int().min(15).max(480).default(60),
  address: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
  // Estimation calculée par la fiche : une grande surface dépasse vite 100 000 €.
  price_ht: z.number().min(0).max(10_000_000).optional(),
  price_ttc: z.number().min(0).max(10_000_000).optional(),
  status: z.enum(['pending', 'confirmed', 'cancelled', 'completed']).default('pending'),
})

// ── Artisan settings schema ──────────────────────────────────────────────────
export const artisanSettingsSchema = z.object({
  auto_reply_message: z.string().max(1000).optional(),
  auto_block_duration: z.number().int().min(0).max(480).optional(),
  bio: z.string().max(5000).optional(),
  company_name: z.string().max(200).optional(),
  phone: z.string().max(20).optional(),
  city: z.string().max(100).optional(),
})

// ── Service schema ───────────────────────────────────────────────────────────
export const serviceSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  duration_minutes: z.number().int().min(15).max(480).default(60),
  price_ht: z.number().min(0).max(100000),
  price_ttc: z.number().min(0).max(100000),
  active: z.boolean().default(true),
})

// ── Availability schema ──────────────────────────────────────────────────────
export const availabilitySchema = z.object({
  day_of_week: z.number().int().min(0).max(6),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de début invalide (HH:MM)'),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de fin invalide (HH:MM)'),
  is_available: z.boolean(),
})

export const availabilityToggleSchema = z.object({
  artisan_id: z.string().uuid(),
  day_of_week: z.number().int().min(0).max(6),
  // slot_type optionnel pour back-compat (clients n'envoyant rien → 'rdv')
  slot_type: z.enum(['rdv', 'visite']).optional(),
  // Optionnels : permettent un POST idempotent (état explicite plutôt que toggle)
  is_available: z.boolean().optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de début invalide (HH:MM)').optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, 'Heure de fin invalide (HH:MM)').optional(),
  // Créneau par défaut : à créer seulement si le pro n'en a pas pour ce jour, jamais par-dessus le sien
  si_absent: z.boolean().optional(),
})

export const availabilityUpdateSchema = z.object({
  availability_id: z.string().uuid(),
  field: z.enum(['start_time', 'end_time']),
  value: z.string().regex(/^\d{2}:\d{2}$/, 'Format: HH:MM'),
})

// ── Message schema ───────────────────────────────────────────────────────────
export const messageSchema = z.object({
  booking_id: z.string().uuid(),
  content: z.string().min(1).max(5000),
})

// ── Comptable AI schema ──────────────────────────────────────────────────────
export const comptableAiSchema = z.object({
  message: z.string().min(1).max(5000),
  artisan_id: z.string().uuid(),
  context: z.record(z.string(), z.unknown()).optional(),
})

// ── Fixy AI schema ───────────────────────────────────────────────────────────
export const fixyAiSchema = z.object({
  message: z.string().min(1).max(5000),
  artisan_id: z.string().uuid(),
  context: z.record(z.string(), z.unknown()).optional(),
  conversation_history: z.array(z.object({
    // SÉCURITÉ : 'system' interdit — le system prompt vit côté serveur
    role: z.enum(['user', 'assistant']),
    content: z.string(),
  })).max(20).optional(),
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
})

// ── SIRET schema ─────────────────────────────────────────────────────────────
export const siretSchema = z.string().regex(/^\d{14}$/, 'Le SIRET doit contenir 14 chiffres')

/**
 * Validation SIRET avec checksum Luhn (modulo 10).
 *
 * Format INSEE : 14 chiffres = SIREN (9) + NIC (5).
 * Algorithme Luhn : on parcourt les chiffres de DROITE à gauche, le premier
 * (rightmost) n'est PAS doublé, le deuxième l'est, etc. Si produit ≥ 10,
 * soustraire 9. Somme mod 10 doit être 0.
 *
 * Cas particulier La Poste (SIREN 356 000 000) : exception au Luhn — somme
 * des 14 chiffres doit être divisible par 5 (pas 10). Géré séparément.
 *
 * Utilisé pour valider l'auto-détection clientType=professionnel (sinon un
 * fake "12345678901234" forçait pro et désactivait la rétractation 14 jours
 * art. L.221-18 C. conso., régression légale pour le client final).
 */
export function isValidSiret(siret: string): boolean {
  const cleaned = (siret || '').replace(/\s/g, '')
  if (!/^\d{14}$/.test(cleaned)) return false
  // Cas particulier La Poste (SIREN 356 000 000)
  if (cleaned.startsWith('356000000')) {
    let s = 0
    for (let i = 0; i < 14; i++) s += parseInt(cleaned[i]!, 10)
    return s % 5 === 0
  }
  // Luhn standard — parcours de DROITE à gauche
  let sum = 0
  for (let i = 0; i < 14; i++) {
    // posFromRight : 0 = rightmost. Position 1, 3, 5... doublées.
    const posFromRight = 13 - i
    let digit = parseInt(cleaned[i]!, 10)
    if (posFromRight % 2 === 1) {
      digit *= 2
      if (digit >= 10) digit -= 9
    }
    sum += digit
  }
  return sum % 10 === 0
}

// ── NIF (Portugal) schema ───────────────────────────────────────────────────
export const verifyNifSchema = z.string().regex(/^\d{9}$/, 'O NIF deve conter exatamente 9 dígitos')

/**
 * Validates a Portuguese NIF (Número de Identificação Fiscal) using the mod 11 check digit algorithm.
 * - Multiply each of the first 8 digits by weights [9,8,7,6,5,4,3,2]
 * - Sum the products
 * - Remainder = 11 - (sum % 11)
 * - If remainder >= 10, check digit = 0
 * - Check digit must match the 9th digit
 */
export function isValidNif(nif: string): boolean {
  if (!/^\d{9}$/.test(nif)) return false

  const weights = [9, 8, 7, 6, 5, 4, 3, 2]
  let sum = 0
  for (let i = 0; i < 8; i++) {
    sum += parseInt(nif[i]) * weights[i]
  }

  let remainder = 11 - (sum % 11)
  if (remainder >= 10) remainder = 0

  return remainder === parseInt(nif[8])
}

// ── Signalement schema ───────────────────────────────────────────────────────
export const signalementSchema = z.object({
  type: z.string().min(1).max(100),
  description: z.string().min(10).max(5000),
  immeuble_id: z.string().uuid().optional(),
  demandeur_email: z.string().email().optional(),
  demandeur_nom: z.string().max(200).optional(),
  photos: z.array(z.string().url()).max(5).optional(),
})

// ── Pro Messagerie schema ────────────────────────────────────────────────────
// Date calendaire réelle au format AAAA-MM-JJ (refuse 2026-02-30).
const estDateIsoValide = (v: string): boolean => {
  const d = new Date(`${v}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

// Document envoyé par le prestataire au donneur d'ordre (metadata.document d'un message
// 'text') — cf. lib/messagerie-pro.ts. Montant TTC obligatoire pour un devis ou une
// facture, absent d'un rapport d'intervention.
export const documentMessageProSchema = z.object({
  type: z.enum(['devis', 'rapport', 'facture']),
  reference: z.string().trim().min(1, 'Référence requise').max(60),
  montant_ttc: z.number().min(0, 'Le montant TTC doit être positif ou nul').max(100_000_000).optional(),
  description: z.string().trim().min(1, 'Description requise').max(4000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').refine(estDateIsoValide, 'Date invalide'),
}).strict().superRefine((doc, ctx) => {
  if (doc.type !== 'rapport' && doc.montant_ttc === undefined) {
    ctx.addIssue({ code: 'custom', path: ['montant_ttc'], message: 'Montant TTC requis pour un devis ou une facture' })
  }
  if (doc.type === 'rapport' && doc.montant_ttc !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['montant_ttc'], message: "Pas de montant sur un rapport d'intervention" })
  }
})

// POST /api/pro/messagerie — message écrit par le PRESTATAIRE. Les ordres de mission et
// les messages système sont écrits côté serveur (assign-mission, PATCH), jamais par ce
// POST ; metadata.cote est forcé à 'artisan' par la route.
export const proMessagerieSchema = z.object({
  artisan_user_id: z.string().uuid('artisan_user_id doit \u00eatre un UUID valide'),
  contact_id: z.string().uuid('contact_id doit \u00eatre un UUID valide'),
  contact_type: z.enum(['particulier', 'pro']).optional().default('particulier'),
  contact_name: z.string().max(200).optional(),
  content: z.string().max(5000).optional(),
  type: z.enum(['text', 'photo', 'voice']).optional().default('text'),
  sender_id: z.string().uuid().optional(),
  metadata: z.object({
    cote: z.literal('artisan').optional(),
    document: documentMessageProSchema.optional(),
    url: z.string().url().max(2048).optional(),
  }).strict().optional(),
}).superRefine((body, ctx) => {
  if (!body.metadata?.document) return
  if (body.type !== 'text') {
    ctx.addIssue({ code: 'custom', path: ['type'], message: 'Un document est un message de type text' })
  }
  if (body.contact_type !== 'pro') {
    ctx.addIssue({ code: 'custom', path: ['contact_type'], message: 'Documents réservés aux conversations Pro' })
  }
})

// PATCH /api/pro/messagerie — le prestataire fait avancer un ordre de mission.
// artisan_name / arrival_time / duration_hours sont assainis par la route (valeur
// inexploitable ignorée, comportement historique).
export const proMessagerieActionSchema = z.object({
  message_id: z.string().uuid('message_id doit être un UUID valide'),
  action: z.enum(['accepte', 'refuse', 'en_cours', 'termine']),
  artisan_user_id: z.string().uuid().optional(),
  artisan_name: z.string().optional(),
  arrival_time: z.string().optional(),
  duration_hours: z.union([z.string(), z.number()]).optional(),
})

// ── Syndic Artisan creation schema ───────────────────────────────────────────
export const syndicArtisanSchema = z.object({
  email: strictEmail,
  nom: z.string().min(1, 'Nom requis').max(200),
  prenom: z.string().max(200).optional(),
  telephone: z.string().max(20).optional(),
  metier: z.string().max(100).optional(),
  siret: z.string().max(20).optional(),
  action: z.enum(['create', 'link']).optional(),
})

// ── Syndic Signalement message schema ────────────────────────────────────────
export const syndicSignalementMessageSchema = z.object({
  signalementId: z.string().uuid('signalementId doit \u00eatre un UUID valide'),
  auteur: z.string().max(200).optional(),
  role: z.enum(['gestionnaire', 'technicien', 'coproprio', 'syndic']).optional(),
  texte: z.string().min(1, 'Texte requis').max(5000),
})

// ── Assign Mission schema ────────────────────────────────────────────────────
// Note : le client envoie artisan_email='' et artisan_user_id=null quand non renseignés
// → on transforme les valeurs vides/null en undefined pour que .optional() fonctionne
export const assignMissionSchema = z.object({
  artisan_email: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().email().optional()),
  artisan_user_id: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().uuid().optional()),
  artisan_name: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().max(200).optional()),
  description: z.string().min(1, 'Description requise').max(5000),
  type_travaux: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().max(200).optional()),
  date_intervention: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').optional()),
  immeuble: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().max(500).optional()),
  priorite: z.preprocess(v => (v === '' || v === null ? undefined : v), z.enum(['basse', 'normale', 'haute', 'urgente']).optional().default('normale')),
  notes: z.preprocess(v => (v === '' || v === null ? undefined : v), z.string().max(2000).optional()),
})

// ── Syndic Canal Interne schema ──────────────────────────────────────────────
export const canalInterneSchema = z.object({
  texte: z.string().min(1, 'Texte requis').max(5000),
  auteur: z.string().max(200).optional(),
  auteurRole: z.string().max(100).optional(),
  sujet: z.string().max(200).optional(),
})

// ── Syndic — circuit demande copropriétaire → prestataire ────────────────────
// POST /api/syndic/demandes/valider : confier un signalement à un prestataire du cabinet.
// Identifiants en z.guid() (format 8-4-4-4-12 sans contrôle de version : ids de seed acceptés).
const videVersIndefini = (v: unknown) => (v === '' || v === null ? undefined : v)
export const syndicDemandeValiderSchema = z.object({
  signalement_id: z.guid('signalement_id invalide'),
  syndic_artisan_id: z.guid('syndic_artisan_id invalide'),
  date_intervention: z.preprocess(videVersIndefini, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').optional()),
  note: z.preprocess(videVersIndefini, z.string().trim().max(2000).optional()),
})

// POST /api/syndic/canal-pro : réponse du syndic dans une conversation prestataire.
export const syndicCanalProMessageSchema = z.object({
  conversation_id: z.guid('conversation_id invalide'),
  content: z.string().trim().min(1, 'Message requis').max(5000),
})

// POST /api/administrateur-judiciaire/ordres-prestataire : ordre de service de l'Administrateur judiciaire
// envoyé à un prestataire Vitfix du cabinet (« envoyer »), puis réponse dans le fil de cet ordre (« repondre »).
const texteFacultatif = (max: number) => z.preprocess(videVersIndefini, z.string().trim().max(max).optional())
export const ajOrdrePrestataireSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('envoyer'),
    syndic_artisan_id: z.guid('syndic_artisan_id invalide'),
    copropriete: z.string().trim().min(1, 'Copropriété requise').max(200),
    adresse: texteFacultatif(300),
    objet: z.string().trim().min(1, 'Objet requis').max(200),
    description: texteFacultatif(2000),
    localisation: texteFacultatif(200),
    urgence: z.enum(['normale', 'prioritaire', 'urgence']),
    date_intervention: z.preprocess(videVersIndefini, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').optional()),
    note: texteFacultatif(2000),
    reference_aj: texteFacultatif(50),
  }),
  z.object({
    action: z.literal('repondre'),
    mission_id: z.guid('mission_id invalide'),
    content: z.string().trim().min(1, 'Message requis').max(5000),
  }),
])

// ── Syndic Messages schema ───────────────────────────────────────────────────
export const syndicMessageSchema = z.object({
  content: z.string().min(1, 'Message requis').max(5000),
  artisan_user_id: z.string().uuid().optional(),
  cabinet_id: z.string().uuid().optional(),
  mission_id: z.string().uuid().optional().nullable(),
  type: z.enum(['text', 'rapport', 'proof_of_work', 'devis']).optional().default('text'),
})

// ── Syndic Planning Events schema ────────────────────────────────────────────
export const planningEventSchema = z.object({
  titre: z.string().min(1, 'Titre requis').max(200),
  type: z.string().max(50).optional().default('autre'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Veuillez sélectionner une date valide'),
  heure: z.string().regex(/^\d{2}:\d{2}$/, 'Veuillez sélectionner une heure valide').optional().default('09:00'),
  dureeMin: z.number().int().min(5).max(1440).optional().default(60),
  assigneA: z.string().max(200).optional(),
  assigneRole: z.string().max(100).optional(),
  description: z.string().max(2000).optional(),
  creePar: z.string().max(200).optional(),
  statut: z.string().max(50).optional().default('planifie'),
})

// ── Booking Messages schema ──────────────────────────────────────────────────
export const bookingMessageSchema = z.object({
  booking_id: z.string().uuid('booking_id doit \u00eatre un UUID valide'),
  content: z.string().max(2000).optional(),
  type: z.enum(['text', 'photo', 'voice', 'devis_sent', 'devis_signed']).optional(),
  attachment_url: z.string().url().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

// ── Coproprietaire Signalement schema ────────────────────────────────────────
export const coproSignalementSchema = z.object({
  description: z.string().min(10, 'Description requise (minimum 10 caract\u00e8res)').max(5000),
  demandeurNom: z.string().min(2, 'Nom du demandeur requis').max(200).optional(),
  nom: z.string().min(2).max(200).optional(),
  immeuble: z.string().max(500).optional(),
  immeubleNom: z.string().max(500).optional(),
  cabinetId: z.string().uuid().optional().nullable(),
  demandeurRole: z.enum(['coproprio', 'locataire', 'technicien']).optional(),
  role: z.enum(['coproprio', 'locataire', 'technicien']).optional(),
  demandeurEmail: strictEmail.optional(),
  email: strictEmail.optional(),
  demandeurTelephone: z.string().max(30).optional(),
  telephone: z.string().max(30).optional(),
  typeIntervention: z.string().max(100).optional(),
  type: z.string().max(100).optional(),
  priorite: z.enum(['urgente', 'normale', 'planifiee']).optional(),
  batiment: z.string().max(100).optional(),
  etage: z.string().max(20).optional(),
  numLot: z.string().max(20).optional(),
  estPartieCommune: z.boolean().optional(),
  zoneSignalee: z.string().max(200).optional(),
  // Fiche affichée d'un compte rattaché (plusieurs lots) ; ignoré sans jeton.
  lot: z.string().uuid().optional(),
})

// ── Vitfix Signal (signalements déposés par QR code) ───────────────────────
// Dépôt public : la copropriété est désignée par le jeton du QR code ; tous les champs du déclarant sont
// obligatoires, bâtiment compris depuis le 06/11/2026 ; pour les parties communes, la zone l'est aussi. La qualité
// (propriétaire / locataire) n'est plus demandée depuis le 04/12/2026. Mêmes bornes et mêmes règles que
// lib/vitfixsignal/formulaire.ts.
export const jetonQrSchema = z.string().regex(/^[0-9a-f]{32}$/, 'Jeton de QR code invalide')

export const signalementQrSchema = z.object({
  jeton: jetonQrSchema,
  prenom: z.string().trim().min(1, 'Prénom requis').max(100),
  nom: z.string().trim().min(1, 'Nom requis').max(100),
  telephone: z.string().trim().min(6, 'Téléphone requis').max(30)
    .regex(/^\+?[0-9 .()\-]+$/, 'Téléphone invalide')
    .refine((v) => (v.match(/\d/g) ?? []).length >= 6, 'Téléphone invalide'),
  email: strictEmail,
  batiment: z.string().trim().min(1, 'Bâtiment requis').max(50),
  etage: z.string().trim().min(1, 'Étage requis').max(20),
  numLot: z.string().trim().min(1, 'Numéro de lot requis').max(20),
  // Question « Vous êtes » retirée du formulaire (décision du 04/12/2026) : facultative ; une valeur envoyée par une page
  // ouverte avant la mise en ligne reste acceptée et enregistrée.
  qualiteDeclarant: z.enum(['proprietaire', 'locataire'], 'Qualité invalide (propriétaire ou locataire)').optional(),
  estPartieCommune: z.boolean(),
  zoneSignalee: z.string().trim().max(200).optional().default(''),
  typeIntervention: z.string().trim().min(1, 'Type de problème requis').max(100),
  description: z.string().trim().min(10, 'Description requise (minimum 10 caractères)').max(5000),
  priorite: z.enum(['urgente', 'normale', 'planifiee']),
  langue: z.enum(['fr', 'pt']).optional().default('fr'),
  // Adresse proposée d'après la position (texte seul, jamais les coordonnées) ; ignorée si la copropriété a une adresse.
  adresseProposee: z.string().trim().max(300).optional().default(''),
  // Numéro du signalement désigné comme « le même problème » ; le serveur le cherche parmi les semblables de la copropriété.
  signalementLieNumero: z.union([z.literal(''), z.string().regex(/^[0-9A-F]{8}$/, 'Numéro de signalement invalide')]).optional().default(''),
}).refine((d) => !d.estPartieCommune || d.zoneSignalee !== '', { path: ['zoneSignalee'], message: 'Zone requise pour les parties communes' })

// Bâtiment d'un dépôt public quand le cabinet a saisi les bâtiments de la copropriété (demande du 17/11/2026) :
// appliqué par la route APRÈS signalementQrSchema, avec la liste lue en base (batimentsProposesQr) quand elle n'est pas
// vide. Accepté sans tenir compte de la casse ni des espaces en trop, rendu sous le nom saisi par le cabinet ; absent de
// la liste : refusé (message sans la liste). Copropriété sans bâtiment : ce contrôle n'est pas appliqué.
export const batimentListeQrSchema = (batiments: readonly string[]) => z.string().transform((saisie, ctx) => {
  const nom = batimentDeLaListeQr(saisie, batiments)
  if (nom === null) {
    ctx.addIssue({ code: 'custom', message: 'Bâtiment absent de la liste de la copropriété' })
    return z.NEVER
  }
  return nom
})

// Adresse proposée d'après la position du navigateur (copropriété sans adresse). Zod 4 refuse NaN et l'infini.
export const adresseQrSchema = z.object({
  jeton: jetonQrSchema,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

// Signalements déjà faits au même endroit (paramètres de GET /api/vitfixsignal/similaires).
export const semblablesQrQuerySchema = z.object({
  jeton: jetonQrSchema,
  batiment: z.string().trim().min(1, 'Bâtiment requis').max(50),
  zone: z.string().trim().min(1, 'Zone requise').max(200),
  langue: z.enum(['fr', 'pt']).optional().default('fr'),
})

// ── Vitfix Signal : administration (super admin ; gestionnaires en PR 2) ─────
// Demandes du 10/11/2026 (cabinets clients, gestionnaires, chemin vitfix.io/<identifiant>/…). Tous les corps
// écrits sont STRICTS (z.strictObject : une clé inconnue est refusée, l'auteur vient toujours de la session). Les corps
// actuels des écrans restent acceptés (creerCoproprieteQr, modifierCoproprieteQr, changerStatutSignalementQr) : on
// n'ajoute que des clés facultatives. Les schémas publics ci-dessus (dépôt, adresse, semblables) ne changent pas.
const STATUTS_SIGNALEMENT_QR_ZOD = ['en_attente', 'acceptee', 'en_cours', 'terminee', 'annulee'] as const
const nomCoproQr = z.string().trim().min(1, 'Nom requis').max(200)
const codePostalQr = z.string().trim().regex(/^(\d{5}|\d{4}-\d{3})?$/, 'Code postal : 5 chiffres')
const immatriculationQr = z.string().transform((v) => v.toUpperCase().replace(/[\s.-]/g, ''))
  .pipe(z.string().regex(/^[A-Z0-9]{0,20}$/, 'N° d’immatriculation invalide'))
const referenceCabinetQr = z.string().trim().max(50)
const batimentsQr = z.array(z.string().trim().min(1).max(50)).max(50)
const emailsQr = z.array(strictEmail).max(10)

const ficheCoproQr = {
  nom: nomCoproQr,
  adresse: z.string().trim().max(300).optional().default(''),
  codePostal: codePostalQr.optional().default(''),
  ville: z.string().trim().max(100).optional().default(''),
  immatriculation: immatriculationQr.optional().default(''),
  referenceCabinet: referenceCabinetQr.optional().default(''),
  batiments: batimentsQr.optional().default([]),
  emailsDestinataires: emailsQr.optional().default([]),
}

/** Identifiant du chemin public d'un cabinet (vitfix.io/<identifiant>/…) : rogné, minuscules, format, noms réservés. */
export const identifiantCabinetQrSchema = z.string().trim().toLowerCase().superRefine((valeur, ctx) => {
  const v = validerIdentifiantCabinetQr(valeur)
  if (!v.ok) {
    ctx.addIssue({
      code: 'custom',
      message: v.raison === 'reserve'
        ? 'Identifiant réservé'
        : 'Identifiant : 3 à 40 caractères, minuscules, chiffres et tirets simples, commençant par une lettre',
    })
  }
})

/**
 * Identifiant lu dans le chemin d'une page publique (lien de confirmation) : format seul. Un nom réservé APRÈS la
 * création d'un cabinet ne doit pas rendre ses liens déjà envoyés invalides ; le cabinet est relu en base.
 */
const identifiantCheminQrSchema = z.string().trim().toLowerCase().refine(
  (v) => v.length >= LONGUEUR_MIN_IDENTIFIANT_CABINET_QR && v.length <= LONGUEUR_MAX_IDENTIFIANT_CABINET_QR && FORMAT_IDENTIFIANT_CABINET_QR.test(v),
  'Identifiant invalide',
)

export const langueCabinetQrSchema = z.enum(['fr', 'pt'])

/** Domaine e-mail d'un cabinet : rogné, minuscules, format du CHECK SQL, jamais une messagerie publique. */
export const domaineQrSchema = z.string().trim().toLowerCase().superRefine((valeur, ctx) => {
  const v = validerDomaineCabinetQr(valeur)
  if (!v.ok) {
    ctx.addIssue({
      code: 'custom',
      message: v.raison === 'public' ? 'Messagerie publique : ce n’est pas le domaine d’un cabinet' : 'Domaine invalide (exemple : cabinet.fr)',
    })
  }
})

// P1-R3. Compatible avec l'appel actuel { nom, adresse, emailsDestinataires } (sans operationId : la route en tire un,
// sans idempotence, tant que l'écran ne le fournit pas). cabinetId absent : copropriété sans cabinet. bureauId
// (bureaux, 19/11/2026) : facultatif, un bureau du cabinet, posé juste après la création.
export const coproprieteQrSchema = z.strictObject({
  operationId: z.uuid().optional(),
  ...ficheCoproQr,
  cabinetId: z.uuid().optional(),
  bureauId: z.uuid().optional(),
  gestionnaireIds: z.array(z.uuid()).max(100).optional().default([]),
  attribueeATous: z.boolean().optional().default(false),
  forcerDoublon: z.boolean().optional().default(false),            // « Ce n'est pas un doublon » (super admin)
  confirmerDoublonProbable: z.boolean().optional().default(false),
  confirmerHorsDomaine: z.boolean().optional().default(false),     // destinataire saisi hors des domaines (RG-02)
})

// P1-R4 : tous facultatifs, au moins un autre qu'un drapeau de confirmation. cabinetId refusé (rattachement par
// POST /cabinets/[id]/rattachement seulement, définitif).
const DRAPEAUX_CONFIRMATION_QR: readonly string[] = ['forcerDoublon', 'confirmerDoublonProbable', 'confirmerHorsDomaine']
export const modificationCoproprieteQrSchema = z.strictObject({
  nom: nomCoproQr.optional(),
  adresse: z.string().trim().max(300).optional(),
  codePostal: codePostalQr.optional(),
  ville: z.string().trim().max(100).optional(),
  immatriculation: immatriculationQr.optional(),
  referenceCabinet: referenceCabinetQr.optional(),
  batiments: batimentsQr.optional(),
  emailsDestinataires: emailsQr.optional(),
  actif: z.boolean().optional(),
  // Tire un nouveau jeton : l'ancien QR code ne répond plus.
  regenererJeton: z.literal(true).optional(),
  attribueeATous: z.boolean().optional(),
  // Décision H7 (PR 3) : fin de mission prévue (AAAA-MM-JJ, heure de Paris) ; à partir de ce jour, plus aucune
  // diffusion ; null l'efface. Super admin seulement (comme l'activation, elle coupe la diffusion).
  diffusionFinGestionLe: z.iso.date().nullable().optional(),
  // Bureaux (19/11/2026) : bureau de la copropriété, dans son cabinet ; null le retire (bureau facultatif).
  bureauId: z.uuid().nullable().optional(),
  forcerDoublon: z.boolean().optional(),
  confirmerDoublonProbable: z.boolean().optional(),
  confirmerHorsDomaine: z.boolean().optional(),
}).refine((m) => Object.keys(m).some((k) => !DRAPEAUX_CONFIRMATION_QR.includes(k)), 'Rien à modifier')

// PR 2 (SPEC § 2.5, RG-20, RG-21) : corps d'un GESTIONNAIRE connecté. Ni cabinet, ni gestionnaires, ni « à tous », ni
// forçage, ni confirmation hors domaine, ni activation, ni jeton : une clé inconnue → 400 (le cabinet, la fiche et
// l'auteur viennent de la session, jamais du corps). Nom, adresse, code postal et ville obligatoires (comparés pour les
// doublons) et jamais vidés ; operationId obligatoire à la création (double clic sans effet).
const champObligatoireQr = (max: number, message: string) => z.string().trim().min(1, message).max(max)
const adresseObligatoireQr = champObligatoireQr(300, 'Adresse requise')
const codePostalObligatoireQr = codePostalQr.refine((v) => v !== '', 'Code postal requis')
const villeObligatoireQr = champObligatoireQr(100, 'Ville requise')

export const coproprieteGestionnaireQrSchema = z.strictObject({
  operationId: z.uuid(),
  nom: nomCoproQr,
  adresse: adresseObligatoireQr,
  codePostal: codePostalObligatoireQr,
  ville: villeObligatoireQr,
  immatriculation: immatriculationQr.optional().default(''),
  referenceCabinet: referenceCabinetQr.optional().default(''),
  batiments: batimentsQr.optional().default([]),
  emailsDestinataires: emailsQr.optional().default([]),
  confirmerDoublonProbable: z.boolean().optional().default(false),
})

export const modificationCoproprieteGestionnaireQrSchema = z.strictObject({
  nom: nomCoproQr.optional(),
  adresse: adresseObligatoireQr.optional(),
  codePostal: codePostalObligatoireQr.optional(),
  ville: villeObligatoireQr.optional(),
  immatriculation: immatriculationQr.optional(),
  referenceCabinet: referenceCabinetQr.optional(),
  batiments: batimentsQr.optional(),
  emailsDestinataires: emailsQr.optional(),
  confirmerDoublonProbable: z.boolean().optional(),
}).refine((m) => Object.keys(m).some((k) => k !== 'confirmerDoublonProbable'), 'Rien à modifier')

export const suppressionCoproprieteQrSchema = z.strictObject({ nomConfirmation: z.string().trim().min(1).max(200) })

export const attributionsCoproprieteQrSchema = z.strictObject({
  gestionnaireIds: z.array(z.uuid()).max(100),
  attribueeATous: z.boolean().optional(),
})

// P1-R7 : { statut } seul (appel actuel) ; statutAttendu facultatif (contrôle de concurrence, 409 conflit_statut).
// Clôture (décision du 07/12/2026) : prevenirDeclarant (e-mail au déclarant ; absent = faux, les appels d'avant
// n'envoient rien) et commentaire (texte simple nettoyé, 1 000 caractères au plus, jamais coupé).
// Les deux ne valent qu'à la clôture (terminee, annulee) ; un commentaire n'existe que pour être envoyé : sans
// prevenirDeclarant vrai, il est refusé (ce qui est enregistré est toujours ce qui a été adressé au déclarant).
export const statutSignalementQrSchema = z.strictObject({
  statut: z.enum(STATUTS_SIGNALEMENT_QR_ZOD),
  statutAttendu: z.enum(STATUTS_SIGNALEMENT_QR_ZOD).optional(),
  prevenirDeclarant: z.boolean().optional(),
  commentaire: z.string().max(4 * COMMENTAIRE_CLOTURE_MAX_QR).transform(nettoyerCommentaireClotureQr)
    .refine((c) => longueurCommentaireClotureQr(c) <= COMMENTAIRE_CLOTURE_MAX_QR, `${COMMENTAIRE_CLOTURE_MAX_QR} caractères au plus`)
    .optional(),
}).superRefine((corps, ctx) => {
  if (!estStatutClotureQr(corps.statut)) {
    if (corps.prevenirDeclarant !== undefined) ctx.addIssue({ code: 'custom', path: ['prevenirDeclarant'], message: 'Réservé à la clôture' })
    if (corps.commentaire !== undefined) ctx.addIssue({ code: 'custom', path: ['commentaire'], message: 'Réservé à la clôture' })
    return
  }
  if (corps.commentaire && corps.prevenirDeclarant !== true) {
    ctx.addIssue({ code: 'custom', path: ['commentaire'], message: 'Commentaire sans e-mail au déclarant' })
  }
}).transform(({ commentaire, ...reste }) => (commentaire ? { ...reste, commentaire } : reste))

// P1-R9 : ni id ni jeton — l'identifiant de la fiche est tiré par la route et signé dans le lien.
export const gestionnaireQrSchema = z.strictObject({
  nom: z.string().trim().min(1, 'Nom requis').max(120),
  email: strictEmail.transform((e) => e.trim().toLowerCase()),
  cabinetId: z.uuid(),
  coproprieteIds: z.array(z.uuid()).max(500).optional().default([]),
  forcerDomaine: z.boolean().optional().default(false),   // adresse hors des domaines du cabinet (RG-02), journalisé
  bureauId: z.uuid().optional(),   // bureaux (19/11/2026) : exigé par la route dès que le cabinet a un bureau ouvert
})

// P1-R11 : une seule action (la désactivation passe par le départ). Bureaux (19/11/2026) : { bureauId } change le bureau
// de la fiche ; jamais null (le bureau se change, il ne se retire pas : réponse proposée, à valider).
export const modificationGestionnaireQrSchema = z.union([
  z.strictObject({ nom: z.string().trim().min(1).max(120) }),
  z.strictObject({ actif: z.literal(true) }),
  z.strictObject({ pseudonymiser: z.literal(true) }),
  z.strictObject({ bureauId: z.uuid() }),
])

// P1-R13, P1-R14 : ensemble complet des attributions d'une fiche, et une succession par attribution. Même borne que la
// base (au plus ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR attributions par fiche) : le départ passe toujours.
export const attributionsGestionnaireQrSchema = z.strictObject({ coproprieteIds: z.array(z.uuid()).max(ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR) })

export const departGestionnaireQrSchema = z.strictObject({
  successions: z.array(z.strictObject({ coproprieteId: z.uuid(), versGestionnaireId: z.uuid().nullable() })).max(ATTRIBUTIONS_MAX_PAR_GESTIONNAIRE_QR),
})

// P1-R16, R17, R17b (publiques) : jeton signé du lien + identifiant du chemin du cabinet (vérifié contre la fiche).
// Aussi P2-R2 et P2-R3b (lien d'accès d'un gestionnaire, PR 2).
export const jetonLienQrSchema = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{48}\.[a-f0-9]{64}$/),
  cabinet: identifiantCheminQrSchema,
})

// P2-R3 (publique) : acceptation de l'accès d'un gestionnaire. Mot de passe : la règle de « mot de passe oublié »
// (motDePasseConforme : 8 caractères au moins, une majuscule, une minuscule, un chiffre, 72 octets au plus), jamais
// rogné ni transformé ; case « politique de confidentialité » obligatoire. Ni rôle, ni repère, ni cabinet d'arrivée :
// le serveur les fixe (clé inconnue → 400).
export const invitationGestionnaireQrSchema = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{48}\.[a-f0-9]{64}$/),
  cabinet: identifiantCheminQrSchema,
  password: z.string().max(200).refine(motDePasseConforme, '8 caractères au moins, dont une majuscule, une minuscule et un chiffre'),
  politiqueLue: z.literal(true),
})

// P2-R1b : envoi groupé des accès (super admin), 1 à 50 fiches, une à une.
export const accesGroupeQrSchema = z.strictObject({ gestionnaireIds: z.array(z.uuid()).min(1).max(50) })

// P2-R1 : envoi de l'accès d'une fiche, sans corps (ou un objet vide).
export const corpsVideQrSchema = z.strictObject({})

// P1-R21, R22, R23 : cabinets clients (saisis par le super admin, jamais dans le code).
export const cabinetQrSchema = z.strictObject({
  nom: z.string().trim().min(1, 'Nom requis').max(200),
  identifiant: identifiantCabinetQrSchema,
  langue: langueCabinetQrSchema.optional().default('fr'),
  domaines: z.array(domaineQrSchema).max(20).optional().default([]),
})

export const modificationCabinetQrSchema = z.strictObject({
  nom: z.string().trim().min(1).max(200).optional(),
  identifiant: identifiantCabinetQrSchema.optional(),
  langue: langueCabinetQrSchema.optional(),
  domaines: z.array(domaineQrSchema).max(20).optional(),
}).refine((m) => Object.keys(m).length > 0, 'Rien à modifier')

// Bureaux d'un cabinet (19/11/2026), super admin seul : nom rogné, 1 à 80 caractères, sans caractère de contrôle (même
// règle que la base). Aucune adresse de contact en V1 (clé inconnue → 400). Modification : une seule action par appel.
const nomBureauQr = z.string().trim().min(1, 'Nom requis').max(NOM_BUREAU_MAX_QR)
  .refine((v) => !contientControleQr(v), 'Caractère non admis')
export const bureauQrSchema = z.strictObject({ nom: nomBureauQr })
export const modificationBureauQrSchema = z.union([
  z.strictObject({ nom: nomBureauQr }),
  z.strictObject({ fermer: z.boolean() }),
])

// Logo d'un cabinet (demande du 13/11/2026), super admin : le PNG produit par le navigateur (canvas), en base64
// strict ; la route revérifie l'image elle-même (signature, morceaux, en-tête, poids : lib/vitfixsignal/logo.ts).
export const logoCabinetQrSchema = z.strictObject({
  png: z.string()
    .min(Math.ceil(LOGO_OCTETS_MIN_QR / 3) * 4, 'PNG trop court')
    .max(LOGO_BASE64_MAX_QR, 'PNG trop lourd (200 Kio au plus)')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'PNG en base64 attendu'),
})

// Couleur de l'outil Signal'Eau réglée par un cabinet (plan du 09/12/2026, tâche 8) : « #rgb » ou « #rrggbb », en
// capitales ou non, rendue en « #rrggbb » minuscules (seule forme acceptée par la base) ; null : couleur par défaut de
// l'outil. Le contraste est contrôlé ensuite par la route (refus distinct : 400 couleur_illisible).
const couleurConstatDdeQrSchema = z.string().max(16).nullable().transform((v, ctx) => {
  if (v === null) return null
  const couleur = normaliserCouleurQr(v)
  if (couleur === null) {
    ctx.addIssue({ code: 'custom', message: 'couleur « #rrggbb » attendue' })
    return z.NEVER
  }
  return couleur
})

// Constat amiable dégât des eaux (décision du 07/12/2026), super admin : réglage complet d'un cabinet. Activer exige
// l'adresse du cabinet et la déclaration de son accord écrit ; l'adresse tient sur une ligne (10 à 200 caractères).
// Tâche 8 du plan Signal'Eau : couleurs de l'outil et lien d'invitation de l'autre partie, les trois ensemble ou aucun
// (absents : seul le réglage du 07/12/2026 est écrit, couleurs et lien inchangés).
export const constatDdeCabinetQrSchema = z.strictObject({
  active: z.boolean(),
  logo: z.boolean(),
  adresse: z.string().max(ADRESSE_CONSTAT_DDE_MAX + 20).transform((v) => v.trim()),
  accordEcrit: z.boolean().optional().default(false),
  couleurPrincipale: couleurConstatDdeQrSchema.optional(),
  couleurAccent: couleurConstatDdeQrSchema.optional(),
  lien: z.boolean().optional(),
}).superRefine((v, ctx) => {
  if (!adresseConstatDdeValideQr(v.adresse)) ctx.addIssue({ code: 'custom', path: ['adresse'], message: 'adresse sur une ligne, de 10 à 200 caractères' })
  if (v.active && v.adresse === '') ctx.addIssue({ code: 'custom', path: ['adresse'], message: 'adresse requise pour activer' })
  if (v.active && !v.accordEcrit) ctx.addIssue({ code: 'custom', path: ['accordEcrit'], message: 'accord écrit du cabinet requis pour activer' })
  const habillage = [v.couleurPrincipale, v.couleurAccent, v.lien].filter((x) => x !== undefined)
  if (habillage.length !== 0 && habillage.length !== 3) ctx.addIssue({ code: 'custom', path: ['lien'], message: 'couleurs et lien ensemble, ou aucun' })
})

// P1-R23 : rattachement définitif ; doublon avec le cabinet (RG-08) refusé sauf confirmation (probable) ou « Ce n'est
// pas un doublon » (nom + code postal, super admin, journalisé doublon.force).
export const rattachementQrSchema = z.strictObject({
  coproprieteIds: z.array(z.uuid()).min(1).max(500),
  forcerDoublon: z.boolean().optional().default(false),
  confirmerDoublonProbable: z.boolean().optional().default(false),
})

// P1-R19 (SPEC § 1.9.6) : import des copropriétés d'UN cabinet client (obligatoire : isolation entre cabinets). Les lignes
// sont normalisées dans le navigateur (lib/vitfixsignal/import/ligne.ts, mêmes bornes) ; le fichier n'est jamais envoyé.
// Gestionnaires : adresses (résolues au serveur sur les fiches actives du cabinet) ou, à défaut, noms (sans ambiguïté).
const ligneImportQrSchema = z.strictObject({
  numeroLigne: z.number().int().min(1).max(100_000),
  ...ficheCoproQr,
  gestionnaires: z.array(strictEmail.transform((e) => e.trim().toLowerCase())).max(20).optional().default([]),
  nomsGestionnaires: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
  actionSiExiste: z.enum(['ignorer', 'completer']).optional().default('ignorer'),
  coproprieteExistanteId: z.uuid().optional(),
  forcerDoublon: z.boolean().optional().default(false),
  creerSiDoublonProbable: z.boolean().optional().default(true),
}).refine((l) => l.actionSiExiste !== 'completer' || l.coproprieteExistanteId !== undefined, {
  path: ['coproprieteExistanteId'], message: 'Copropriété à compléter requise',
})
export const importCoproprietesQrSchema = z.strictObject({
  mode: z.enum(['verifier', 'creer']),
  operationId: z.uuid(),
  cabinetId: z.uuid(),
  lignes: z.array(ligneImportQrSchema).min(1).max(500),
  confirmerHorsDomaine: z.boolean().optional().default(false),   // destinataires hors des domaines du cabinet (RG-02)
}).refine((c) => new Set(c.lignes.map((l) => l.numeroLigne)).size === c.lignes.length, { path: ['lignes'], message: 'N° de ligne en double' })

// Paramètres de requête (GET), lus par Object.fromEntries(searchParams) : un paramètre inconnu donne 400.
// Curseur : PostgREST renvoie les timestamptz en « 2026-11-10T12:00:00.123456+00:00 ». Sans { offset: true }, Zod 4
// n'accepte que le suffixe « Z » : la deuxième page répondrait 400. Le curseur est passé TEL QUEL à la base.
const curseurDateQr = z.iso.datetime({ offset: true })
// bureau (19/11/2026) : filtre du super admin seulement (refusé à un gestionnaire, 403).
export const tableauQrQuerySchema = z.strictObject({ gestionnaire: z.uuid().optional(), cabinet: z.uuid().optional(), bureau: z.uuid().optional() })
export const signalementsCoproQrQuerySchema = z.strictObject({
  statut: z.enum(['ouverts', 'tous', 'clos']).optional().default('ouverts'),
  priorite: z.enum(['urgente', 'normale', 'planifiee']).optional(),
  avant: curseurDateQr.optional(),
  avantId: z.uuid().optional(),
  limite: z.coerce.number().int().min(1).max(100).default(50),
})
export const listeGestionnairesQrQuerySchema = z.strictObject({
  etat: z.enum(['actifs', 'desactives', 'tous']).optional().default('actifs'),
  cabinet: z.uuid().optional(),
  // Bureaux (19/11/2026) : les fiches d'un bureau, ou « aucun » (fiches sans bureau d'un cabinet qui a un bureau ouvert,
  // hors fiches effacées).
  bureau: z.union([z.uuid(), z.literal(FILTRE_SANS_BUREAU_QR)]).optional(),
})
export const journalQrQuerySchema = z.strictObject({
  action: z.enum(ACTIONS_JOURNAL_QR).optional(),
  copropriete: z.uuid().optional(),
  gestionnaire: z.uuid().optional(),
  cabinet: z.uuid().optional(),
  avant: curseurDateQr.optional(),
  // Identifiant BIGINT de la ligne (départage les lignes du même instant).
  avantId: z.string().regex(/^\d{1,19}$/).optional(),
  limite: z.coerce.number().int().min(1).max(100).default(100),
})

// ── Vitfix Signal : diffusion de messages d'exploitation aux déclarants (PR 3, cahier § 4.2) ──
// Le contenu (objet, texte, libellés saisis) passe ENSUITE par controlerTexteDiffusionQr dans la route (liens, adresses,
// téléphones non déclarés, termes commerciaux) : ce fichier est aussi lu par des écrans, il n'importe donc ni la liste
// des domaines de l'IANA ni les modèles (liste ci-dessous, test d'accord avec MODELES_DIFFUSION_QR).
// Refus par catégorie Unicode, AVANT tout rognage (trim() retirerait sans bruit U+FEFF ou U+2028 en tête ou en fin) :
// Cc (contrôles C0 et C1), Cf (invisibles, sens d'écriture), Zl et Zp ; le texte garde seulement « \n ».
const INTERDITS_LIGNE_DIFFUSION_QR = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
const INTERDITS_TEXTE_DIFFUSION_QR = /(?!\n)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
/** Longueur en caractères (points de code), comme char_length en base et le contrôle du texte. */
const caracteresQr = (t: string): number => Array.from(t).length

export const MODELES_DIFFUSION_SCHEMA_QR = [
  'libre', 'fuite', 'coupure_eau', 'coupure_electricite', 'intervention', 'fin_incident', 'ascenseur_arret', 'annonce',
] as const

/** Ligne de diffusion (objet, référence d'instruction) : caractères interdits refusés, puis rognée, bornée en caractères. */
const ligneDiffusionQr = (min: number, max: number) => z.string()
  .refine((t) => !INTERDITS_LIGNE_DIFFUSION_QR.test(t), 'Caractère non autorisé')
  .transform((t) => t.normalize('NFC').trim())
  .pipe(z.string().refine((t) => caracteresQr(t) >= min && caracteresQr(t) <= max, `De ${min} à ${max} caractères`))

/** Clé de bâtiment ou d'étage proposée par D-R1 (le serveur la reconvertit en valeurs brutes). */
const cleValeurDiffusionQr = z.string().trim().min(1).max(60)
export const perimetreDiffusionQrSchema = z.discriminatedUnion('portee', [
  z.strictObject({ portee: z.literal('copropriete') }),
  z.strictObject({ portee: z.literal('batiment'), batiment: cleValeurDiffusionQr }),
  z.strictObject({ portee: z.literal('etage'), batiment: cleValeurDiffusionQr, etage: cleValeurDiffusionQr }),
  z.strictObject({ portee: z.literal('signalement'), signalementId: z.uuid() }),
])
/** Nom du bâtiment ou de l'étage écrit dans l'e-mail, seulement quand D-R1 rend libelleASaisir (même contrôle que le texte). */
const libelleSaisiDiffusionQr = ligneDiffusionQr(1, 50)

// D-R2 : aperçu (aucune écriture). `annonce` : message d'annonce (H1 = C), copropriété entière seulement.
export const apercuDiffusionQrSchema = z.strictObject({
  perimetre: perimetreDiffusionQrSchema,
  annonce: z.literal(true).optional(),
  libelleBatimentSaisi: libelleSaisiDiffusionQr.optional(),
  libelleEtageSaisi: libelleSaisiDiffusionQr.optional(),
}).refine((a) => !a.annonce || a.perimetre.portee === 'copropriete', { path: ['annonce'], message: 'Annonce : toute la copropriété' })

// D-R3 : envoi. Instruction écrite du cabinet exigée du super admin par la route (400 sinon), date non future.
export const diffusionQrSchema = z.strictObject({
  operationId: z.uuid(),
  modele: z.enum(MODELES_DIFFUSION_SCHEMA_QR),
  objet: ligneDiffusionQr(3, 120),
  texte: z.string()
    .transform((t) => t.replace(/\r\n?/g, '\n'))
    .refine((t) => !INTERDITS_TEXTE_DIFFUSION_QR.test(t), 'Caractère non autorisé')
    .transform((t) => t.normalize('NFC').trim())
    .pipe(z.string().refine((t) => caracteresQr(t) >= 10 && caracteresQr(t) <= 2000, 'De 10 à 2000 caractères')),
  perimetre: perimetreDiffusionQrSchema,
  libelleBatimentSaisi: libelleSaisiDiffusionQr.optional(),
  libelleEtageSaisi: libelleSaisiDiffusionQr.optional(),
  // `libellePerimetre` rendu par l'aperçu et montré dans la confirmation, renvoyé tel quel : la route le compare au
  // libellé recalculé (différent → 409 perimetre_change ; relecture 2 de la PR 3, cahier § 3.6, § 7.2 point 9).
  libellePerimetre: z.string().min(1).max(200),
  perimetreJusquAu: z.iso.datetime({ offset: true }),       // `instant` rendu par l'aperçu, passé tel quel à la base
  nbDestinatairesAttendu: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),   // aucun plafond (décision du référent métier)
  instruction: z.strictObject({
    reference: ligneDiffusionQr(5, 200).refine((t) => !t.includes('@'), 'Référence sans adresse e-mail'),
    recueLe: z.iso.date(),
  }).optional(),
}).refine((d) => d.modele !== 'annonce' || d.perimetre.portee === 'copropriete', { path: ['modele'], message: 'Annonce : toute la copropriété' })

// D-R4 : reprise d'un envoi interrompu ; plus d'une heure après la création, le contenu doit être confirmé à jour.
export const repriseDiffusionQrSchema = z.strictObject({ confirmeContenuAJour: z.literal(true).optional() })

// D-R5 : historique d'une copropriété (curseur BRUT de PostgREST, comme les autres listes).
export const diffusionsQrQuerySchema = z.strictObject({ avant: curseurDateQr.optional() })

// D-R7 : opposition enregistrée à la demande écrite de la personne (date de réception, non future : vérifiée par la route).
export const oppositionSignalementQrSchema = z.strictObject({ demandeRecueLe: z.iso.date() })

// D-R8 : réglages de diffusion d'un cabinet (super admin), seuls dans la requête (jamais mêlés au nom, à l'identifiant…).
// Contact : même langage que le CHECK signalements_qr_cabinets_diffusion_contact_format ; politique : https, recopiée
// dans un href (même langage que le CHECK) ; téléphones : normalisés par la route (normaliserTelephoneDeclareQr).
const FORMAT_CONTACT_DIFFUSION_QR = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/
const FORMAT_POLITIQUE_DIFFUSION_QR = /^https:\/\/[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/
export const CHAMPS_REGLAGES_DIFFUSION_QR = [
  'diffusionContactEmail', 'diffusionPolitiqueUrl', 'politiqueDecritDiffusion', 'contratReference', 'contratSigneLe',
  'telephonesAutorises', 'diffusionActivee',
] as const
export const reglagesDiffusionCabinetQrSchema = z.strictObject({
  diffusionContactEmail: z.string().trim().toLowerCase().max(254).pipe(strictEmail)
    .refine((e) => FORMAT_CONTACT_DIFFUSION_QR.test(e), 'Adresse de contact : lettres, chiffres et . _ % + - seulement').optional(),
  diffusionPolitiqueUrl: z.string().trim().max(500).pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain }))
    .refine((u) => u.length >= 12 && FORMAT_POLITIQUE_DIFFUSION_QR.test(u), 'Adresse https sans espace, guillemet ni chevron').optional(),
  politiqueDecritDiffusion: z.literal(true).optional(),
  contratReference: ligneDiffusionQr(3, 100).optional(),
  contratSigneLe: z.iso.date().optional(),
  telephonesAutorises: z.array(z.string().trim().min(6).max(40)).max(10).optional(),
  diffusionActivee: z.boolean().optional(),
}).refine((m) => Object.keys(m).length > 0, 'Rien à modifier')

// D-P1 à D-P4 (publiques, PR 3 lot 6) : désinscription des messages de diffusion. Jeton du lien : identifiant du
// destinataire (32 hex) et signature (64 hex), page ou un clic (lib/vitfixsignal/diffusion-lien.ts) ; identifiant du
// chemin : format seul, comme les liens de confirmation (un nom réservé après coup ne rend pas invalides les liens déjà
// envoyés ; le cabinet de la diffusion est comparé en base, autre cabinet → « inconnu »).
export const jetonDesinscriptionQrSchema = z.string().regex(/^[a-f0-9]{32}\.[a-f0-9]{64}$/, 'Lien invalide')
export const lienDesinscriptionQrSchema = z.strictObject({
  jeton: jetonDesinscriptionQrSchema,
  identifiant: identifiantCheminQrSchema,
})
// D-P4 : repli d'un lien expiré. L'adresse saisie est passée telle quelle (rognée) à la fonction SQL, seule à la
// normaliser et à la comparer à l'empreinte (cahier § 2.2) : jamais mise en minuscules ni comparée ici.
export const adresseDesinscriptionQrSchema = z.strictObject({
  jeton: jetonDesinscriptionQrSchema,
  identifiant: identifiantCheminQrSchema,
  email: z.string().trim().max(254).pipe(strictEmail),
})

// ── Devis Sign schema ────────────────────────────────────────────────────────
export const devisSignSchema = z.object({
  booking_id: z.string().uuid('booking_id doit \u00eatre un UUID valide'),
  message_id: z.string().uuid('message_id doit \u00eatre un UUID valide'),
  signer_name: z.string().min(1, 'Nom du signataire requis').max(200),
  signature_svg: z.string().min(10, 'Signature requise').max(50000).optional(),
  signature_hash: z.string().max(128).optional(),
})

// ── Artisan Settings (POST) schema ───────────────────────────────────────────
/** Plus lointaine date de début de chantier admise : trois ans (une date en 20266 est une faute de frappe). */
const DEBUT_TRAVAUX_MAX_JOURS = 3 * 366

function debutTravauxDansLesBornes(dateIso: string): boolean {
  const ecartJours = (Date.parse(`${dateIso}T00:00:00Z`) - Date.now()) / 86_400_000
  return ecartJours <= DEBUT_TRAVAUX_MAX_JOURS
}

/**
 * Conditions d'intervention affichées au particulier (lib/conditions-intervention.ts) : délai de visite, visite
 * gratuite ou payante, début possible d'un chantier, rapport technique pour l'assurance. Objet complet, clés
 * inconnues refusées (la valeur part telle quelle dans une colonne jsonb publique). Une visite payante a un prix ;
 * une visite gratuite ou non indiquée n'a ni prix ni déduction.
 */
export const conditionsInterventionSchema = z.object({
  delai_visite: z.object({
    valeur: z.number().int().min(1).max(DELAI_VISITE_MAX),
    unite: z.enum(UNITES_DELAI_VISITE),
  }).strict().nullable(),
  visite: z.enum(['gratuite', 'payante']).nullable(),
  visite_prix_ttc: z.number().refine(estPrixVisiteValide, { message: 'Prix de visite invalide' }).nullable(),
  visite_deduite: z.boolean(),
  debut_travaux: z.union([
    z.literal('immediat'),
    z.string().refine(estDateCalendaire, { message: 'Date invalide' })
      .refine(debutTravauxDansLesBornes, { message: 'Date trop lointaine' }),
  ]).nullable(),
  rapport_assurance: z.boolean(),
}).strict().superRefine((conditions, ctx) => {
  if (conditions.visite === 'payante' && conditions.visite_prix_ttc === null) {
    ctx.addIssue({ code: 'custom', path: ['visite_prix_ttc'], message: 'Prix requis pour une visite payante' })
  }
  if (conditions.visite !== 'payante' && (conditions.visite_prix_ttc !== null || conditions.visite_deduite)) {
    ctx.addIssue({ code: 'custom', path: ['visite'], message: 'Prix ou déduction sans visite payante' })
  }
})

export const artisanSettingsPostSchema = z.object({
  // Conditions d'intervention (fiche publique et recherche) ; null : le pro retire tout.
  conditions_intervention: conditionsInterventionSchema.nullable().optional(),
  company_name: z.string().max(200).optional(),
  bio: z.string().max(5000).optional(),
  phone: z.string().max(20).optional(),
  email: z.string().email().optional(),
  auto_reply_message: z.string().max(1000).optional(),
  auto_block_duration_minutes: z.number().int().min(0).max(480).optional(),
  zone_radius_km: z.number().min(0).max(500).optional(),
  intervention_zones: z.object({
    regions: z.array(z.string().max(80)).max(20).optional(),
    departments: z.array(z.string().max(80)).max(110).optional(),
    cities: z.array(z.string().max(120)).max(500).optional(),
  }).optional(),
  language: z.enum(['fr', 'pt', 'en']).optional(),
  // BTP — champs légaux issus du Kbis (saisie manuelle pour l'instant)
  rcs_number: z.string().max(100).optional(),
  ape_code: z.string().max(20).optional(),
  share_capital: z.string().max(50).optional(),
  tva_intra: z.string().max(50).optional(),
  // BTP — Assurance & Médiateur (saisis une fois, repris sur tous les devis)
  insurance_name: z.string().max(200).optional(),
  insurance_number: z.string().max(100).optional(),
  insurance_coverage: z.string().max(200).optional(),
  insurance_type: z.string().max(50).optional(),
  insurance_expiry: z.string().max(20).optional(),
  mediator_name: z.string().max(200).optional(),
  // mediator_url : URL HTTPS uniquement (refus HTTP, javascript:, data:, file:).
  // Hotfix audit 04/05/2026 : accepter HTTP était cosmétique (aucun médiateur
  // FR officiel ne sert encore en HTTP). Imposer HTTPS empêche le tracking
  // via l'URL inscrite dans le PDF (vecteur phishing : un artisan compromis
  // pourrait inscrire http://attaquant.com/track?id={CLIENT}). Refus aussi
  // des hostnames internes (localhost, IPs privées RFC1918) pour éviter
  // qu'une URL pointe vers un service local du client final.
  mediator_url: z.string().max(500).optional().refine(
    (v) => {
      if (!v || v.trim() === '') return true
      try {
        const u = new URL(v)
        if (u.protocol !== 'https:') return false
        // Refus hostnames internes / IPs privées
        const h = u.hostname.toLowerCase()
        if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1') return false
        // RFC 1918 (10/8, 172.16/12, 192.168/16) en notation IPv4 décimale
        if (/^10\./.test(h) || /^192\.168\./.test(h)) return false
        if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)) return false
        // TLD obligatoire (refuse hostname sans point)
        if (!h.includes('.')) return false
        return true
      } catch {
        return false
      }
    },
    { message: 'URL médiateur invalide (HTTPS requis, domaine public)' },
  ),
})

// ── Syndic Mission creation schema ───────────────────────────────────────────
export const syndicMissionSchema = z.object({
  signalementId: z.string().uuid().optional().nullable(),
  immeuble: z.string().max(500).optional().default(''),
  artisan: z.string().max(200).optional().default(''),
  type: z.string().max(100).optional().default(''),
  description: z.string().max(5000).optional().default(''),
  // CHECK syndic_missions.priorite : urgente | normale | planifiee. Les anciennes valeurs des
  // formulaires (basse, haute) sont ramenées à « normale » au lieu d'un refus de la base (500).
  priorite: z.enum(['urgente', 'normale', 'planifiee', 'basse', 'haute']).optional().default('normale')
    .transform((p): 'urgente' | 'normale' | 'planifiee' => (p === 'urgente' || p === 'planifiee' ? p : 'normale')),
  statut: z.enum(['en_attente', 'en_cours', 'terminee', 'annulee']).optional().default('en_attente'),
  dateCreation: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateIntervention: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  montantDevis: z.number().min(0).max(1_000_000).optional().nullable(),
  batiment: z.string().max(100).optional().nullable(),
  etage: z.string().max(20).optional().nullable(),
  numLot: z.string().max(20).optional().nullable(),
  locataire: z.string().max(200).optional().nullable(),
  telephoneLocataire: z.string().max(20).optional().nullable(),
  accesLogement: z.string().max(500).optional().nullable(),
  demandeurNom: z.string().max(200).optional().nullable(),
  // Décision du 18/12/2026 : la marque des ordres du module judiciaire ne s'écrit pas depuis l'espace Syndic.
  demandeurRole: z.string().max(100).refine((v) => !estMarqueReservee(v), { message: 'Valeur réservée' }).optional().nullable(),
  demandeurEmail: strictEmail.optional().nullable(),
  estPartieCommune: z.boolean().optional().default(false),
  zoneSignalee: z.string().max(200).optional().nullable(),
  canalMessages: z.array(z.unknown()).optional().default([]),
  demandeurMessages: z.array(z.unknown()).optional().default([]),
})

// ── Syndic Immeuble schema ─────────────────────────────────────────────────
// Frontend sends camelCase, DB expects snake_case — validation uses frontend names
export const syndicImmeubleSchema = z.object({
  nom: z.string().max(200).optional(),
  adresse: z.string().max(500).optional(),
  ville: z.string().max(200).optional(),
  codePostal: z.string().max(10).optional(),
  nbLots: z.number().int().min(1).max(9999).optional(),
  anneeConstruction: z.number().int().min(1800).max(2100).optional().nullable(),
  typeImmeuble: z.string().max(100).optional().nullable(),
  gestionnaire: z.string().max(200).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  prochainControle: z.string().max(20).optional().nullable(),
  nbInterventions: z.number().int().min(0).optional(),
  budgetAnnuel: z.number().min(0).optional(),
  depensesAnnee: z.number().min(0).optional(),
  geolocActivee: z.boolean().optional(),
  rayonDetection: z.number().min(0).max(5000).optional(),
  reglementTexte: z.string().max(50000).optional(),
  reglementPdfNom: z.string().max(255).optional(),
  reglementDateMaj: z.string().max(20).optional(),
  reglementChargesRepartition: z.string().max(5000).optional(),
  reglementMajoriteAg: z.string().max(5000).optional(),
  reglementFondsTravaux: z.boolean().optional(),
  reglementFondsRoulementPct: z.number().min(0).max(100).optional(),
  statut: z.enum(['ativo', 'suspenso']).optional(),
})

// ── Syndic Orçamento schema (Phase A — comparaison 3 devis, Lei 8/2022) ──
export const syndicOrcamentoSchema = z.object({
  obraId: z.string().uuid(),
  empresa: z.string().max(200).optional(),
  valor: z.number().min(0).optional(),
  prazoDias: z.number().int().min(0).max(3650).optional(),
  validade: z.string().max(100).optional(),
  notas: z.string().max(2000).optional(),
  recomendado: z.boolean().optional(),
})

// ── Syndic Contrat schema (Phase 3 — ModContratos) ────────────────────────
export const syndicContratSchema = z.object({
  immeuble: z.string().max(200).optional(),
  fornecedor: z.string().min(1, 'Fornecedor requis').max(200),
  categoria: z.enum(['limpezas', 'elevadores', 'seguranca', 'jardinagem', 'outros']).optional().default('outros'),
  custoMensal: z.number().min(0).max(99_999_999).optional().default(0),
  custoAnual: z.number().min(0).max(99_999_999).optional().default(0),
  dataInicio: z.string().max(20).optional(),
  dataFim: z.string().max(20).optional(),
  statut: z.enum(['ativo', 'expirado', 'renovacao']).optional().default('ativo'),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Seguro schema (Phase 3 — ModSeguros) ───────────────────────────
export const syndicSeguroSchema = z.object({
  immeuble: z.string().max(200).optional(),
  seguradora: z.string().min(1, 'Seguradora requise').max(200),
  tipo: z.enum(['multirriscos', 'responsabilidade_civil', 'incendio', 'outros']).optional().default('multirriscos'),
  apolice: z.string().max(100).optional(),
  premioAnual: z.number().min(0).max(99_999_999).optional().default(0),
  capital: z.number().min(0).max(9_999_999_999).optional().default(0),
  dataInicio: z.string().max(20).optional(),
  dataFim: z.string().max(20).optional(),
  statut: z.enum(['ativa', 'expirada', 'renovacao']).optional().default('ativa'),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Elevador schema (Phase 3 — ModElevadores) ──────────────────────
export const syndicElevadorSchema = z.object({
  immeuble: z.string().max(200).optional(),
  marca: z.string().max(200).optional(),
  categoria: z.enum(['comercial', 'misto', 'habitacional']).optional().default('habitacional'),
  ema: z.string().max(200).optional(),
  ultimaInspecao: z.string().max(20).optional(),
  proximaInspecao: z.string().max(20).optional(),
  estado: z.enum(['conforme', 'prazo', 'atraso']).optional().default('conforme'),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Sinistro schema (Phase 3 — ModSinistros) ───────────────────────
export const syndicSinistroSchema = z.object({
  immeuble: z.string().max(200).optional(),
  tipo: z.string().max(200).optional(),
  descricao: z.string().max(5000).optional(),
  seguradora: z.string().max(200).optional(),
  statut: z.enum(['declarado', 'atribuido', 'peritagem', 'resolucao', 'indemnizado', 'encerrado']).optional().default('declarado'),
  montanteEstimado: z.number().min(0).max(99_999_999).optional().default(0),
  indemnizacao: z.number().min(0).max(99_999_999).optional().default(0),
  dataDeclaracao: z.string().max(20).optional(),
  urgente: z.boolean().optional().default(false),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Vistoria schema (Phase 3 — ModVistoria) ────────────────────────
export const syndicVistoriaSchema = z.object({
  immeuble: z.string().max(200).optional(),
  titulo: z.string().min(1, 'Título requis').max(300),
  statut: z.enum(['em_curso', 'concluida', 'enviada']).optional().default('em_curso'),
  pontosVigiar: z.number().int().min(0).max(99_999).optional().default(0),
  pontosDeficientes: z.number().int().min(0).max(99_999).optional().default(0),
  dataVistoria: z.string().max(20).optional(),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Prazo Legal schema (Phase 3 — ModPrazosLegais) ─────────────────
export const syndicPrazoSchema = z.object({
  immeuble: z.string().max(200).optional(),
  titulo: z.string().min(1, 'Título requis').max(300),
  tipo: z.string().max(100).optional(),
  dataLimite: z.string().max(20).optional(),
  statut: z.enum(['pendente', 'realizado']).optional().default('pendente'),
  notes: z.string().max(5000).optional(),
})

// PATCH d'une obligation : id requis + champs modifiables bornés (revue sécurité).
export const syndicPrazoUpdateSchema = z.object({
  id: z.string().uuid('id invalide'),
  statut: z.enum(['pendente', 'realizado']).optional(),
  titulo: z.string().max(300).optional(),
  dataLimite: z.string().max(20).optional(),
  immeuble: z.string().max(200).optional(),
  tipo: z.string().max(100).optional(),
})

// ── Syndic Aviso schema (Phase 3 — ModQuadroAvisos) ───────────────────────
export const syndicAvisoSchema = z.object({
  immeuble: z.string().max(200).optional(),
  titulo: z.string().min(1, 'Título requis').max(300),
  descricao: z.string().max(5000).optional(),
  categoria: z.enum(['manutencao', 'assembleia', 'financeiro', 'seguranca', 'social', 'outro']).optional().default('outro'),
  prioridade: z.enum(['normal', 'importante', 'urgente']).optional().default('normal'),
  fixado: z.boolean().optional().default(false),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Reembolso schema (Phase 3 — ModReembolsos) ─────────────────────
export const syndicReembolsoSchema = z.object({
  immeuble: z.string().max(200).optional(),
  antigoProprietario: z.string().min(1, 'Proprietário requis').max(200),
  fracao: z.string().max(100).optional(),
  dataVenda: z.string().max(20).optional(),
  quotasPagas: z.number().min(0).max(99_999_999).optional().default(0),
  montanteReembolso: z.number().min(0).max(99_999_999).optional().default(0),
  metodo: z.string().max(100).optional(),
  statut: z.enum(['pendente', 'liquidado', 'bloqueado']).optional().default('pendente'),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Procuração schema (Phase 3 — ModProcuracoes) ───────────────────
export const syndicProcuracaoSchema = z.object({
  immeuble: z.string().max(200).optional(),
  condomino: z.string().min(1, 'Condómino requis').max(200),
  procurador: z.string().max(200).optional(),
  fracao: z.string().max(100).optional(),
  dataValidade: z.string().max(20).optional(),
  agRef: z.string().max(200).optional(),
  statut: z.enum(['valida', 'expirada']).optional().default('valida'),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Segurança Edifício schema (Phase 3 — ModSegEdificio) ───────────
export const syndicSegEdificioSchema = z.object({
  immeuble: z.string().min(1, 'Edifício requis').max(200),
  categoria: z.enum(['1', '2', '3', '4']).optional().default('1'),
  encarregado: z.string().max(200).optional(),
  planoEmergencia: z.boolean().optional().default(false),
  ultimoExercicio: z.string().max(20).optional(),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Caderneta de Manutenção schema (Phase 3 — ModCadernetaMan) ─────
export const syndicCadernetaSchema = z.object({
  data: z.string().max(20).optional(),
  estado: z.enum(['realizado', 'planeado', 'em-curso', 'cancelado']).optional().default('realizado'),
  natureza: z.string().min(1, 'Natureza requise').max(100),
  edificio: z.string().max(200).optional(),
  localizacao: z.string().max(200).optional(),
  prestador: z.string().max(200).optional(),
  custo: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  garantia: z.string().max(200).optional(),
  cee: z.string().max(10).optional().default('na'),
  notas: z.string().max(5000).optional(),
})

// ── Syndic Certificação Energética schema (Phase 3 — ModCertEnerg) ────────
export const syndicCertEnergSchema = z.object({
  numero: z.string().min(1, 'Numéro requis').max(100),
  edificio: z.string().min(1, 'Edifício requis').max(200),
  perito: z.string().max(200).optional(),
  classe: z.string().max(10).optional().default('C'),
  dataEmissao: z.string().max(20).optional(),
  dataValidade: z.string().max(20).optional(),
  notas: z.string().max(5000).optional(),
})

// ── Syndic Declaração de Encargos schema (Phase 3 — ModDeclEncargos) ──────
// La date limite n'est plus reçue du client : la route la calcule depuis dataPedido
// selon la règle du pays (lib/syndic/v54/decl-encargos.ts). Une clé prazoLimite
// envoyée quand même est retirée par z.object.
export const syndicDeclEncargosSchema = z.object({
  fracao: z.string().min(1, 'Fração requise').max(100),
  condomino: z.string().min(1, 'Condómino requis').max(200),
  edificio: z.string().max(200).optional(),
  // Date de la demande facultative ('' ou null = non renseignée) ; jour civil réel AAAA-MM-JJ.
  dataPedido: z.preprocess(v => (v === '' || v === null ? undefined : v), z.iso.date().optional()),
  // Pays de la règle de délai : 'pt' (/pt/syndic/v54, défaut) ou 'fr' (/fr/syndic/v54).
  locale: z.enum(['pt', 'fr']).optional().default('pt'),
  encargosCorrentes: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  divida: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  notas: z.string().max(5000).optional(),
})

// ── Syndic FCR — Fundo Comum de Reserva (Phase 3 — ModFCR, 2 entités) ─────
export const syndicFcrEdificioSchema = z.object({
  nome: z.string().min(1, 'Nom requis').max(200),
  endereco: z.string().max(300).optional(),
  orcamentoAnual: z.coerce.number().min(0).max(1_000_000_000).optional().default(0),
  percentagemFCR: z.coerce.number().min(0).max(100).optional().default(10),
  saldoInicial: z.coerce.number().min(-1_000_000_000).max(1_000_000_000).optional().default(0),
})

export const syndicFcrMovimentoSchema = z.object({
  edificio: z.string().max(200).optional(),
  tipo: z.enum(['entrada', 'saida']).optional().default('entrada'),
  data: z.string().max(20).optional(),
  montante: z.coerce.number().min(0).max(1_000_000_000).optional().default(0),
  descricao: z.string().min(1, 'Description requise').max(2000),
})

// ── Syndic AG v54 (Phase 3 — ModAGDigit, réutilise syndic_assemblees, PT↔FR) ─
export const syndicAgV54Schema = z.object({
  titulo: z.string().min(1, 'Titre requis').max(200),
  edificio: z.string().max(200).optional(),
  dataHora: z.string().max(40).optional(),
  tipo: z.enum(['ordinaria', 'extraordinaria', 'urgente']).optional().default('ordinaria'),
  local: z.string().max(500).optional(),
  quorum: z.coerce.number().min(0).max(100).optional().default(50),
  milesimos: z.coerce.number().int().min(0).max(100_000_000).optional().default(10000),
  ordem: z.string().max(10000).optional(),
})

// ── Syndic Contabilidade Condomínio (Phase 3 — ModContabCond, 4 entités) ──
export const syndicContabFracaoSchema = z.object({
  entity: z.literal('frac'),
  identificacao: z.string().min(1, 'Identification requise').max(100),
  permilagem: z.coerce.number().min(0).max(100000).optional().default(0),
  proprietario: z.string().max(200).optional(),
  tipo: z.enum(['habitacao', 'comercio', 'garagem', 'arrecadacao']).optional().default('habitacao'),
  notas: z.string().max(2000).optional(),
})
export const syndicContabChamadaSchema = z.object({
  entity: z.literal('cham'),
  titulo: z.string().min(1, 'Titre requis').max(200),
  edificio: z.string().max(200).optional(),
  dataEmissao: z.string().max(20).optional(),
  dataVencimento: z.string().max(20).optional(),
  montante: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  distribuicao: z.enum(['milesimos', 'igualitaria']).optional().default('milesimos'),
  notas: z.string().max(2000).optional(),
})
export const syndicContabDiarioSchema = z.object({
  entity: z.literal('diar'),
  data: z.string().max(20).optional(),
  tipo: z.enum(['debito', 'credito']).optional().default('debito'),
  conta: z.string().min(1, 'Compte requis').max(100),
  montante: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  descricao: z.string().min(1, 'Description requise').max(2000),
})
export const syndicContabOrcamentoSchema = z.object({
  entity: z.literal('orc'),
  ano: z.string().min(4).max(4),
  edificio: z.string().max(200).optional(),
  totalPrevisto: z.coerce.number().min(0).max(1_000_000_000).optional().default(0),
  rubricas: z.string().max(5000).optional(),
  notas: z.string().max(2000).optional(),
})

// ── Syndic Impayés (Phase 3 — ModCobrAuto, table syndic_impayes existante) ─
const IMPAYE_NATURE = ['charges_courantes', 'travaux', 'fonds_reserve', 'interets_retard', 'frais_relance', 'autre'] as const
const IMPAYE_STATUT = ['ouvert', 'en_recouvrement', 'solde', 'passe_perte'] as const
export const syndicImpayeSchema = z.object({
  immeubleId: z.string().max(40).optional(),
  coproprioId: z.string().max(40).optional(),
  montant: z.coerce.number().positive('Montant > 0 requis').max(100_000_000),
  nature: z.enum(IMPAYE_NATURE).optional().default('charges_courantes'),
  depuis: z.string().min(1, 'Date requise').max(20),
  statut: z.enum(IMPAYE_STATUT).optional().default('ouvert'),
  notes: z.string().max(5000).optional(),
})
export const syndicImpayeUpdateSchema = z.object({
  id: z.string().uuid(),
  statut: z.enum(IMPAYE_STATUT).optional(),
  nbRelances: z.coerce.number().int().min(0).max(100).optional(),
  derniereRelanceAt: z.string().max(40).optional(),
  notes: z.string().max(5000).optional(),
})

// ── Syndic Recouvrement (Phase 3 — ModCobrJud, table syndic_recouvrement) ──
const RECOUVR_PROC = ['amiable', 'mise_en_demeure', 'huissier', 'tribunal', 'saisie', 'accord_paiement'] as const
const RECOUVR_STATUT = ['en_cours', 'suspendu', 'cloture_succes', 'cloture_echec'] as const
export const syndicRecouvrementSchema = z.object({
  immeubleId: z.string().max(40).optional(),
  coproprioId: z.string().max(40).optional(),
  procedure: z.enum(RECOUVR_PROC).optional().default('amiable'),
  statut: z.enum(RECOUVR_STATUT).optional().default('en_cours'),
  montantInitial: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  montantRecouvre: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  dateOuverture: z.string().max(20).optional(),
  avocatHuissier: z.string().max(300).optional(),
  prochaineEcheance: z.string().max(20).optional(),
  notes: z.string().max(5000).optional(),
})
export const syndicRecouvrementUpdateSchema = z.object({
  id: z.string().uuid(),
  procedure: z.enum(RECOUVR_PROC).optional(),
  statut: z.enum(RECOUVR_STATUT).optional(),
  montantRecouvre: z.coerce.number().min(0).max(100_000_000).optional(),
  avocatHuissier: z.string().max(300).optional(),
  prochaineEcheance: z.string().max(20).optional(),
})

// ── Syndic Faturação (Phase 3 — ModFaturacao, table syndic_factures_copro) ─
export const syndicFaturaSchema = z.object({
  coproprioId: z.string().max(40).optional(),
  immeubleId: z.string().max(40).optional(),
  numeroFatura: z.string().max(100).optional(),
  emiseLe: z.string().max(20).optional(),
  echeance: z.string().max(20).optional(),
  montantHt: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  tvaTaux: z.coerce.number().min(0).max(100).optional().default(23),
  description: z.string().max(2000).optional(),
  statut: z.enum(['a_regler', 'partiellement_regle', 'reglee', 'contestee', 'annulee']).optional().default('a_regler'),
})

// ── Syndic Team Invite schema ─────────────────────────────────────────────
export const syndicTeamInviteSchema = z.object({
  email: strictEmail,
  full_name: z.string().min(1, 'Nom requis').max(200),
  memberRole: z.string().min(1).max(50),
  customModules: z.array(z.string().max(100)).max(50).optional(),
})

// ── Artisan Absence schema ─────────────────────────────────────────────────
export const artisanAbsenceSchema = z.object({
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  reason: z.string().max(500).optional(),
  label: z.string().max(200).optional(),
})

// ── Comptable AI schema ────────────────────────────────────────────────────
// SÉCURITÉ : role 'system' INTERDIT côté client (injection de prompt — le
// system prompt est construit exclusivement côté serveur). Le champ
// systemPrompt a été supprimé pour la même raison (audit 2026-06-10).
export const comptableAiRequestSchema = z.object({
  message: z.string().min(1, 'Message requis').max(5000).optional(),
  artisan_id: z.string().uuid('artisan_id doit être un UUID valide').optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  financialContext: z.record(z.string(), z.unknown()).optional(),
  conversationHistory: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).max(30).optional(),
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).max(30).optional(),
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
})

// ── Reset Password schema ──────────────────────────────────────────────────
export const resetPasswordSchema = z.object({
  email: strictEmail,
})

// ── Bourse aux Marchés schemas ─────────────────────────────────────────────
const MARCHES_CATEGORIES = [
  'canalizacao', 'eletricidade', 'pintura', 'serralharia', 'elevadores',
  'limpeza', 'jardinagem', 'impermeabilizacao', 'construcao', 'climatizacao',
  'seguranca', 'gas', 'telhados', 'desentupimentos', 'carpintaria',
  'vidracaria', 'mudancas', 'renovacao', 'isolamento', 'outro',
] as const

export const MARCHES_WORK_MODES = ['forfait', 'journee', 'horaire', 'tache'] as const

export const createMarcheSchema = z.object({
  publisher_name: z.string().min(2, 'Nom requis').max(200),
  publisher_email: strictEmail,
  publisher_phone: z.string().max(20).optional(),
  publisher_type: z.enum([
    // Particuliers
    'particulier_proprietaire', 'particulier_locataire', 'particulier_investisseur',
    // Pro Immobilier
    'syndic', 'gestionnaire_immobilier', 'conciergerie', 'agence_immobiliere', 'promoteur_immobilier',
    // BTP/Construction
    'entreprise_btp', 'maitre_oeuvre', 'bureau_etudes',
    // Commerce/Tertiaire
    'commerce_restaurant', 'bureau_entreprise', 'collectivite', 'hotel',
    // Assurance
    'assurance', 'expert_assure',
  ]).default('particulier_proprietaire'),
  title: z.string().min(5, 'Titre trop court (min 5)').max(200),
  description: z.string().min(20, 'Description trop courte (min 20)').max(5000),
  category: z.enum(MARCHES_CATEGORIES),
  location_city: z.string().min(1, 'Ville requise').max(100),
  location_postal: z.string().max(10).optional(),
  location_address: z.string().max(500).optional(),
  budget_min: z.number().min(0).max(1_000_000).optional(),
  budget_max: z.number().min(0).max(1_000_000).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  urgency: z.enum(['normal', 'urgent', 'emergency']).default('normal'),
  photos: z.array(z.string().url()).max(10).optional(),
  // V2 — Exigences & matching
  max_candidatures: z.number().int().min(1).max(10).default(3),
  require_rc_pro: z.boolean().default(false),
  require_decennale: z.boolean().default(false),
  require_rge: z.boolean().default(false),
  require_qualibat: z.boolean().default(false),
  preferred_work_mode: z.enum(MARCHES_WORK_MODES).optional(),
  // Pays (FR/PT) — déduit du code postal si absent (cf. inferPaysFromPostal)
  pays: z.enum(['FR', 'PT']).optional(),
  // Dynamic fields based on publisher_type
  publisher_company: z.string().max(200).optional(),
  publisher_siret: z.string().max(20).optional(),
  // Syndic-specific
  immeuble_nom: z.string().max(200).optional(),
  immeuble_adresse: z.string().max(500).optional(),
  partie_commune: z.boolean().optional(),
  nb_lots: z.number().int().min(1).max(9999).optional(),
  // Conciergerie-specific
  type_hebergement: z.string().max(100).optional(),
  nb_unites: z.number().int().min(1).max(999).optional(),
  contrainte_calendrier: z.string().max(500).optional(),
  // BTP-specific
  lot_technique: z.string().max(200).optional(),
  reference_chantier: z.string().max(200).optional(),
  // Promoteur-specific
  programme_immobilier: z.string().max(200).optional(),
  phase_chantier: z.string().max(100).optional(),
  nb_logements: z.number().int().min(1).max(9999).optional(),
  // Commerce-specific
  type_etablissement: z.string().max(100).optional(),
  mise_aux_normes: z.boolean().optional(),
  // Assurance-specific
  numero_sinistre: z.string().max(100).optional(),
  type_sinistre: z.string().max(100).optional(),
  expert_referent: z.string().max(200).optional(),
})

export const artisanMarchesPrefsSchema = z.object({
  marches_opt_in: z.boolean(),
  marches_categories: z.array(z.string()).max(20).default([]),
  marches_work_mode: z.enum(MARCHES_WORK_MODES).default('forfait'),
  marches_tarif_journalier: z.number().min(0).max(10_000).optional().nullable(),
  marches_tarif_horaire: z.number().min(0).max(1_000).optional().nullable(),
  marches_description: z.string().max(2000).optional(),
})

export const createCandidatureSchema = z.object({
  price: z.number().min(1, 'Prix minimum 1€').max(1_000_000),
  timeline: z.string().min(1).max(200),
  description: z.string().min(10, 'Description trop courte (min 10)').max(3000),
  materials_included: z.boolean().default(false),
  // Garantie facultative : l'écran de candidature envoie null quand le champ est laissé vide.
  guarantee: z.string().max(500).optional().nullable(),
})

export const updateCandidatureStatusSchema = z.object({
  status: z.enum(['accepted', 'rejected']),
})

export { MARCHES_CATEGORIES }

// ── Wallet Scan schema ───────────────────────────────────────────────────────
export const walletScanSchema = z.object({
  fileBase64: z.string().min(10).max(10_000_000), // Max ~7.5 MB
  fileName: z.string().max(255),
  docKey: z.string().max(50),
  artisanId: z.string().uuid(),
})

// ── Save Logo schema ─────────────────────────────────────────────────────────
export const saveLogoSchema = z.object({
  base64: z.string().min(10).max(700_000), // Max ~500KB file
  field: z.enum(['logo_url', 'profile_photo_url']).default('logo_url'),
})

// ── Login Attempt schema ─────────────────────────────────────────────────────
export const loginAttemptSchema = z.object({
  email: z.string().email().max(254),
  success: z.boolean(),
  role: z.string().max(20).optional(),
  reason: z.string().max(200).optional(),
})

// ── Financial routes schemas ─────────────────────────────────────────────────

export const stripeCheckoutSchema = z.object({
  planId: z.enum(['artisan_starter', 'artisan_pro', 'syndic_essential', 'syndic_premium']),
})

export const docNumberSchema = z.object({
  // 'acompte' = série dédiée AC- (méthode pro : un compteur par type de doc,
  // l'acompte ne consomme plus la séquence FACT-). Cf. migration 20260601.
  docType: z.enum(['devis', 'facture', 'avoir', 'acompte']),
  year: z.number().int().min(2024).max(2100).optional(),
})

export const walletSyncSchema = z.object({
  docKey: z.string().min(1).max(50),
  hasDocument: z.boolean().optional(),
  expiryDate: z.string().max(20).optional().nullable(),
})

// ── Artisan Payment Info schema ──────────────────────────────────────────────
export const artisanPaymentInfoSchema = z.object({
  paiement_modes: z.array(z.record(z.string(), z.unknown())).max(10),
  paiement_mention_devis: z.boolean().optional().default(true),
  paiement_mention_facture: z.boolean().optional().default(true),
})

// ── Artisan Absence schema (POST) ──────────────────────────────────────────
export const artisanAbsencePostSchema = z.object({
  artisan_id: z.string().uuid(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  reason: z.string().max(500).optional(),
  label: z.string().max(200).optional(),
})

// ── Referral Click schema ──────────────────────────────────────────────────
export const referralClickSchema = z.object({
  code: z.string().min(4).max(12),
  source: z.string().max(50).optional(),
})

// ── Referral Signup schema ─────────────────────────────────────────────────
export const referralSignupSchema = z.object({
  code: z.string().min(4).max(12),
  artisan_id: z.string().uuid(),
  user_id: z.string().uuid(),
})

// ── Inscription artisan sans session (app/api/pro/register/*-artisan) ──────
// L'artisan filleul est retrouvé côté serveur à partir de user_id.
export const parrainageArtisanSchema = referralSignupSchema.pick({ code: true, user_id: true })
export const motifsArtisanSchema = z.object({
  user_id: z.string().uuid(),
})

// ── Declaration Sociale schema ─────────────────────────────────────────────
export const declarationSocialeSchema = z.object({
  action: z.enum(['configurer', 'marquer_declaree']),
  // Configurer fields
  type_activite: z.string().max(100).optional(),
  periodicite: z.string().max(50).optional(),
  acre_actif: z.boolean().optional(),
  acre_date_fin: z.string().max(20).optional().nullable(),
  // Marquer déclarée fields
  periode_label: z.string().max(50).optional(),
  date_debut: z.string().max(20).optional(),
  date_fin: z.string().max(20).optional(),
  ca_periode: z.number().min(0).max(10_000_000).optional(),
  taux_applique: z.number().min(0).max(1).optional(),
  cotisations_estimees: z.number().min(0).max(10_000_000).optional(),
  date_limite: z.string().max(20).optional(),
})

// ── Service Etapes schema ──────────────────────────────────────────────────
export const serviceEtapesPostSchema = z.object({
  service_id: z.string().uuid(),
  action: z.string().max(50).optional(),
  designation: z.string().max(500).optional(),
  ordre: z.union([
    z.number().int(),
    z.array(z.object({ id: z.string().uuid(), ordre: z.number().int() })),
  ]).optional(),
})

export const serviceEtapesPatchSchema = z.object({
  id: z.string().uuid(),
  service_id: z.string().uuid(),
  designation: z.string().max(500).optional(),
  ordre: z.number().int().optional(),
})

// ── Rapport IA schema ──────────────────────────────────────────────────────
export const rapportIaSchema = z.object({
  booking_id: z.string().uuid(),
  langue: z.enum(['fr', 'pt']).optional().default('fr'),
  // Jour de la fin de l'intervention, à l'heure du téléphone.
  jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').refine(estDateIsoValide, 'Date invalide').optional(),
  description: z.string().max(10_000).optional(),
})

// ── Pro Channel schema ─────────────────────────────────────────────────────
export const proChannelSchema = z.object({
  artisan_id: z.string().uuid(),
  target_artisan_id: z.string().uuid().optional(),
  content: z.string().max(5000).optional(),
  type: z.string().max(50).optional(),
})

// ── Simulateur Travaux schema ──────────────────────────────────────────────
export const simulateurTravauxSchema = z.object({
  messages: z.array(z.object({
    // SÉCURITÉ : 'system' interdit — le system prompt vit côté serveur
    // (SimulateurChat.tsx n'envoie que user/assistant)
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).min(1).max(30),
})

// ── Copro AI schema ────────────────────────────────────────────────────────
// SÉCURITÉ : systemPrompt client supprimé + role 'system' interdit (injection
// de prompt — le system prompt vit côté serveur ; audit 2026-06-10).
export const coproAiSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).min(1).max(30),
  stream: z.boolean().optional(),
  // Langue de l'espace (fr, pt…) : choisit seulement la langue du prompt
  // serveur, jamais son contenu.
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
  // Super admin seulement : e-mail de la fiche de son cabinet dont Fixy décrit
  // l'espace (démonstration). Ignoré pour tout autre compte.
  email: strictEmail.optional(),
})

// ── Fixy Chat schema ───────────────────────────────────────────────────────
export const fixyChatSchema = z.object({
  message: z.string().min(1).max(5000),
  role: z.string().max(50).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  conversation_history: z.array(z.object({
    // SÉCURITÉ : 'system' interdit — le system prompt vit côté serveur
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).max(30).optional(),
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
  stream: z.boolean().optional(),
})

// ── Tracking Update schema ─────────────────────────────────────────────────
export const trackingUpdateSchema = z.object({
  token: z.string().min(1).max(100),
  status: z.string().max(50),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
})

// ── Email Agent Action schema ──────────────────────────────────────────────
export const emailAgentActionSchema = z.object({
  action: z.string().min(1).max(50),
  email_id: z.string().max(200).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
})

// ── Artisan Photos schema ──────────────────────────────────────────────────
export const artisanPhotosSchema = z.object({
  artisan_id: z.string().uuid(),
  photo_url: z.string().max(2_000_000).optional(),
  photo_base64: z.string().max(2_000_000).optional(),
  description: z.string().max(500).optional(),
  category: z.string().max(100).optional(),
})

// ── Syndic Send Email schema ────────────────────────────────────────────────
export const syndicSendEmailSchema = z.object({
  template: z.enum(['unpaid_reminder', 'ag_invitation', 'intervention', 'team_invite', 'generic']),
  recipients: z.union([
    z.object({ email: z.string().email(), name: z.string().max(200) }),
    z.array(z.object({ email: z.string().email(), name: z.string().max(200) })).max(100),
  ]),
  params: z.record(z.string(), z.unknown()).optional(),
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
})

// ── Syndic Notify Artisan schema ───────────────────────────────────────────
export const syndicNotifyArtisanSchema = z.object({
  artisan_id: z.string().uuid(),
  syndic_id: z.string().uuid().optional(),
  type: z.string().max(50).optional().default('new_mission'),
  title: z.string().min(1).max(200),
  body: z.string().max(5000).optional(),
  data_json: z.record(z.string(), z.unknown()).optional(),
})

// ── Syndic Coproprios schema ───────────────────────────────────────────────
export const syndicCoproprioPOSTSchema = z.object({
  nom: z.string().min(1).max(200),
  prenom: z.string().max(200).optional(),
  email: z.string().email().optional(),
  telephone: z.string().max(20).optional(),
  immeuble_id: z.string().uuid().optional(),
  fraction: z.string().max(20).optional(),
  batiment: z.string().max(100).optional(),
  etage: z.string().max(20).optional(),
  est_proprietaire: z.boolean().optional(),
  tantiemes: z.number().int().min(0).optional(),
})

// ── Syndic Assemblees schema ───────────────────────────────────────────────
export const syndicAssembleeSchema = z.object({
  titre: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  heure: z.string().regex(/^\d{2}:\d{2}$/, 'Format: HH:MM').optional(),
  lieu: z.string().max(500).optional(),
  type: z.string().max(50).optional(),
  immeuble_id: z.string().uuid().optional(),
  description: z.string().max(5000).optional(),
  ordre_du_jour: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
})

// ── Syndic Max AI schema ───────────────────────────────────────────────────
export const syndicMaxAiSchema = z.object({
  message: z.string().min(1).max(5000),
  syndic_context: z.record(z.string(), z.unknown()).optional(),
  conversation_history: z.array(z.object({
    // SÉCURITÉ : 'system' interdit — le system prompt vit côté serveur
    role: z.enum(['user', 'assistant']),
    content: z.string().max(10000),
  })).max(50).optional(),
  stream: z.boolean().optional(),
  locale: z.string().max(5).optional(),
  // Fiche affichée (compte à plusieurs lots) : Fixy décrit ce lot, pas le premier.
  lot: z.string().uuid().optional(),
})

// ── Syndic Mission Report schema ───────────────────────────────────────────
export const syndicMissionReportSchema = z.object({
  syndic_id: z.string().uuid(),
  artisan_id: z.string().uuid(),
  artisan_nom: z.string().max(200).optional(),
  mission_id: z.string().uuid().optional().nullable(),
  immeuble: z.string().max(500).optional(),
  type_travaux: z.string().max(200).optional(),
  description: z.string().max(5000).optional(),
  photos_before: z.array(z.string()).max(10).optional(),
  photos_after: z.array(z.string()).max(10).optional(),
  signature_svg: z.string().max(50000).optional(),
  gps_lat: z.number().min(-90).max(90).optional().nullable(),
  gps_lng: z.number().min(-180).max(180).optional().nullable(),
  started_at: z.string().max(50).optional(),
  completed_at: z.string().max(50).optional(),
  booking_id: z.string().uuid().optional().nullable(),
})

// ── Syndic Invite schema ───────────────────────────────────────────────────
export const syndicInviteSchema = z.object({
  token: z.string().min(1).max(200),
  password: z.string().min(8).max(200),
})

// ── Pro Team Invite schema ─────────────────────────────────────────────────
export const proTeamInviteSchema = z.object({
  email: strictEmail,
  full_name: z.string().min(1, 'Nom requis').max(200),
  phone: z.string().max(30).optional(),
  memberRole: z.enum(['GERANT', 'CONDUCTEUR_TRAVAUX', 'CHEF_CHANTIER', 'SECRETAIRE', 'COMPTABLE', 'OUVRIER']),
  // Catégorie professionnelle affichée (titre libre) : bornée ici, ramenée à sa forme enregistrée par
  // normaliserCategorie (lib/equipe/categorie-professionnelle.ts), qui refuse aussi les caractères de contrôle.
  job_title: z.string().max(200).nullable().optional(),
  assigned_chantiers: z.array(z.string().uuid()).max(50).optional(),
  permissionOverrides: z.array(z.object({
    module_id: z.string().max(50),
    access_level: z.enum(['FULL', 'READ', 'NONE']),
  })).max(50).optional(),
})

// ── Pro Team Invite Accept schema ──────────────────────────────────────────
// Le mot de passe est soit celui d'un compte existant (aucune règle : choisi avant celle-ci), soit celui d'un compte à
// créer : la règle de lib/equipe/mot-de-passe-invitation.ts s'applique alors côté serveur, une fois l'état du compte connu.
export const proInviteAcceptSchema = z.object({
  token: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
})

// ── Pro Team Permissions Update schema ─────────────────────────────────────
export const proPermissionsUpdateSchema = z.object({
  member_id: z.string().uuid(),
  permissions: z.array(z.object({
    module_id: z.string().max(50),
    access_level: z.enum(['FULL', 'READ', 'NONE']),
  })).max(50),
})

// ── Syndic Import Gecond schema ────────────────────────────────────────────
export const syndicImportGecondSchema = z.object({
  action: z.enum(['parse', 'import']),
  csvContent: z.string().max(5_500_000).optional(),
  immeubleName: z.string().max(500).optional(),
  createImmeuble: z.boolean().optional(),
})

// ── Pro Channel schema ─────────────────────────────────────────────────────
// Types de message que l'écran « Canal Pro » envoie ou sait afficher
// (components/dashboard/CanalProSection.tsx, MSG_TYPE_ICONS) : aucun autre n'est accepté.
export const TYPES_MESSAGE_CANAL_PRO = [
  'text', 'voice', 'voice_location', 'voice_status', 'voice_alert', 'voice_devis', 'file', 'photo', 'rapport', 'devis',
] as const

export const proChannelPostSchema = z.object({
  content: z.string().max(5000).optional(),
  contact_id: z.string().uuid().optional(),
  type: z.enum(TYPES_MESSAGE_CANAL_PRO).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

// ── Tracking Update schema ─────────────────────────────────────────────────
export const trackingUpdatePostSchema = z.object({
  // Jeton de suivi au format réellement émis (lib/security/tracking-token.ts) : il sert de nom
  // d'objet Storage, tout autre texte est refusé avant toute construction de chemin.
  token: z.string().regex(TRACKING_TOKEN_PATTERN, 'Token invalide'),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  status: z.string().max(50).optional(),
  artisanNom: z.string().max(200).optional(),
  artisanInitiales: z.string().max(10).optional(),
  missionTitre: z.string().max(500).optional(),
  missionAdresse: z.string().max(500).optional(),
  photos: z.array(z.string()).max(20).optional(),
  startedAt: z.string().max(50).optional(),
})

// ── Email Agent Action schema ──────────────────────────────────────────────
export const emailAgentActionPostSchema = z.object({
  action: z.string().min(1).max(50),
  email_id: z.string().max(200),
  syndic_id: z.string().uuid(),
  note: z.string().max(5000).optional(),
})

// ── Artisan Photos POST schema ─────────────────────────────────────────────
export const artisanPhotosPostSchema = z.object({
  artisan_id: z.string().uuid(),
  photo_base64: z.string().min(10).max(2_000_000).optional(),
  description: z.string().max(500).optional(),
  category: z.string().max(100).optional(),
})

// ── Portugal Fiscal schemas ────────────────────────────────────────────────
export const ptFiscalSeriesSchema = z.object({
  seriesPrefix: z.string().max(20).optional(),
  docType: z.string().min(1).max(10),
  validationCode: z.string().min(1).max(100),
  fiscalYear: z.number().int().min(2024).max(2100),
  fiscalSpace: z.string().max(10).optional(),
})

export const ptFiscalRegisterDocSchema = z.object({
  docType: z.string().min(1).max(50),
  issuerNIF: z.string().min(1).max(20),
  issuerName: z.string().max(200).optional(),
  issuerAddress: z.string().max(500).optional(),
  issuerCity: z.string().max(200).optional(),
  issuerPostalCode: z.string().max(20).optional(),
  clientNIF: z.string().max(20).optional(),
  clientName: z.string().max(200).optional(),
  clientAddress: z.string().max(500).optional(),
  clientCity: z.string().max(200).optional(),
  clientPostalCode: z.string().max(20).optional(),
  clientCountry: z.string().max(5).optional(),
  fiscalSpace: z.string().max(10).optional(),
  lines: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),
  isSimplified: z.boolean().optional(),
})

// ── String sanitizer (XSS prevention) ────────────────────────────────────────
// Strips all HTML tags to prevent XSS (no jsdom/DOMPurify — server-safe)
export function sanitizeHtml(s: string): string {
  return s.replace(/<[^>]*>/g, '').trim()
}

// ── Helper: validate and return typed result ─────────────────────────────────
export function validateBody<T>(schema: z.ZodSchema<T>, data: unknown):
  { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(data)
  if (result.success) return { success: true, data: result.data }
  const messages = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')
  return { success: false, error: messages }
}

// ── Admin API schemas ─────────────────────────────────────────────────────────

// GET /api/admin/users — query params
export const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  role: z.string().max(50).default(''),
  search: z.string().max(200).default(''),
})

// GET /api/admin/subscriptions — query params
export const adminSubscriptionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  plan: z.string().max(50).default(''),
  status: z.string().max(50).default(''),
})

// GET /api/admin/kyc — query params
export const adminKycQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.string().max(50).default('pending'),
})

// PATCH /api/admin/kyc — approve or reject
export const adminKycPatchSchema = z.object({
  artisan_id: z.string().uuid('artisan_id must be a valid UUID'),
  action: z.enum(['approve', 'reject']),
  rejection_reason: z.string().max(2000).optional(),
}).refine(
  (data) => data.action !== 'reject' || (data.rejection_reason && data.rejection_reason.length > 0),
  { message: 'rejection_reason is required when action is reject', path: ['rejection_reason'] }
)

// GET /api/admin/setup — query params
export const adminSetupQuerySchema = z.object({
  step: z.enum(['tables', 'admin', 'insurance', 'all']).default('all'),
})

// POST /api/admin/init-team-table — body
export const adminInitTeamTableSchema = z.object({
  cabinet_id: z.string().uuid('cabinet_id must be a valid UUID'),
  user_id: z.string().uuid('user_id must be a valid UUID').optional().nullable(),
  email: strictEmail,
  full_name: z.string().max(200).default(''),
  role: z.string().max(50).default('syndic_tech'),
})

// ── BTP Sous-traitance — création d'offre ────────────────────────────────────
export const createSousTraitanceOffreSchema = z.object({
  // Infos publieur (entreprise BTP)
  btp_company_id: z.string().min(1).max(200),
  btp_company_name: z.string().min(2).max(200),
  publisher_user_id: z.string().uuid(),
  publisher_name: z.string().min(2).max(200),
  publisher_email: strictEmail,
  publisher_phone: z.string().max(20).optional(),

  // Détails de la mission
  title: z.string().min(5).max(200),
  description: z.string().min(20).max(5000),
  category: z.string().min(1).max(100),
  mission_type: z.enum(['sous_traitance_complete', 'renfort_equipe']),

  // Localisation
  location_city: z.string().min(2).max(200),
  location_postal: z.string().max(10).optional(),
  location_address: z.string().max(500).optional(),

  // Dates
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD').optional(),
  duration_text: z.string().max(200).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format: YYYY-MM-DD'),

  // Budget
  budget_min: z.number().min(0).max(10_000_000).optional().nullable(),
  budget_max: z.number().min(0).max(10_000_000).optional().nullable(),

  // Exigences
  nb_intervenants_souhaite: z.number().int().min(1).max(100).optional(),
  require_rc_pro: z.boolean().default(false),
  require_decennale: z.boolean().default(false),
  require_qualibat: z.boolean().default(false),

  // Urgence & photos
  urgency: z.enum(['normal', 'urgent', 'emergency']).default('normal'),
  photos: z.array(z.string().url()).max(10).default([]),
  // Pays (FR/PT) — déduit du code postal si absent
  pays: z.enum(['FR', 'PT']).optional(),
})

// ── BTP Sous-traitance — candidature artisan ─────────────────────────────────
export const createSousTraitanceCandidatureSchema = z.object({
  marche_id: z.string().uuid(),
  artisan_id: z.string().uuid(),
  artisan_user_id: z.string().uuid(),
  artisan_company_name: z.string().max(200).optional(),
  artisan_rating: z.number().min(0).max(5).optional(),
  artisan_phone: z.string().max(20).optional(),
  price: z.number().min(0).max(10_000_000),
  timeline: z.string().min(1).max(100),
  description: z.string().min(10).max(3000),
  disponibilites: z.string().max(500).optional(),
  experience_years: z.number().int().min(0).max(50).optional(),
  materials_included: z.boolean().default(false),
  guarantee: z.string().max(500).optional(),
})

// ── Verification routes schemas ──────────────────────────────────────────────

export const verifySiretQuerySchema = z.object({
  siret: z.string().min(1, 'SIRET requis').max(20),
})

export const verifyNifQuerySchema = z.object({
  nif: z.string().min(1, 'NIF obrigatório').max(15),
})

export const verifyIdFormSchema = z.object({
  nom: z.string().min(1, 'Nom requis').max(200),
  prenom: z.string().min(1, 'Prénom requis').max(200),
})

export const verifyKbisFormSchema = z.object({
  market: z.enum(['fr_artisan', 'fr_btp', 'pt_artisan'], {
    error: 'Paramètre market invalide. Valeurs acceptées : fr_artisan, fr_btp, pt_artisan',
  }),
})

// ── Email Agent Classify schema ──────────────────────────────────────────────
export const emailAgentClassifySchema = z.object({
  from: z.string().max(500).optional(),
  subject: z.string().max(1000).optional(),
  body: z.string().max(50000).optional(),
})

// ── Email Agent Callback schema (OAuth GET query params) ─────────────────────
export const emailAgentCallbackSchema = z.object({
  code: z.string().max(2000).optional(),
  state: z.string().max(500).optional(),
  error: z.string().max(200).optional(),
})

// Retour OAuth Microsoft : codes d'autorisation longs, description d'erreur AADSTS,
// retour du consentement administrateur (admin_consent=True&tenant=…).
export const emailAgentCallbackMicrosoftSchema = z.object({
  code: z.string().max(8000).optional(),
  state: z.string().max(500).optional(),
  error: z.string().max(200).optional(),
  error_description: z.string().max(4000).optional(),
  admin_consent: z.string().max(10).optional(),
  tenant: z.string().max(100).optional(),
})

// ── Email Agent Connect schema (GET query params) ────────────────────────────
// provider : boîte à connecter (Gmail / Google Workspace par défaut, Outlook / Microsoft 365).
export const emailAgentConnectSchema = z.object({
  token: z.string().max(5000).optional(),
  provider: z.enum(['gmail', 'microsoft']).optional().default('gmail'),
})

// DELETE /api/email-agent/connect : purger=1 efface aussi les e-mails analysés (hors démo).
export const emailAgentDisconnectSchema = z.object({
  purger: z.enum(['0', '1', 'true', 'false']).optional(),
})

// ── Email Agent OCR schema ───────────────────────────────────────────────────
export const emailAgentOcrSchema = z.object({
  image_base64: z.string().min(1, 'image_base64 requis').max(14_000_000),
  mime_type: z.string().max(100).optional().default('image/jpeg'),
})

// ── Availability Services POST schema ──────────────────────────────────────
export const availabilityServicesSchema = z.object({
  artisan_id: z.string().uuid('artisan_id doit être un UUID valide'),
  dayServices: z.record(z.string(), z.array(z.string())),
})

// ── Seed Motifs POST schema ───────────────────────────────────────────────
export const seedMotifsSchema = z.object({
  artisan_id: z.string().uuid('artisan_id doit être un UUID valide'),
  categories: z.array(z.string().max(100)).min(1, 'Au moins une catégorie requise').max(50),
})

// ── Artisan Photos PATCH schema ───────────────────────────────────────────
export const artisanPhotosPatchSchema = z.object({
  photo_id: z.string().uuid('photo_id doit être un UUID valide'),
  booking_id: z.string().uuid().nullable().optional(),
  label: z.string().max(200).optional(),
})

// ── Email Agent Poll GET schema (query params) ──────────────────────────────
export const emailAgentPollGetSchema = z.object({
  syndic_id: z.string().uuid('syndic_id doit être un UUID valide').optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  urgence: z.enum(['haute', 'moyenne', 'basse']).optional(),
  statut: z.string().max(50).optional(),
})

/** UUID v4 format validator for URL parameters */
export const VALID_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

// ── Devis/Facture status enums + machine d'état ─────────────────────────────
// Enums DB authoritatifs (cf. migrations 038 + 079 + 086). Toute transition
// non listée dans canTransition() est rejetée par le trigger PG.
// FR-V7 : ajout de 'accepted' (acceptation manuelle artisan, sans signature)
// et 'rejected' (refus explicite du client). 'signed' reste pour signature
// électronique canvas.
export const devisStatusEnum = z.enum(['draft', 'sent', 'signed', 'accepted', 'rejected', 'expired', 'cancelled'])
// 'draft' ajouté (migration 20260602) : modèle pro Stripe — un brouillon de
// facture est un VRAI draft (sans numéro, non hashé, exclu des agrégats), émis
// via draft→pending au moment de la validation (numéro + hash-chain attribués).
export const factureStatusEnum = z.enum(['draft', 'pending', 'paid', 'overdue', 'cancelled', 'refunded'])
export type DevisStatus = z.infer<typeof devisStatusEnum>
export type FactureStatus = z.infer<typeof factureStatusEnum>

const DEVIS_TRANSITIONS: Record<DevisStatus, ReadonlyArray<DevisStatus>> = {
  draft: ['sent', 'cancelled'],
  sent: ['signed', 'accepted', 'rejected', 'expired', 'cancelled'],
  signed: ['cancelled'],
  accepted: ['cancelled'],
  rejected: [],
  expired: [],
  cancelled: [],
}

const FACTURE_TRANSITIONS: Record<FactureStatus, ReadonlyArray<FactureStatus>> = {
  draft: ['pending', 'cancelled'],
  pending: ['paid', 'overdue', 'cancelled'],
  paid: ['refunded', 'cancelled'],
  overdue: ['paid', 'cancelled'],
  refunded: [],
  cancelled: [],
}

/** Returns true if the given status transition is allowed. Idempotent (same → same = true). */
export function canTransition(current: string, next: string, docType: 'devis' | 'facture'): boolean {
  if (current === next) return true
  if (docType === 'devis') {
    const map = DEVIS_TRANSITIONS as Record<string, ReadonlyArray<string>>
    return Boolean(map[current]?.includes(next))
  }
  const map = FACTURE_TRANSITIONS as Record<string, ReadonlyArray<string>>
  return Boolean(map[current]?.includes(next))
}

/** Returns true if the status is terminal (no further transitions allowed). */
export function isTerminalStatus(status: string, docType: 'devis' | 'facture'): boolean {
  if (docType === 'devis') return status === 'expired' || status === 'cancelled' || status === 'rejected'
  return status === 'refunded' || status === 'cancelled'
}

// ── Devis/Facture sync POST schema (server-side endpoint) ─────────────────────
// Payload : { docType, artisanId, doc } où `doc` est l'objet localStorage complet.
// passthrough() preserve les champs additionnels (raw_data restauration cross-device).
export const devisSyncSchema = z.object({
  docType: z.enum(['devis', 'facture']),
  artisanId: z.string().uuid('artisanId doit être un UUID valide'),
  doc: z.object({
    // Identité STABLE de la ligne (méthode pro Stripe/QuickBooks) : UUID généré
    // client-side à la création, stable sur tout le cycle brouillon → émis.
    // Sert de clé d'upsert (onConflict='id'). Optionnel pour rétro-compat des
    // docs legacy sans id local (identité par numero, voir route). Le route
    // exige id OU docNumber (au moins une identité non vide).
    //
    // NE PAS valider en .uuid() ici : les docs LEGACY portent un id horodaté
    // Date.now() (ex "1779539827817") ou vide ("" / null). Les rejeter cassait
    // la sync de TOUS les docs legacy (« doc.id: id doit être un UUID valide » —
    // même classe de bug que clientEmail/chantierId ci-dessous). La route
    // (app/api/devis/sync/route.ts) ne retient `id` comme clé d'upsert que s'il
    // passe isStableDocId() (UUID), sinon elle retombe sur `docNumber`.
    id: z.union([z.string().max(64), z.null()]).optional(),
    // docNumber : OPTIONNEL/nullable. Un brouillon n'a pas de numéro tant qu'il
    // n'est pas validé — le numéro légal est tiré de next_doc_number à l'émission.
    docNumber: z.union([z.string().max(100), z.literal(''), z.null()]).optional(),
    docType: z.enum(['devis', 'facture']).optional(),
    clientName: z.string().max(500).optional(),
    // clientEmail : accepte email valide OU chaîne vide (cas fréquent : le
    // client n'a pas d'email saisi) OU null/undefined. Avant fix 04/05/2026 :
    // .email() rejetait "" → 400 « doc.clientEmail: email invalide » sur
    // tout devis sans email client. Sync DB échouait silencieusement, devis
    // restaient en localStorage uniquement.
    clientEmail: z.union([
      z.string().email('email invalide'),
      z.literal(''),
      z.null(),
    ]).optional(),
    // chantierId : accepte UUID OU chaîne vide OU null. Même problème
    // potentiel : si le form envoie "" au lieu de null, validation casse.
    chantierId: z.union([
      z.string().uuid('chantierId doit être un UUID valide'),
      z.literal(''),
      z.null(),
    ]).optional(),
    status: z.string().max(50).optional(),
    lines: z.array(z.unknown()).optional(),
    materialLines: z.array(z.unknown()).optional(),
    fraisLines: z.array(z.unknown()).optional(),
    fraisAnnexes: z.array(z.unknown()).optional(),
    // Régime TVA — par doc (distinct de settings_btp.regime_tva qui désigne
    // le régime fiscal de la société). Trois valeurs légales :
    //   classique           : TVA collectée par taux (assujetti normal)
    //   franchise_293b      : CGI art. 293 B (abrogé 1er sept 2026)
    //   autoliquidation_btp : CGI art. 283, 2 nonies (sous-traitance BTP)
    regimeTva: z.enum(['classique', 'franchise_293b', 'autoliquidation_btp']).optional(),
    clientType: z.enum(['particulier', 'professionnel']).optional(),
    clientSiren: z.string().max(20).optional(),
    tvaIntraEmetteur: z.string().max(50).optional(),
    tvaIntraPreneur: z.string().max(50).optional(),
    // Avoir : si rempli, ce doc est un avoir sur la facture référencée.
    avoirDeFactureId: z.union([
      z.string().uuid('avoirDeFactureId doit être un UUID valide'),
      z.literal(''),
      z.null(),
    ]).optional(),
    // Numéro du document d'origine (avoir : facture annulée ; acompte : devis). La route y cherche la facture d'un
    // avoir et le cite dans sa réponse : longueur bornée comme docNumber.
    parentInvoiceNumber: z.union([z.string().max(100), z.null()]).optional(),
  }).passthrough(),
  // Renvoi d'un document resté dans le navigateur : la route n'écrit que s'il n'est pas déjà enregistré (ou s'il ne
  // l'est qu'en brouillon). Voir app/api/devis/sync/route.ts.
  creationSeulement: z.boolean().optional(),
})

// ── Document cancel POST schema (FR-V1) ─────────────────────────────────────
// Annulation d'un devis ou facture émis. La raison est conservée comme preuve
// fiscale (Code commerce L123-22). Identification par numero (clé naturelle
// connue côté UI) ; l'API résout le UUID via numero + artisan_user_id.
// `id` : identifiant du document dans le navigateur (UUID, lib/devis-utils.isStableDocId), envoyé quand il est stable.
// La ligne trouvée par numéro doit le porter, sinon rien n'est annulé (un autre document a ce numéro, 18/12/2026).
export const documentCancelSchema = z.object({
  docType: z.enum(['devis', 'facture']),
  numero: z.string().min(1, 'numero requis').max(100),
  reason: z.string().min(5, 'Raison trop courte (5 caractères min)').max(500, 'Raison trop longue (500 max)'),
  // Identifiant du document dans la liste : UUID, ou horodatage historique (isLegacyDocId, lib/devis-utils.ts).
  id: z.string().regex(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{10,16})$/i).optional(),
})

// ── Devis status update POST schema (FR-V7) ─────────────────────────────────
// L'artisan marque manuellement un devis comme accepté ou refusé (cas où le
// client a répondu hors ligne : appel téléphonique, accord en personne, email).
// Pour signature électronique avec canvas, utiliser /api/devis-sign.
export const devisStatusUpdateSchema = z.object({
  numero: z.string().min(1, 'numero requis').max(100),
  newStatus: z.enum(['accepted', 'rejected', 'expired']),
  reason: z.string().max(500).optional(),
})

// ── Devis / facture envoyé par e-mail (POST /api/devis/send-email) ──────────
// Le message part de l'adresse d'envoi de la plateforme vers l'adresse saisie par le professionnel : une seule
// adresse valide, un type de document connu, des champs de longueur bornée. Les bornes laissent passer tout document
// ordinaire (numéro et nom du client : celles de la synchronisation des documents, devisSyncSchema). Les champs
// facultatifs acceptent '' et null (le formulaire les envoie tels quels quand ils sont vides). La pièce jointe est
// contrôlée par la route (PDF, taille).
/** Taille maximale du PDF joint à l'e-mail, en octets : 10 Mo, la limite des dépôts de fichiers du site. */
export const TAILLE_MAX_PDF_EMAIL_OCTETS = 10 * 1024 * 1024
const texteFacultatifEmail = (longueurMax: number) => z.union([z.string().max(longueurMax), z.null()]).optional()
export const devisEnvoiEmailSchema = z.object({
  to: z.string().trim().max(254).pipe(strictEmail),
  docType: z.enum(['devis', 'facture']),
  docNumber: z.string().min(1).max(100),
  docTitle: texteFacultatifEmail(500),
  totalStr: texteFacultatifEmail(60),
  clientName: texteFacultatifEmail(500),
  companyName: texteFacultatifEmail(300),
  companyPhone: texteFacultatifEmail(60),
  pdfBase64: z.string().min(1),
  /** Langue du document joint (04/12/2026) : objet et message en portugais pour un PDF portugais. Absente : français. */
  langue: z.enum(['fr', 'pt']).optional(),
})

// ── Syndic v54 — lot features net-new (Reservas, Infrações, Enquetes, Checklists) ──
export const syndicReservaSchema = z.object({
  espaco: z.string().min(1).max(200),
  quem: z.string().max(200).optional(),
  data: z.string().max(20).optional().nullable(),
  hora: z.string().max(50).optional(),
  estado: z.enum(['confirmada', 'pendente', 'cancelada']).optional(),
  notes: z.string().max(2000).optional(),
})

export const syndicInfracaoSchema = z.object({
  tipo: z.string().min(1).max(200),
  condomino: z.string().max(200).optional(),
  edificio: z.string().max(200).optional(),
  etapa: z.enum(['sinalizada', 'analise', 'notificacao', 'multa', 'resolvida']).optional(),
  multa: z.coerce.number().min(0).optional(),
  descricao: z.string().max(5000).optional(),
})

export const syndicEnqueteSchema = z.object({
  titulo: z.string().min(1).max(300),
  descricao: z.string().max(5000).optional(),
  estado: z.enum(['ativa', 'a_decorrer', 'encerrada']).optional(),
  tipo: z.string().max(100).optional(),
  edificio: z.string().max(200).optional(),
  prazo: z.string().max(20).optional().nullable(),
  total: z.coerce.number().int().min(0).optional(),
  options: z.array(z.object({ label: z.string().max(200), votes: z.coerce.number().int().min(0) })).max(20).optional(),
  anonima: z.boolean().optional(),
})

export const syndicChecklistSchema = z.object({
  titulo: z.string().min(1).max(300),
  tipo: z.string().max(100).optional(),
  edificio: z.string().max(200).optional(),
  estado: z.enum(['em_curso', 'concluida']).optional(),
  items: z.array(z.object({ label: z.string().max(300), done: z.boolean() })).max(100).optional(),
})

// ── Syndic v54 — lot 2 « gestão » (Plano Man., Deliberações, Notif. Judiciais) ──
export const syndicPlanoManSchema = z.object({
  titulo: z.string().min(1).max(300),
  edificio: z.string().max(200).optional(),
  estado: z.enum(['preparacao', 'aprovado', 'concluido']).optional(),
  orcamento: z.coerce.number().min(0).optional(),
  anoInicio: z.coerce.number().int().min(2000).max(2100).optional().nullable(),
  periodicidade: z.string().max(100).optional(),
  descricao: z.string().max(5000).optional(),
})

export const syndicDeliberacaoSchema = z.object({
  deliberacao: z.string().min(1).max(1000),
  ag: z.string().max(200).optional(),
  responsavel: z.string().max(200).optional(),
  prazo: z.string().max(20).optional().nullable(),
  estado: z.enum(['pendente', 'em_curso', 'concluida', 'atrasada', 'bloqueada']).optional(),
  origem: z.enum(['manual', 'ia']).optional(),
})

export const syndicProcessoJudSchema = z.object({
  tipo: z.string().min(1).max(200),
  contraparte: z.string().max(200).optional(),
  processo: z.string().max(200).optional(),
  data: z.string().max(20).optional().nullable(),
  prazo: z.string().max(20).optional().nullable(),
  estado: z.enum(['ativo', 'arquivado']).optional(),
  valor: z.coerce.number().min(0).optional(),
  descricao: z.string().max(5000).optional(),
})

// ── Syndic v54 — lot 3 (Calendário Regulamentar + Contacto/campanhas) ──
export const syndicObrigacaoSchema = z.object({
  edificio: z.string().max(200).optional(),
  tipo: z.string().min(1).max(200),
  descricao: z.string().max(2000).optional(),
  prazo: z.string().max(20).optional().nullable(),
  concluido: z.boolean().optional(),
})

export const syndicCampanhaSchema = z.object({
  nome: z.string().min(1).max(300),
  tipo: z.string().max(100).optional(),
  edificio: z.string().max(200).optional(),
  destinatarios: z.coerce.number().int().min(0).optional(),
  estado: z.enum(['rascunho', 'agendada', 'enviada']).optional(),
  mensagem: z.string().max(5000).optional(),
})

// ── Syndic v54 — lot 4 (Votação Online AG) ──
export const syndicVotacaoSchema = z.object({
  titulo: z.string().min(1).max(300),
  descricao: z.string().max(5000).optional(),
  edificio: z.string().max(200).optional(),
  estado: z.enum(['aberta', 'aprovada', 'rejeitada', 'encerrada']).optional(),
  maioria: z.enum(['simples', 'qualificada', 'unanimidade']).optional(),
  artigo: z.string().max(100).optional(),
  prazo: z.string().max(20).optional().nullable(),
  permTotal: z.coerce.number().int().min(0).optional(),
  options: z.array(z.object({ label: z.string().max(200), perm: z.coerce.number().int().min(0) })).max(20).optional(),
})

// ── Syndic v54 — lot 7 (NPS Pós-Intervenção + Orçamentos & Obras) ──
export const syndicNpsSchema = z.object({
  prestador: z.string().max(200).optional(),
  condomino: z.string().max(200).optional(),
  intervencao: z.string().max(300).optional(),
  tipo: z.string().max(100).optional(),
  nota: z.coerce.number().int().min(0).max(10),
  comentario: z.string().max(2000).optional(),
})

export const syndicObraSchema = z.object({
  titulo: z.string().min(1).max(300),
  tipo: z.string().max(100).optional(),
  descricao: z.string().max(2000).optional(),
  local: z.string().max(300).optional(),
  prazo: z.string().max(20).optional().nullable(),
  estado: z.enum(['orcamentacao', 'aprovacao_ag', 'execucao', 'concluida']).optional(),
  orcamento: z.coerce.number().min(0).optional(),
  empresa: z.string().max(200).optional(),
  numOrcamentos: z.coerce.number().int().min(0).optional(),
})

// ── Syndic v54 — lot 8 (Planeamento — eventos) ──
export const syndicEventoSchema = z.object({
  titulo: z.string().min(1).max(200),
  dia: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']).optional(),
  horaInicio: z.string().max(10).optional(),
  horaFim: z.string().max(10).optional(),
  tipo: z.enum(['gold', 'sage', 'amber', 'rust', 'green']).optional(),
  responsavel: z.string().max(200).optional(),
  edificio: z.string().max(200).optional(),
})
