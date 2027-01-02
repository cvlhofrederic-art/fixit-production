// tests/components/suppression-compte-page-publique.test.tsx
//
// Page publique de suppression du compte Vitfix Pro, exigée par Google Play (décision de Frédéric du 26/11/2026 ;
// https://support.google.com/googleplay/android-developer/answer/13327111) : components/legal/SuppressionCompte.tsx,
// servie en français sous /fr/confidentialite/suppression-compte/ (app/(commun), par réécriture) et en portugais sous
// /pt/privacidade/eliminar-conta/ (app/pt). Vérifié ici :
// - servie sans connexion : le middleware la laisse passer, sans lire de session ;
// - complète : l'appli (Vitfix Pro) et l'éditeur (Vitfix) nommés, les étapes en tête avec les libellés réels des
//   réglages et de la page « Mes données » (locales/*.json) et le mot de confirmation que cette page attend, un lien vers
//   elle, l'e-mail contact@vitfix.io et aucune autre adresse, ce qui est effacé, ce qui est gardé et combien de temps
//   (30 jours de la politique de confidentialité, 10 ans pour les devis et factures), le cas d'un compte qui en détient ;
// - exacte (relecture adverse du 26/11/2026 ; fichiers du stockage le 27/11/2026, puis relectures et contrôle final) :
//   dits effacés, les fichiers du compte (photo de profil, logo, photos de chantier, Conformité et Références chantiers
//   nommés comme dans les menus du tableau de bord V5, rendus ici côté BTP et côté artisan, et de l'espace mobile,
//   justificatifs d'inscription) et ses sessions de suivi GPS avec ce qu'elles contiennent, que la route efface
//   (lib/suppression-compte-fichiers.ts), le support effaçant les plus anciens fichiers après vérification ; la copie
//   qu'un cache peut garder, bornée (24 heures, un an pour une photo ou un logo plus ancien : durées de cache des envois,
//   lib/storage/images-artisan.ts et lib/storage/dossiers-depot.ts) ; jamais dits effacés : charges fixes (elles bloquent
//   la suppression), pièces jointes, rapports remis à un syndic, l'ancienne limite « dernières 24 heures » du suivi GPS ;
//   gardés, avec leur durée et leur raison, et rien d'autre : devis et factures et leur numérotation (10 ans), les autres
//   pièces comptables d'une société (10 ans), ce qui est à la société d'un salarié (photos de ses chantiers, logo ou photo
//   changés dans Mon profil, fiche d'équipe, pointages et leur position ; ses Références et sa Conformité dites effacées),
//   le journal de sécurité (1 an), qui ne nomme que les opérations que l'appli y écrit ; plus aucune catégorie que la
//   production ne contient pas (relevé du 27/11/2026 : anciennes sessions de suivi, pièces jointes, anciennes versions
//   de fichiers) ; demande par e-mail et refus : effacement des fichiers dans les 30 jours, sans autre réserve ; refus
//   étendu aux données de chantier d'une société et à toute table en ON DELETE RESTRICT sur le compte ;
// - relectures adverses du 28/11/2026 : hors de « Ce qui est conservé », aucune phrase ne dit garder ou ne pas effacer
//   autre chose que les mentions connues (copie en cache bornée, effacement à la main, causes de refus, documents
//   conservés) ; méta-descriptions aux longueurs du dépôt ;
// - relevé de la production du 28/11/2026 (tests/helpers/cles-suppression-compte.ts) : dits effacés, la fiche de
//   particulier (ses colonnes : migration 052 et /api/bookings), les avis reçus et laissés, les déclarations sociales et
//   le parrainage ; dit conservé, le profil professionnel que désignent des devis et factures conservés (10 ans) ;
//   chaque clé qui retient le compte une fois la migration 20261128b appliquée (FERMETURE_CASCADES_28_11_2026) nommée
//   parmi les refus, devis et factures par le refus des documents ; les autres, hors de portée d'un compte ouvert à la
//   suppression en ligne, chacune prouvée : tables des syndics (C16), taux de référence qu'aucun code n'écrit, fiche de
//   particulier que la cascade du compte n'emporte jamais ;
// - relectures adverses de la cinquième passe (28/11/2026) : dits effacés, les favoris ; dits conservés comme les garde la
//   procédure du support (cas B, à valider avec le comptable) : les brouillons avec les documents, le profil de
//   l'émetteur aussi pour la seule numérotation, avec la forme juridique, le capital et les mentions d'assurance et du
//   médiateur ;
// - décisions de Frédéric du 28/11/2026 : dits effacés « vos parrainages » (celui par lequel le compte s'est inscrit
//   reste à son parrain sans rien de lui) et les rapports ; plus parmi les refus, l'avis laissé, le rapport et le message
//   envoyé (migration 20261128c : chaque clé qui retient encore le compte après les deux migrations est nommée) ; à la
//   société, les rapports et les messages d'un salarié ;
// - décision de Frédéric du 19/12/2026 (documents tenus pour une société BTP) : dits effacés pour une société, les
//   documents de ses salariés et de l'entreprise, ses notes de frais et les documents pour l'équipe de ses chantiers,
//   exactement ce que la route n'efface qu'avec le compte d'une société (dossiersDuCompte), à télécharger avant depuis
//   les écrans nommés comme dans le menu BTP (useModulesConfig) ; à la société pour un salarié, ses notes de frais et les
//   documents de sa fiche ; au refus, les « autres pièces comptables » gardées nommées ;
// - reliée à sa jumelle dans l'autre langue ; aperçu de partage (openGraph) propre à la page ;
// - jamais indexée, canonical sur elle-même, sans hreflang, hors des sitemaps ;
// - portugais européen sur la page PT.
import React from 'react'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, renderHook } from '@testing-library/react'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Metadata } from 'next'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import {
  CHEMIN_MES_DONNEES,
  CHEMIN_PAGE_SUPPRESSION,
  CHEMIN_POLITIQUE_CONFIDENTIALITE,
  LIBELLE_SUPPRIMER_MON_COMPTE,
  MOT_CONFIRMATION_SUPPRESSION,
  suppressionEnLigneOuverte,
  type LangueSuppression,
} from '@/lib/suppression-compte'
import { BTP_TABLES_ECRIVABLES } from '@/lib/btp/schema-tables-btp'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { MODULES_COMPTE } from '@/components/dashboard/menu-pro/menu-btp'
import { nomDeModuleFinal } from '@/components/dashboard/final/noms-menu'
import { dossiersDuCompte } from '@/lib/suppression-compte-fichiers'
import {
  BLOQUANTES_APRES_MIGRATIONS_B_C, CLES_PRODUCTION_28_11_2026, FERMETURE_CASCADES_28_11_2026, nomCle,
} from '../helpers/cles-suppression-compte'
import PageFr, { metadata as metadataFr } from '@/app/(commun)/confidentialite/suppression-compte/page'
import PagePt, { metadata as metadataPt } from '@/app/pt/privacidade/eliminar-conta/page'
import { metadata as metadataLayoutConfidentialite } from '@/app/(commun)/confidentialite/layout'

let appelsGetUser = 0
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => {
        appelsGetUser += 1
        return { data: { user: null } }
      },
    },
  }),
}))
// Sitemap des fiches (id 4), importé avec les sitemaps FR statiques : jamais appelé ici.
vi.mock('@/lib/supabase-server-component', () => ({ createServerSupabaseClient: vi.fn() }))
// Menus du tableau de bord V5, rendus pour lire leurs libellés : leur lien « Panneau admin » lit la session du navigateur.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
  },
}))

const { middleware } = await import('@/middleware')
const { default: V5Sidebar } = await import('@/components/dashboard/V5Sidebar')
const { default: V5SidebarArtisan } = await import('@/components/dashboard/V5SidebarArtisan')

/**
 * Clés qui retiennent le compte après la migration 20261128b et que la page ne nomme pas, avec leur raison (prouvée par
 * le dernier test de ce fichier) : tables des seuls comptes fermés à la suppression en ligne (syndic, super admin :
 * décision C16) ; taux de référence, qu'aucun écran ni aucune route n'écrit ; fiche de particulier, que la cascade du
 * compte n'emporte jamais (user_id jamais rempli, aucune clé sur profiles_client.id).
 */
const CLES_HORS_PAGE: Readonly<Record<string, 'compte_ferme_c16' | 'jamais_ecrite' | 'jamais_en_cascade'>> = {
  'syndic_documents.uploaded_by': 'compte_ferme_c16', 'syndic_emails_analysed.response_approved_by': 'compte_ferme_c16',
  'syndic_pdf_generated.generated_by': 'compte_ferme_c16', 'syndic_pdf_templates.created_by': 'compte_ferme_c16',
  'syndic_missions.signalement_id': 'compte_ferme_c16',
  'ref_taux.updated_by': 'jamais_ecrite', 'ref_taux_audit.modifie_par': 'jamais_ecrite',
  'bookings.client_id': 'jamais_en_cascade', 'reviews.client_id': 'jamais_en_cascade',
}

/** Sources de l'appli (écrans, routes, bibliothèques, crochets), « chemin » → texte. */
function sourcesDeLAppli(): Map<string, string> {
  const sources = new Map<string, string>()
  for (const dossier of ['app', 'components', 'lib', 'hooks']) {
    for (const chemin of readdirSync(join(process.cwd(), dossier), { recursive: true }) as string[]) {
      const nom = `${dossier}/${chemin.replaceAll('\\', '/')}`
      if (/\.(ts|tsx)$/.test(nom)) sources.set(nom, readFileSync(join(process.cwd(), nom), 'utf8'))
    }
  }
  return sources
}

const LANGUES: ReadonlyArray<LangueSuppression> = ['fr', 'pt']
const PAGES: Record<LangueSuppression, () => React.ReactElement> = { fr: PageFr, pt: PagePt }
const METADONNEES: Record<LangueSuppression, Metadata> = { fr: metadataFr, pt: metadataPt }
const LOCALES = { fr, pt }

// Ce que la page doit dire, langue par langue (tout le reste est lu dans locales/*.json ou lib/suppression-compte.ts).
interface Attendu {
  editeur: string
  delai: string
  dixAns: string
  unAn: string
  effaceTitre: string
  conserveTitre: string
  documentsTitre: string
  /** Jamais dans « Ce qui est effacé » : la route ne les efface pas (ni limite d'âge pour le suivi GPS). */
  jamaisEfface: RegExp
  /**
   * Dits dans « Ce qui est effacé » : fichiers et sessions de suivi GPS, fiche de particulier, avis, déclarations
   * sociales et parrainage, que la route efface.
   */
  efface: string[]
  /**
   * Mention, dans « Ce qui est effacé », de chaque colonne de la fiche de particulier (profiles_client : migration 052 et
   * insertion de /api/bookings) ; null : colonne technique, sans donnée de la personne.
   */
  colonnesParticulier: Record<string, string | null>
  /**
   * Libellé, dans la section des refus, de chaque clé qui retient le compte une fois la migration 20261128b appliquée
   * (FERMETURE_CASCADES_28_11_2026.bloquantesApres, relevé de la production du 28/11/2026), devis et factures compris
   * (refus des documents) ; les autres sont dans CLES_HORS_PAGE, avec leur raison.
   */
  refusParCle: Record<string, string>
  /** Copie qu'un cache peut garder après l'effacement, bornée (fin de « Ce qui est effacé »). */
  cache: string[]
  /** Dits dans « Ce qui est conservé ». */
  conserve: string[]
  /** Durée ou raison de chacune des lignes de « Ce qui est conservé », dans l'ordre. */
  dureeOuRaison: string[]
  /**
   * Jamais dans « Ce qui est conservé » : catégories absentes de la production (relevé du 27/11/2026 : aucun objet dans
   * les seaux tracking, booking-attachments ni mission-reports) ou qui ne tenaient qu'à des fichiers orphelins.
   */
  jamaisConserve: RegExp
  /** Demande par e-mail : effacement à la main dans les 30 jours, fichiers compris. */
  emailEfface: string[]
  /** Refus de la suppression en ligne : fichiers effacés dans les 30 jours. */
  refusEfface: string[]
  /** Méta-description : dit ce qui est conservé, pas seulement ce que la loi fait conserver. */
  descriptionConserve: string
  /** Données d'une société qui bloquent aussi la suppression en ligne. */
  donneesChantier: string[]
  /**
   * Seules phrases, hors de « Ce qui est conservé », qui disent garder quelque chose ou ne pas l'effacer, dans l'ordre de
   * la page : copie en cache bornée, effacement à la main, causes de refus, documents conservés. En ajouter une, c'est
   * décider d'une conservation : elle va dans « Ce qui est conservé », avec sa durée et sa raison (Google Play).
   */
  mentionsConservation: string[]
  /** Motif d'une phrase qui dit garder ou ne pas effacer. */
  motifConservation: RegExp
  /** Opérations que le journal de sécurité garde pour un compte de l'appli ; jamais les connexions. */
  journalOperations: string
  journalSansConnexions: RegExp
  /** Libellé, dans la section des refus, de chaque table en ON DELETE RESTRICT sur le compte (migration 20260612000002). */
  tablesRestrict: Record<string, string>
  /** Longueur de la méta-description (CLAUDE.md, SEO : 150-160 en FR, 120-155 en PT). */
  description: [number, number]
  jumelle: string
  localeOg: string
}
const ATTENDU: Record<LangueSuppression, Attendu> = {
  fr: {
    editeur: 'publiée par Vitfix',
    delai: '30 jours',
    dixAns: '10 ans',
    unAn: '1 an',
    effaceTitre: 'Ce qui est effacé',
    conserveTitre: 'Ce qui est conservé, et combien de temps',
    documentsTitre: 'Si la suppression en ligne est refusée',
    jamaisEfface: /charges fixes|pièces jointes|rapports? d’intervention|dernières 24 heures|plus de 24 heures|dépenses saisies dans les chantiers|situations de travaux|retenues de garantie/i,
    efface: [
      'Vos fichiers', 'photo de profil', 'logo', 'photos de chantier', 'justificatifs d’inscription', 'Suivi GPS', 'vos sessions de suivi',
      'position', 'nom affiché', 'adresse de l’intervention', 'liens des photos', 'heure de départ', 'après avoir vérifié qu’il est bien à vous',
      'Votre profil de particulier : nom, téléphone et adresse.', 'avis reçus', 'avis laissés', 'déclarations sociales', 'parrainages',
      // Chaque catégorie des lignes « profil », « activité » et « société » (relecture adverse du 28/11/2026).
      'nom de l’entreprise', 'coordonnées', 'présentation', 'prestations', 'disponibilités', 'absences', 'réservations',
      'messages envoyés', 'notifications', 'abonnement', 'Pour une société : la liste de son équipe, ',
      // Documents tenus pour une société BTP, effacés avec elle (décision de Frédéric du 19/12/2026).
      'les documents de ses salariés et de l’entreprise (fiches de paie, contrats, attestations…)',
      'ses notes de frais avec leurs justificatifs, même rattachées à un chantier', 'les documents pour l’équipe de ses chantiers',
      'Téléchargez-les sur vitfix.io (écrans ',
      'avant de supprimer le compte ou de nous demander sa suppression : nous ne pourrons plus vous les fournir ensuite.',
      // Cinquième passe : les favoris (client_favorites), et seulement les parrainages faits par le compte (celui par
      // lequel il s'est inscrit reste à son parrain : décision de Frédéric en attente).
      'favoris', 'déclarations sociales et vos parrainages.', 'messages envoyés, rapports de chantier, notifications',
    ],
    colonnesParticulier: {
      id: null, created_at: null, updated_at: null, user_id: null,
      full_name: 'Votre profil de particulier : nom', first_name: 'Votre profil de particulier : nom', last_name: 'Votre profil de particulier : nom',
      email: 'Votre compte : adresse e-mail', phone: 'téléphone', address: 'téléphone et adresse', city: 'téléphone et adresse',
      postal_code: 'téléphone et adresse', avatar_url: 'photo de profil',
    },
    refusParCle: {
      'charges_fixes.owner_id': 'charges fixes',
      'devis.artisan_user_id': 'devis ou des factures', 'factures.artisan_user_id': 'devis ou des factures',
      'marches.publisher_user_id': 'une offre publiée', 'marches_candidatures.artisan_user_id': 'une candidature déposée sur la Bourse aux Marchés',
      'dc4_btp.owner_id': 'DC4', 'depenses_btp.owner_id': 'dépenses saisies dans les chantiers',
      'doc_sequences.artisan_user_id': 'la numérotation de ses devis et factures', 'pointages_btp.owner_id': 'pointages',
      'retenues_btp.owner_id': 'retenues de garantie', 'situations_btp.owner_id': 'situations de travaux',
      // Les chantiers du compte, effacés en cascade avec lui, retenus par ce qui les désigne sans action.
      'dc4_btp.chantier_id': 'DC4', 'devis.chantier_id': 'devis ou des factures', 'factures.chantier_id': 'devis ou des factures',
      'retenues_btp.chantier_id': 'retenues de garantie',
      'situations_btp.chantier_id': 'situations de travaux',
    },
    cache: [
      'Une copie d’un fichier effacé', 'à son ancienne adresse', 'pendant 24 heures au plus',
      'jusqu’à un an pour une photo de profil ou un logo plus anciens, enregistrés avec une durée de cache d’un an',
    ],
    conserve: [
      'Devis et factures, avec leur numérotation et leurs brouillons', 'que nous appliquons aussi aux brouillons',
      'Pour une société : ses autres pièces comptables (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie)',
      // Chantiers que désigne un document conservé (requêtes 5 et 7 de la procédure, cas B) et leurs colonnes gardées.
      'Pour une société, les chantiers auxquels se rattachent ces devis, factures et autres pièces comptables',
      'leur titre, leurs dates, leur budget, leur statut, leurs taux et montants (marge prévue, taux de TVA, montant facturé, acompte reçu, pénalité de retard) et le rayon du pointage',
      'sans client, adresse, description, équipe ni position',
      // Ce que garde la requête 7 de la procédure (cas B), assurance et médiateur compris tant que le comptable ne les a
      // pas tranchés ; la requête 0 mène au cas B un compte qui n'a que la numérotation.
      'Profil professionnel d’un compte dont les devis, les factures ou leur numérotation sont conservés',
      'le nom, la forme juridique, le capital, l’adresse et les identifiants légaux de l’émetteur',
      'les mentions de son assurance professionnelle et de son médiateur',
      'les photos et les rapports de ses chantiers', 'changés dans Mon profil', 'votre fiche dans son équipe',
      'les messages que vous avez envoyés dans ses conversations',
      'vos pointages (heures et, pour un pointage géolocalisé, position)',
      'vos notes de frais avec leurs justificatifs, les documents de votre fiche (fiches de paie, contrat, justificatifs que vous avez envoyés…)',
      'Une fois votre compte supprimé, vous n’y aurez plus accès : téléchargez avant, sur vitfix.io (écran ',
      'vos fiches de paie et vos autres documents.',
      'ajoutées aux Références de chantier', 'documents de Conformité déposés depuis votre compte sont, eux, effacés avec lui', 'Journal de sécurité',
      'adresse IP',
    ],
    dureeOuRaison: [
      '10 ans, la durée de conservation des documents comptables imposée par la loi',
      'qui figurent sur ces documents : 10 ans, comme eux',
      '10 ans, la durée de conservation des pièces comptables imposée par la loi',
      '10 ans, comme ces documents',
      'La société les gère et décide de leur durée de conservation', 'gardées pour la sécurité du service et la preuve des demandes',
    ],
    jamaisConserve: /pièces jointes|anciennes versions|Anciennes sessions|suivi GPS|18\/03\/2026|24\/04\/2026|rapports? d’intervention|syndic/i,
    emailEfface: ['Nous effaçons alors, dans les 30 jours, les données et les fichiers listés dans « Ce qui est effacé »'],
    refusEfface: ['vos autres données, vos fichiers compris, sont supprimées dans les 30 jours.'],
    descriptionConserve: 'celles qui sont conservées',
    donneesChantier: [
      'devis ou des factures', 'pointages', 'dépenses saisies dans les chantiers', 'situations de travaux', 'retenues de garantie', 'DC4', 'charges fixes',
      'la numérotation de ses devis et factures', 'Bourse aux Marchés',
    ],
    mentionsConservation: [
      'La suppression en ligne les efface aussitôt ; ce qu’elle ne peut pas effacer elle-même, notamment les fichiers les plus anciens, enregistrés hors du dossier de votre compte, notre équipe l’efface à la main dans ce délai, après avoir vérifié qu’il est bien à vous.',
      'Une copie d’un fichier effacé peut toutefois rester disponible à son ancienne adresse, dans le cache de notre hébergeur de fichiers ou d’un navigateur qui l’a déjà ouvert, pendant 24 heures au plus ; jusqu’à un an pour une photo de profil ou un logo plus anciens, enregistrés avec une durée de cache d’un an.',
      'C’est le cas d’un compte qui contient des devis ou des factures, ou des données que la suppression en ligne n’efface pas : pour une société, ses pointages, dépenses saisies dans les chantiers, situations de travaux, retenues de garantie, DC4 et charges fixes ; pour tout compte, la numérotation de ses devis et factures, une offre publiée ou une candidature déposée sur la Bourse aux Marchés.',
      'Nous traitons alors votre demande à la main : vos devis et vos factures, avec leur numérotation et les mentions de leur émetteur, et les autres pièces comptables d’une société (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie) sont conservés pendant les 10 ans qu’impose la loi, comme les chantiers auxquels ces documents se rattachent ; vos autres données, vos fichiers compris, sont supprimées dans les 30 jours.',
    ],
    motifConservation: /conserv|gard|\brest(e|ent|er|ant)\b|sauf|except|n’efface pas|pas effac|ne peut pas effacer|ne sont pas supprim/i,
    journalOperations: '(export de vos données, demande de suppression)',
    journalSansConnexions: /connexion|connect/i,
    tablesRestrict: {
      doc_sequences: 'la numérotation de ses devis et factures', situations_btp: 'situations de travaux', retenues_btp: 'retenues de garantie',
      dc4_btp: 'DC4', depenses_btp: 'dépenses saisies dans les chantiers', pointages_btp: 'pointages',
    },
    description: [150, 160],
    jumelle: 'Versão portuguesa',
    localeOg: 'fr_FR',
  },
  pt: {
    editeur: 'publicada pela Vitfix',
    delai: '30 dias',
    dixAns: '10 anos',
    unAn: '1 ano',
    effaceTitre: 'O que é eliminado',
    conserveTitre: 'O que é conservado e durante quanto tempo',
    documentsTitre: 'Se a eliminação online for recusada',
    jamaisEfface: /encargos fixos|anexos|relatórios de intervenção|últimas 24 horas|mais de 24 horas|despesas registadas nas obras|autos de medição|retenções (?:de|para) garantia/i,
    efface: [
      'Os seus ficheiros', 'fotografia de perfil', 'logótipo', 'fotografias de obra', 'documentos da inscrição', 'Seguimento GPS',
      'as suas sessões de seguimento', 'localização', 'nome apresentado', 'morada da intervenção', 'ligações das fotografias', 'hora de partida',
      'o que não consegue apagar por si só', 'depois de confirmar que lhe pertence',
      'O seu perfil de particular: nome, telefone e morada.', 'avaliações recebidas', 'avaliações deixadas',
      'declarações à Segurança Social', 'programa de recomendação',
      'nome da empresa', 'contactos', 'apresentação', 'serviços', 'disponibilidades', 'ausências', 'reservas',
      'mensagens enviadas', 'notificações', 'subscrição', 'No caso de uma empresa: a lista da sua equipa, ',
      'os documentos dos seus trabalhadores e da empresa (recibos de vencimento, contratos, declarações…)',
      'as compras da equipa registadas em Contas, mesmo quando ligadas a uma obra, com os respetivos comprovativos',
      'os documentos para a equipa das suas obras',
      'Descarregue-os em vitfix.io (ecrãs ',
      'antes de eliminar a conta ou de nos pedir que a eliminemos: depois, já não os poderemos fornecer.',
      'favoritos', 'declarações à Segurança Social e as suas referenciações no programa de recomendação.',
      'mensagens enviadas, relatórios de obra, notificações',
    ],
    colonnesParticulier: {
      id: null, created_at: null, updated_at: null, user_id: null,
      full_name: 'O seu perfil de particular: nome', first_name: 'O seu perfil de particular: nome', last_name: 'O seu perfil de particular: nome',
      email: 'A sua conta: endereço de e-mail', phone: 'telefone', address: 'telefone e morada', city: 'telefone e morada',
      postal_code: 'telefone e morada', avatar_url: 'fotografia de perfil',
    },
    refusParCle: {
      'charges_fixes.owner_id': 'encargos fixos',
      'devis.artisan_user_id': 'orçamentos ou faturas', 'factures.artisan_user_id': 'orçamentos ou faturas',
      'marches.publisher_user_id': 'uma oferta publicada', 'marches_candidatures.artisan_user_id': 'uma candidatura apresentada na Bolsa de Mercados',
      'dc4_btp.owner_id': 'DC4', 'depenses_btp.owner_id': 'despesas registadas nas obras',
      'doc_sequences.artisan_user_id': 'a numeração dos seus orçamentos e faturas', 'pointages_btp.owner_id': 'registos de ponto',
      'retenues_btp.owner_id': 'retenções de garantia', 'situations_btp.owner_id': 'autos de medição',
      'dc4_btp.chantier_id': 'DC4', 'devis.chantier_id': 'orçamentos ou faturas', 'factures.chantier_id': 'orçamentos ou faturas',
      'retenues_btp.chantier_id': 'retenções de garantia',
      'situations_btp.chantier_id': 'autos de medição',
    },
    cache: [
      'Uma cópia de um ficheiro eliminado', 'no endereço antigo do ficheiro', 'durante 24 horas, no máximo',
      'até um ano, no caso de uma fotografia de perfil ou de um logótipo mais antigos', 'duração de cache de um ano',
    ],
    conserve: [
      'Orçamentos e faturas, com a respetiva numeração e os respetivos rascunhos', 'que aplicamos também aos rascunhos',
      'No caso de uma empresa: os seus outros documentos contabilísticos (despesas registadas nas obras, autos de medição, retenções de garantia)',
      'No caso de uma empresa, as obras a que se referem esses orçamentos, faturas e outros documentos contabilísticos',
      'o título, as datas, o valor previsto, o estado, as taxas e os montantes (margem prevista, taxa de IVA, montante faturado, adiantamento recebido, penalização por atraso) e o raio do registo de ponto',
      'sem cliente, morada, descrição, equipa nem localização',
      'Perfil profissional de uma conta cujos orçamentos, faturas ou respetiva numeração são conservados',
      'o nome, a forma jurídica, o capital social, a morada e os números de identificação legal do emitente',
      'as menções do seu seguro profissional e da entidade de resolução alternativa de litígios',
      'as fotografias e os relatórios das obras da empresa', 'alterou em O meu perfil', 'a sua ficha na equipa',
      'as mensagens que enviou nas conversas da empresa',
      'os seus registos de ponto (horas e, quando o registo é feito com localização, a posição)',
      'as compras registadas em seu nome em Contas, com os respetivos comprovativos, os documentos da sua ficha (recibos de vencimento, contrato, justificativos que enviou…)',
      'Depois de eliminar a sua conta, deixará de ter acesso a eles: descarregue antes, em vitfix.io (ecrã ',
      'os seus recibos de vencimento e os outros documentos.',
      'acrescentou às Referências de obra', 'documentos de Conformidade carregados a partir da sua conta são eliminados com a sua conta',
      'Registo de segurança', 'endereço IP',
    ],
    dureeOuRaison: [
      '10 anos, o prazo de conservação dos documentos contabilísticos imposto por lei',
      'que constam desses documentos: 10 anos, tal como eles',
      '10 anos, o prazo de conservação dos documentos contabilísticos imposto por lei',
      '10 anos, tal como esses documentos',
      'É a empresa que os gere e decide durante quanto tempo os conserva', 'guardados para a segurança do serviço e como prova dos pedidos',
    ],
    jamaisConserve: /anexos|versões antigas|Sessões de seguimento|seguimento GPS|18\/03\/2026|24\/04\/2026|relatórios de intervenção|condomínio/i,
    emailEfface: ['Eliminamos então, no prazo de 30 dias, os dados e os ficheiros indicados em «O que é eliminado»'],
    refusEfface: ['os seus outros dados, incluindo os seus ficheiros, são eliminados no prazo de 30 dias.'],
    descriptionConserve: 'os que são conservados',
    donneesChantier: [
      'orçamentos ou faturas', 'registos de ponto', 'despesas registadas nas obras', 'autos de medição', 'retenções de garantia', 'DC4', 'encargos fixos',
      'a numeração dos seus orçamentos e faturas', 'Bolsa de Mercados',
    ],
    mentionsConservation: [
      'A eliminação online apaga-os de imediato; o que não consegue apagar por si só, nomeadamente os ficheiros mais antigos, guardados fora da pasta da sua conta, é apagado manualmente pela nossa equipa dentro desse prazo, depois de confirmar que lhe pertence.',
      'Uma cópia de um ficheiro eliminado pode, no entanto, continuar disponível no endereço antigo do ficheiro, na cache do nosso serviço de alojamento de ficheiros ou de um navegador que já o tenha aberto, durante 24 horas, no máximo; até um ano, no caso de uma fotografia de perfil ou de um logótipo mais antigos, guardados com uma duração de cache de um ano.',
      'É o caso de uma conta que tenha orçamentos ou faturas, ou dados que a eliminação online não apaga: no caso de uma empresa, os seus registos de ponto, despesas registadas nas obras, autos de medição, retenções de garantia, declarações DC4 e encargos fixos; em qualquer conta, a numeração dos seus orçamentos e faturas, uma oferta publicada ou uma candidatura apresentada na Bolsa de Mercados.',
      'Tratamos então o pedido manualmente: os seus orçamentos e faturas, com a respetiva numeração e as menções do emitente, e os outros documentos contabilísticos de uma empresa (despesas registadas nas obras, autos de medição, retenções de garantia) são conservados durante os 10 anos exigidos por lei, tal como as obras a que esses documentos se referem; os seus outros dados, incluindo os seus ficheiros, são eliminados no prazo de 30 dias.',
    ],
    motifConservation: /conserv|guard|\bfica(m|r)?\b|permanec|continua|mant[ée]m|mantid|exceto|salvo|exce[çc][ãa]o|não apaga|não consegue apagar|não (é|são) eliminad/i,
    journalOperations: '(exportação dos seus dados, pedido de eliminação)',
    journalSansConnexions: /in[íi]cios? de sess[ãa]o|login/i,
    tablesRestrict: {
      doc_sequences: 'a numeração dos seus orçamentos e faturas', situations_btp: 'autos de medição', retenues_btp: 'retenções de garantia',
      dc4_btp: 'DC4', depenses_btp: 'despesas registadas nas obras', pointages_btp: 'registos de ponto',
    },
    description: [120, 155],
    jumelle: 'Version française',
    localeOg: 'pt_PT',
  },
}

const afficher = (langue: LangueSuppression) => render(React.createElement(PAGES[langue])).container
const texte = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim()
const sectionTitree = (racine: Element, titre: string) => {
  const section = [...racine.querySelectorAll('section')].find((s) => texte(s.querySelector('h2') ?? s) === titre)
  expect(section, titre).toBeTruthy()
  return section!
}

const proprietesMenus = { navigateTo: () => undefined, handleLogout: () => undefined, isModuleEnabled: () => true, pendingBookings: { length: 0 }, unreadMsgCount: 0 }

/**
 * Libellé, dans la langue donnée, de l'entrée du menu qui ouvre ce module : menus du tableau de bord V5 RENDUS, côté
 * BTP (V5Sidebar) et côté artisan (V5SidebarArtisan) ; l'entrée du module ouvert porte aria-current="page". Un menu
 * renommé change ce que la page doit dire.
 */
function libelleMenu(cote: 'btp' | 'artisan', page: 'wallet' | 'portfolio', langue: LangueSuppression): string {
  const isPt = langue === 'pt'
  const menu = cote === 'btp'
    ? <V5Sidebar activePage={page} {...proprietesMenus} isProGerant proCanAccess={() => true} isPt={isPt} />
    : <V5SidebarArtisan activePage={page} {...proprietesMenus} isPt={isPt} />
  const { container, unmount } = render(menu)
  const actives = [...container.querySelectorAll('[aria-current="page"] .v5-sb-label')].map(texte)
  unmount()
  expect(actives, `${cote} ${page} ${langue}`).toHaveLength(1)
  return actives[0]
}

/**
 * Libellés des écrans où ces fichiers se déposent : Conformité et Références chantiers des menus V5 (BTP et artisan) et
 * Conformité de l'espace mobile (mob.modules.complianceWallet de locales/).
 */
const libellesEcrans = (langue: LangueSuppression): string[] => [
  ...(['btp', 'artisan'] as const).flatMap((cote) => (['wallet', 'portfolio'] as const).map((page) => libelleMenu(cote, page, langue))),
  LOCALES[langue].mob.modules.complianceWallet,
]

beforeEach(() => {
  appelsGetUser = 0
})

describe.each(LANGUES)('page publique de suppression du compte (%s)', (langue) => {
  const l = LOCALES[langue]
  const attendu = ATTENDU[langue]

  it('nomme l’application (Vitfix Pro) et son éditeur (Vitfix)', () => {
    const racine = afficher(langue)
    const titres = racine.querySelectorAll('h1')
    expect(titres).toHaveLength(1)
    expect(texte(titres[0])).toContain('Vitfix Pro')
    expect(texte(racine)).toContain(attendu.editeur)
  })

  it('met les étapes en tête, avec les libellés réels des réglages et de « Mes données » et le mot attendu', () => {
    const racine = afficher(langue)
    const premiere = racine.querySelector('section')!
    const etapes = [...premiere.querySelectorAll('ol > li')].map(texte)
    expect(etapes).toHaveLength(4)
    // Avant toute autre liste de la page.
    expect(racine.querySelector('ol, ul')?.tagName).toBe('OL')
    const toutes = etapes.join(' ')
    for (const libelle of [
      l.mob.nav.account, // onglet des réglages de l'espace mobile
      l.proDash.myProfile, // « Mon profil » du tableau de bord
      l.proDash.settings.securityTitle, // carte où se trouve le lien
      LIBELLE_SUPPRIMER_MON_COMPTE[langue], // lien des réglages
      l.rgpd.title, // titre de la page « Mes données »
      l.rgpd.deleteButton,
      l.rgpd.confirmDelete,
      MOT_CONFIRMATION_SUPPRESSION[langue],
    ]) {
      expect(toutes, libelle).toContain(libelle)
    }
    // Le libellé du lien des réglages est celui du bouton de la page « Mes données ».
    expect(LIBELLE_SUPPRIMER_MON_COMPTE[langue]).toBe(l.rgpd.deleteButton)
    // La consigne de la page « Mes données » annonce le même mot.
    expect(l.rgpd.deleteConfirmPrompt).toContain(MOT_CONFIRMATION_SUPPRESSION[langue])
    // Lien vers la page « Mes données » de la même langue, dans la section des étapes (adresse écrite en clair).
    expect(CHEMIN_MES_DONNEES[langue]).toBe({ fr: '/fr/confidentialite/mes-donnees/', pt: '/pt/privacidade/meus-dados/' }[langue])
    const lien = premiere.querySelector(`a[href="${CHEMIN_MES_DONNEES[langue]}"]`)
    expect(lien).not.toBeNull()
    expect(texte(lien!)).toBe(l.rgpd.title)
  })

  it('par e-mail : contact@vitfix.io, et aucune autre adresse sur la page', () => {
    const racine = afficher(langue)
    const adresses = texte(racine).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []
    expect(adresses.length).toBeGreaterThanOrEqual(2)
    expect([...new Set(adresses)]).toEqual(['contact@vitfix.io'])
    const liens = [...racine.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute('href') ?? '')
    expect(liens.length).toBeGreaterThanOrEqual(2)
    for (const href of liens) expect(href).toMatch(/^mailto:contact@vitfix\.io\?subject=[^@]*Vitfix%20Pro$/)
  })

  it('ce qui est effacé, ce qui est gardé et combien de temps', () => {
    const racine = afficher(langue)
    const efface = sectionTitree(racine, attendu.effaceTitre)
    expect(efface.querySelectorAll('li').length).toBeGreaterThanOrEqual(3)
    // Délai repris de la politique de confidentialité, qui dit la même chose.
    expect(texte(efface)).toContain(attendu.delai)
    expect(l.privacy.retention.p1).toContain(attendu.delai)
    const conserve = sectionTitree(racine, attendu.conserveTitre)
    expect(texte(conserve)).toContain(attendu.dixAns)
    const documents = sectionTitree(racine, attendu.documentsTitre)
    expect(texte(documents)).toContain(attendu.dixAns)
    expect(texte(documents)).toContain('contact@vitfix.io')
    // Renvoi vers la politique de confidentialité de la même langue.
    expect(racine.querySelector(`a[href="${CHEMIN_POLITIQUE_CONFIDENTIALITE[langue]}"]`)).not.toBeNull()
  })

  // Relecture adverse du 26/11/2026, fichiers le 27/11/2026 : la route efface les tables du compte, puis ses fichiers du
  // stockage rangés sous ses dossiers et ses sessions de suivi GPS que désigne son index, quel que soit leur âge
  // (lib/suppression-compte-fichiers.ts), jamais ce qui est à la société d'un salarié, ni les rapports remis à un syndic ;
  // le support efface les fichiers plus anciens après vérification ; la base refuse de supprimer une société qui a des
  // charges fixes ou des données de chantier (ON DELETE RESTRICT) ; la fiche d'équipe et les pointages d'un salarié
  // restent à la société ; la route écrit le journal de sécurité (IP, date) avant la suppression.
  it('n’annonce effacé que ce que la route efface, et dit ce qui reste', () => {
    const racine = afficher(langue)
    const efface = texte(sectionTitree(racine, attendu.effaceTitre))
    expect(efface).not.toMatch(attendu.jamaisEfface)
    for (const mention of attendu.efface) expect(efface, mention).toContain(mention)
    // Conformité et Références chantiers nommés comme dans les menus du tableau de bord V5 (BTP : Conformité, Références
    // chantiers ; artisan : Conformité, Portfolio) et l'espace mobile, jamais par les titres de l'ancien tableau de bord
    // (proDash.wallet.title, proDash.carnet.title), qu'aucun écran n'affiche plus.
    const libelles = libellesEcrans(langue)
    expect(new Set(libelles).size).toBeGreaterThanOrEqual(3)
    for (const libelle of libelles) expect(efface, libelle).toContain(libelle)
    for (const ancien of [l.proDash.wallet.title, l.proDash.carnet.title]) expect(efface, ancien).not.toContain(ancien)
    const conserve = texte(sectionTitree(racine, attendu.conserveTitre))
    for (const mention of attendu.conserve) expect(conserve, mention).toContain(mention)
    expect(conserve).toContain(attendu.unAn)
    const documents = texte(sectionTitree(racine, attendu.documentsTitre))
    for (const donnee of attendu.donneesChantier) expect(documents, donnee).toContain(donnee)
  })

  // Décision de Frédéric du 19/12/2026 : la route efface les documents des salariés et de l'entreprise, les notes de
  // frais et les documents pour l'équipe avec le compte d'une société, jamais avec celui d'un salarié (dossiersDuCompte ;
  // leurs lignes, owner_id en cascade). Un seau que la route réserve à la société sans que la page le sache fait échouer
  // ce test ; les écrans où les télécharger avant sont nommés comme dans le menu du tableau de bord BTP, que la liste des
  // modules construit (useModulesConfig) : un écran renommé change la parenthèse que la page doit dire.
  it('société BTP : ce que la route n’efface qu’avec la société est dit effacé, à télécharger avant depuis les écrans des menus', () => {
    const seauxDe = (sousCompteSociete: boolean) => new Set(dossiersDuCompte({
      userId: '0a000000-0000-4000-8000-000000000001', ficheId: null, sousCompteSociete,
    }).map((d) => d.seau))
    const duSalarie = seauxDe(true)
    expect([...seauxDe(false)].filter((seau) => !duSalarie.has(seau)).sort()).toEqual(['contas-btp', 'documents-obra', 'documents-salaries'])
    const lignes = [...sectionTitree(afficher(langue), attendu.effaceTitre).querySelectorAll('li')].map(texte)
    const societe = lignes.find((ligne) => ligne.startsWith(langue === 'fr' ? 'Pour une société :' : 'No caso de uma empresa:'))
    expect(societe).toBeTruthy()
    const { result, unmount } = renderHook(() => useModulesConfig('artisan-test', (cle: string) => cle, langue === 'pt'))
    const [equipes, contas, chantiers] = ['equipes', 'contas', 'chantiers']
      .map((id) => result.current.ALL_MODULES.find((m) => m.id === id)?.label ?? `(module ${id} absent du menu)`)
    unmount()
    const ecrans = langue === 'fr' ? `(écrans ${equipes}, ${contas} et ${chantiers})` : `(ecrãs ${equipes}, ${contas} e ${chantiers})`
    expect(societe).toContain(ecrans)
    // « Mes données » les nomme aussi, juste au-dessus de « Supprimer mon compte ».
    expect((langue === 'fr' ? fr : pt).rgpd.deleteCompanyDocs).toContain(ecrans)
  })

  // Les documents de sa fiche restent à la société, mais le salarié qui supprime son compte ne les ouvre plus
  // (/api/btp/espace-salarie, compte connecté et relié à sa fiche) : la page l'invite à les télécharger avant, depuis
  // l'écran nommé comme dans le menu du nouveau design, celui d'une société par défaut (27/12/2026). Le nom du Rétro
  // commence par les mêmes mots : la phrase vaut dans les deux.
  it('salarié d’une société : ses documents, à télécharger avant depuis l’écran nommé comme dans le menu', () => {
    const lignes = [...sectionTitree(afficher(langue), attendu.conserveTitre).querySelectorAll('li')].map(texte)
    const salarie = lignes.find((ligne) => ligne.startsWith(langue === 'fr' ? 'Salarié d’une société' : 'Trabalhador de uma empresa'))
    const enRetro = MODULES_COMPTE.find((module) => module.id === 'espace_salarie')?.[langue] ?? '(écran absent du menu)'
    const ecran = nomDeModuleFinal('espace_salarie', enRetro, langue === 'pt')
    expect(enRetro.startsWith(ecran)).toBe(true)
    expect(salarie).toContain(langue === 'fr' ? `(écran ${ecran})` : `(ecrã ${ecran})`)
  })

  // L'écran Notes de frais appelle « dépense » chaque note (components/dashboard/btp/contas/textes.ts), et la fiche
  // d'un chantier montre parmi ses dépenses les notes qui y sont rattachées (lib/btp/contas-obra.ts) : elles sont
  // effacées avec la société. La page ne dit donc jamais « dépenses » seul pour celles qu'elle garde 10 ans
  // (depenses_btp).
  it('dépenses conservées : « saisies dans les chantiers », jamais le mot seul, qui vaut aussi pour une note de frais', () => {
    const seul = langue === 'fr' ? /dépenses?\b(?! saisies dans les chantiers)/i : /despesas?\b(?! registadas nas obras)/i
    expect(texte(afficher(langue))).not.toMatch(seul)
  })

  // Contrôle final du 27/11/2026, relevé de la production du même jour : « conservé » ne garde que ce qui est vrai
  // durablement, avec sa durée et sa raison (règle de Google Play, answer/13327111) ; plus rien qui n'existe pas en
  // production (aucun objet dans les seaux tracking, booking-attachments ni mission-reports) ou ne tenait qu'à des fichiers
  // orphelins, que plus aucun compte ne désigne.
  // Quatrième passe du 28/11/2026 : un compte qui garde des devis et des factures n'est pas supprimé ; sa fiche, que ces
  // documents désignent (devis.artisan_id et factures.artisan_id en ON DELETE RESTRICT), reste, réduite à l'identité de
  // l'émetteur (procédure du support, cas B) : cinquième ligne, avec sa durée. Relecture adverse du 28/11/2026 : au cas B,
  // les chantiers que désigne un document conservé restent aussi (requêtes 5 et 7) : sixième ligne, avec sa durée.
  it('« conservé » : devis et factures, profil de leur émetteur, pièces comptables d’une société et leurs chantiers, ce qui est à la société d’un salarié, journal de sécurité, chacun avec sa durée ou sa raison, et rien d’autre', () => {
    const racine = afficher(langue)
    const lignes = [...sectionTitree(racine, attendu.conserveTitre).querySelectorAll('li')].map(texte)
    expect(lignes).toHaveLength(6)
    attendu.dureeOuRaison.forEach((attendue, rang) => expect(lignes[rang], attendue).toContain(attendue))
    expect(lignes.join(' ')).not.toMatch(attendu.jamaisConserve)
  })

  // Relevé de la production du 28/11/2026 : la fiche d'un particulier (id = le compte) restait ; la route l'efface
  // désormais. Ce qu'elle contient (colonnes de la migration 052 qui la crée, et celles qu'écrit /api/bookings) est dit
  // effacé ; une colonne nouvelle oblige à revoir la page.
  it('« Ce qui est effacé » couvre chaque colonne de la fiche de particulier (migration 052, /api/bookings)', () => {
    const migration = readFileSync(join(process.cwd(), 'supabase/migrations/052_baseline_missing_tables.sql'), 'utf8')
    const corps = /CREATE TABLE IF NOT EXISTS profiles_client \(([\s\S]*?)\n\);/.exec(migration)?.[1] ?? ''
    const colonnesMigration = [...corps.matchAll(/^\s+([a-z_]+)\s+[A-Z]/gm)].map((m) => m[1])
    expect(colonnesMigration).toContain('phone')
    const reservation = readFileSync(join(process.cwd(), 'app/api/bookings/route.ts'), 'utf8')
    const insertion = /from\('profiles_client'\)\.insert\(\{([\s\S]*?)\}\)/.exec(reservation)?.[1] ?? ''
    const colonnesReservation = [...insertion.matchAll(/^\s+([a-z_]+):/gm)].map((m) => m[1])
    expect(colonnesReservation).toEqual(['id', 'first_name', 'last_name', 'phone', 'address'])
    const efface = texte(sectionTitree(afficher(langue), attendu.effaceTitre))
    for (const colonne of new Set([...colonnesMigration, ...colonnesReservation, 'user_id'])) {
      expect(Object.keys(attendu.colonnesParticulier), colonne).toContain(colonne)
      const mention = attendu.colonnesParticulier[colonne]
      if (mention !== null) expect(efface, colonne).toContain(mention)
    }
  })

  // Relevé de la production du 28/11/2026 (tests/helpers/cles-suppression-compte.ts, FERMETURE_CASCADES_28_11_2026) :
  // une fois la migration 20261128b appliquée, chaque clé qui retient le compte (vers lui, vers ses chantiers effacés en
  // cascade, vers la fiche de particulier, vers les signalements d'un syndic) fait refuser la suppression par la base
  // (500), rien n'est effacé ; la page nomme chacune parmi les refus (devis et factures : le refus des documents), sauf
  // celles qu'un compte ouvert à la suppression en ligne ne peut pas remplir (CLES_HORS_PAGE, chacune avec sa preuve).
  it('refus : chaque clé qui retient le compte après les migrations 20261128b et 20261128c est nommée, ou hors de portée d’un compte ouvert à la suppression en ligne', () => {
    expect(BLOQUANTES_APRES_MIGRATIONS_B_C).toHaveLength(25)
    const nommees = Object.keys(attendu.refusParCle)
    expect([...nommees, ...Object.keys(CLES_HORS_PAGE)].sort()).toEqual(BLOQUANTES_APRES_MIGRATIONS_B_C.map(nomCle).sort())
    expect(nommees.filter((cle) => cle in CLES_HORS_PAGE)).toEqual([])
    const documents = texte(sectionTitree(afficher(langue), attendu.documentsTitre))
    for (const [cle, libelle] of Object.entries(attendu.refusParCle)) expect(documents, cle).toContain(libelle)
  })

  // Cinquième passe (décision de Frédéric du 28/11/2026) : la migration 20261128c efface avec le compte les avis qu'il a
  // laissés et ses rapports, et garde ses messages dans la conversation d'une autre partie, sans expéditeur. La page ne
  // les nomme plus parmi les refus ; elle les dit effacés, ou, pour un salarié, à la société.
  it('avis laissés, rapports et messages : plus parmi les refus (migration 20261128c) ; effacés, ou à la société pour un salarié', () => {
    const racine = afficher(langue)
    const documents = texte(sectionTitree(racine, attendu.documentsTitre))
    const anciens = langue === 'fr'
      ? ['un avis laissé', 'un message envoyé', 'rapports de chantier']
      : ['uma avaliação deixada', 'uma mensagem enviada', 'relatórios de obra']
    for (const ancien of anciens) expect(documents, ancien).not.toContain(ancien)
    for (const nom of ['booking_reviews.client_id', 'conversation_messages.sender_id', 'rapports_btp.owner_id', 'rapports_btp.chantier_id']) {
      expect(FERMETURE_CASCADES_28_11_2026.bloquantesAvantMigrationC.map(nomCle), nom).toContain(nom)
      expect(BLOQUANTES_APRES_MIGRATIONS_B_C.map(nomCle), nom).not.toContain(nom)
    }
  })

  // Relectures adverses du 28/11/2026 : une réserve écrite ailleurs que dans « Ce qui est conservé » (« sauf celles que
  // la loi impose aussi de garder » dans les refus, anciennes sessions de suivi GPS dans le délai, anciens fichiers)
  // échappait au test précédent. Toute phrase de la page qui dit garder ou ne pas effacer est l'une de celles-ci.
  it('hors de « Ce qui est conservé », aucune phrase ne dit garder ou ne pas effacer autre chose que les mentions connues', () => {
    const racine = afficher(langue)
    const conserve = sectionTitree(racine, attendu.conserveTitre)
    const phrases = [...racine.querySelectorAll('p, li')]
      .filter((bloc) => !conserve.contains(bloc))
      .flatMap((bloc) => texte(bloc).split(/(?<=[.!?])\s+/))
      .filter((phrase) => attendu.motifConservation.test(phrase))
    expect(phrases).toEqual(attendu.mentionsConservation)
  })

  // Relecture adverse du 28/11/2026 : pour un compte de l'appli, audit_logs ne reçoit que l'export des données et la
  // demande de suppression (les connexions : seulement la page de connexion des syndics, test plus bas).
  it('journal de sécurité : les seules opérations que l’appli y écrit, jamais les connexions', () => {
    const lignes = [...sectionTitree(afficher(langue), attendu.conserveTitre).querySelectorAll('li')].map(texte)
    const journal = lignes.find((ligne) => ligne.includes(attendu.journalOperations))
    expect(journal).toBeTruthy()
    expect(journal).not.toMatch(attendu.journalSansConnexions)
  })

  // Relecture adverse du 28/11/2026 : doc_sequences (numérotation des devis et factures) est en ON DELETE RESTRICT, la
  // route ne la compte pas : la base refuse la suppression (500), un cas que la page doit nommer.
  it('refus : chaque table en ON DELETE RESTRICT sur le compte (migration 20260612000002) est nommée, numérotation comprise', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20260612000002_cascade_donnees_legales.sql'), 'utf8')
    const valeurs = /FROM \(VALUES([\s\S]*?)\) AS t\(tbl, col\)/.exec(sql)?.[1] ?? ''
    const tables = [...valeurs.matchAll(/\('([a-z0-9_]+)',\s*'[a-z0-9_]+'\)/g)].map((m) => m[1])
    expect([...tables].sort()).toEqual(Object.keys(attendu.tablesRestrict).sort())
    const documents = texte(sectionTitree(afficher(langue), attendu.documentsTitre))
    for (const [table, libelle] of Object.entries(attendu.tablesRestrict)) expect(documents, table).toContain(libelle)
  })

  // En offre FREE, l'effacement n'invalide pas le cache du CDN de Supabase (Smart CDN et purge : offre Pro et au-delà) :
  // la page borne la copie qui peut rester à l'ancienne adresse (durées de cache des envois).
  it('dit la copie qu’un cache peut garder après l’effacement, bornée', () => {
    const efface = texte(sectionTitree(afficher(langue), attendu.effaceTitre))
    for (const mention of attendu.cache) expect(efface, mention).toContain(mention)
  })

  // Suppressions faites à la main (docs/conformite/sentry-alerts.md, « Suppression faite à la main ») : le support efface
  // aussi les fichiers du compte, dans les 30 jours.
  it('demande par e-mail et refus de la suppression en ligne : fichiers effacés dans les 30 jours', () => {
    const racine = afficher(langue)
    const email = texte(sectionTitree(racine, langue === 'fr' ? 'Ou par e-mail' : 'Ou por e-mail'))
    for (const mention of attendu.emailEfface) expect(email, mention).toContain(mention)
    const documents = texte(sectionTitree(racine, attendu.documentsTitre))
    for (const mention of attendu.refusEfface) expect(documents, mention).toContain(mention)
  })

  it('reliée à sa jumelle dans l’autre langue, sous le titre', () => {
    const racine = afficher(langue)
    const autre: LangueSuppression = langue === 'fr' ? 'pt' : 'fr'
    const lien = racine.querySelector(`a[href="${CHEMIN_PAGE_SUPPRESSION[autre]}"]`)
    expect(lien).not.toBeNull()
    expect(lien!.getAttribute('lang')).toBe(autre)
    expect(texte(lien!)).toBe(attendu.jumelle)
    // Avant la première section (les étapes).
    expect(lien!.compareDocumentPosition(racine.querySelector('section')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('métadonnées : jamais indexée (liens suivis), canonical sur elle-même, sans hreflang, la marque une fois', () => {
    const metadata = METADONNEES[langue]
    expect(metadata.robots).toEqual({ index: false, follow: true })
    // alternates déclaré par la page : il remplace celui du layout racine PT (hreflang) et du layout FR (canonical).
    expect(metadata.alternates).toEqual({ canonical: `https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}` })
    // Adresses données à Google Play, écrites en clair : un changement de la constante se voit ici.
    expect(CHEMIN_PAGE_SUPPRESSION[langue]).toBe({ fr: '/fr/confidentialite/suppression-compte/', pt: '/pt/privacidade/eliminar-conta/' }[langue])
    const titre = metadata.title as { absolute: string }
    expect(titre.absolute).toContain('Vitfix Pro')
    expect(titre.absolute.match(/vitfix|fixit/gi)).toHaveLength(1)
    expect(typeof metadata.description).toBe('string')
    expect(metadata.description).toContain(attendu.descriptionConserve)
    // Longueurs du dépôt (CLAUDE.md, SEO), même pour une page jamais indexée : elle sert d'aperçu de partage.
    const longueur = [...String(metadata.description)].length
    expect(longueur).toBeGreaterThanOrEqual(attendu.description[0])
    expect(longueur).toBeLessThanOrEqual(attendu.description[1])
    // Aperçu de partage propre à la page : sans lui, celui de l'accueil du layout racine.
    expect(metadata.openGraph).toMatchObject({
      title: expect.stringContaining('Vitfix Pro'),
      description: metadata.description,
      url: `https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}`,
      locale: attendu.localeOg,
      type: 'website',
    })
  })

  it('servie sans connexion : le middleware la laisse passer, sans lire de session', async () => {
    const reponse = await middleware(new NextRequest(`https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}`))
    expect(reponse.status).toBe(200)
    expect(reponse.headers.get('location')).toBeNull()
    expect(appelsGetUser).toBe(0)
  })
})

describe('page publique de suppression du compte : FR sous le layout de la politique, hors sitemaps, PT européen', () => {
  it('FR : la page remplace l’indexation et la canonical du layout de /fr/confidentialite/', () => {
    const fusion: Metadata = { ...metadataLayoutConfidentialite, ...metadataFr }
    expect(fusion.robots).toEqual({ index: false, follow: true })
    expect(fusion.alternates?.canonical).toBe('https://vitfix.io/fr/confidentialite/suppression-compte/')
  })

  it('hors des sitemaps PT et des sitemaps FR statiques', async () => {
    const { getAllPtSitemapUrls } = await import('@/lib/sitemap-pt-pages')
    const urls = getAllPtSitemapUrls('https://vitfix.io').map(({ url }) => url)
    expect(urls.length).toBeGreaterThan(100)
    expect(urls.filter((url) => /eliminar-conta|suppression-compte/.test(url))).toEqual([])
    const { GET } = await import('@/app/sitemap/[id]/route')
    for (const id of ['0', '2', '3']) {
      const xml = await (await GET(new Request(`https://vitfix.io/sitemap/${id}.xml`), { params: Promise.resolve({ id }) })).text()
      expect(xml, id).toContain('<loc>')
      expect(xml, id).not.toMatch(/eliminar-conta|suppression-compte/)
    }
  })

  // Le journal de sécurité ne nomme pas les connexions : pour un compte de l'appli, aucune n'est écrite dans audit_logs.
  // /api/auth/log-attempt n'est appelé que par la page de connexion des syndics, /api/auth/login par personne ; un nouvel
  // appelant oblige à revoir la ligne « Journal de sécurité » de la page.
  it('journal de sécurité : les connexions n’y sont écrites que depuis la page de connexion des syndics', () => {
    const sources = ['app', 'components', 'lib', 'hooks'].flatMap((dossier) => (readdirSync(join(process.cwd(), dossier), { recursive: true }) as string[])
      .map((chemin) => `${dossier}/${chemin.replaceAll('\\', '/')}`)
      .filter((chemin) => /\.(ts|tsx)$/.test(chemin) && !chemin.startsWith('app/api/auth/')))
    expect(sources.length).toBeGreaterThan(500)
    // Un appel écrit le chemin dans une chaîne (fetch('/api/auth/log-attempt', …)) ; un commentaire qui le cite
    // (« même clé que /api/auth/login », lib/equipe/session-invite.ts depuis #871) n'appelle rien.
    const appelants = sources.filter((chemin) => /['"`]\/api\/auth\/(log-attempt|login)(?![\w-])/.test(readFileSync(join(process.cwd(), chemin), 'utf8')))
    expect(appelants).toEqual(['app/(commun)/syndic/login/page.tsx'])
  })

  // Point 2 de la quatrième passe : les clés qui retiennent le compte sans figurer sur la page ne peuvent pas être
  // remplies par un compte ouvert à la suppression en ligne. ref_taux.updated_by et ref_taux_audit.modifie_par : vérifié
  // dans le code qui les écrirait (aucun).
  it('clés qui retiennent le compte sans figurer sur la page : chacune hors de portée d’un compte ouvert à la suppression en ligne', () => {
    const sources = sourcesDeLAppli()
    expect(sources.size).toBeGreaterThan(500)
    // Décision C16 : les comptes syndic, fermés à la suppression en ligne, sont seuls à écrire leurs tables.
    for (const [cle, raison] of Object.entries(CLES_HORS_PAGE).filter(([, r]) => r === 'compte_ferme_c16')) {
      expect(cle, raison).toMatch(/^syndic_/)
    }
    for (const role of ['syndic', 'syndic_admin', 'syndic_gestionnaire', 'super_admin']) expect(suppressionEnLigneOuverte(role, false), role).toBe(false)
    // Taux de référence : seulement lus (lib/rentabilite/ref-taux.ts, GET /api/btp), posés par migration ; jamais une
    // table qu'écrit le POST de /api/btp.
    const ecrituresTaux: string[] = []
    let lecturesTaux = 0
    for (const [chemin, texteSource] of sources) {
      for (const m of texteSource.matchAll(/from\('(ref_taux(?:_audit)?)'\)\s*\.(\w+)\(/g)) {
        if (m[2] === 'select') lecturesTaux += 1
        else ecrituresTaux.push(`${chemin} : ${m[1]}.${m[2]}`)
      }
    }
    expect(lecturesTaux).toBeGreaterThan(0)
    expect(ecrituresTaux).toEqual([])
    expect(BTP_TABLES_ECRIVABLES as readonly string[]).not.toContain('ref_taux')
    expect([...sources.values()].some((t) => t.includes("from('ref_taux_audit')"))).toBe(false)
    // Fiche de particulier : la seule clé de profiles_client vers le compte est user_id (en cascade), qu'aucune écriture
    // du code ne remplit (/api/bookings la crée par son id, = le compte) ; aucune clé sur profiles_client.id.
    expect(CLES_PRODUCTION_28_11_2026.filter((c) => c.table === 'profiles_client' && c.cible === 'auth.users').map(nomCle)).toEqual(['profiles_client.user_id'])
    const ecrituresParticulier: string[] = []
    for (const [chemin, texteSource] of sources) {
      for (const m of texteSource.matchAll(/from\('profiles_client'\)\s*\.(insert|upsert|update)\(\{([\s\S]*?)\}\)/g)) {
        ecrituresParticulier.push(chemin)
        expect(m[2], chemin).not.toMatch(/\buser_id\b/)
      }
    }
    expect(ecrituresParticulier).toEqual(['app/api/bookings/route.ts'])
  })

  it('PT : ni mot français, ni brésilianisme', () => {
    const contenu = texte(afficher('pt'))
    const fautes = [
      /\b(votre|vos|Supprimer|compte|données|devis|factures|Écrivez)\b/u,
      /(?<![\p{L}])(você|excluir|deletar|celular|tela|cadastro|registro|senha|usuários?|equipe|contato|arquivo|baixar)(?![\p{L}])/iu,
    ].filter((motif) => motif.test(contenu))
    expect(fautes).toEqual([])
  })
})
