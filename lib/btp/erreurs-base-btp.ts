/**
 * Refus de la base pendant une écriture BTP (POST /api/btp), traduits en message clair pour l'écran
 * (constats donnees-btp-12, base-de-donnees-13 et api-coeur-15, partie /api/btp, de l'audit du 11/11/2026).
 *
 * Avant, tout refus devenait « Erreur serveur » : supprimer un chantier auquel une situation de travaux, une retenue,
 * un sous-traitant, un devis ou une facture est rattaché échouait sans explication. La règle elle-même ne change pas
 * (la base refuse toujours la suppression) : seul le message change.
 * Le message ne reprend jamais le détail brut de la base, qui peut contenir les valeurs de la ligne : seulement la
 * table ou le champ en cause, reconnus dans le texte de l'erreur. Module pur.
 * Chaque message existe en français et en portugais (PT-PT) et part dans la langue de l'écran qui écrit (19/12/2026 :
 * avant, une société portugaise lisait sur /pt « Ce chantier ne peut pas être supprimé… »).
 */

import { getLocaleFromPathname } from '@/lib/i18n/config'

export interface ErreurBase { code?: string; message?: string; details?: string | null }
export interface ReponseErreur { status: number; message: string }

/** Langue d'un message : celle de l'écran qui écrit. */
export type LangueMessages = 'fr' | 'pt'
/** Un même message dans chacune des deux langues. */
export type Traductions = Readonly<Record<LangueMessages, string>>

/** Langue des messages d'après une langue du site : portugais pour « pt » ; toute autre, ou aucune, garde le français. */
export const langueDesMessages = (locale: unknown): LangueMessages => (locale === 'pt' ? 'pt' : 'fr')

/**
 * Langue des messages pour l'écran qui écrit, choisie comme le layout choisit la sienne : la langue du chemin de la page
 * (/pt/…, /fr/…) d'abord, puis le cookie `locale`. Le middleware ne pose ce cookie qu'à l'ouverture d'une page : il vaut
 * la dernière langue ouverte dans le navigateur, qui peut être celle d'un autre onglet.
 */
export function langueDeLEcran(chemin: string | null | undefined, cookie: string | null | undefined): LangueMessages {
  return langueDesMessages((chemin ? getLocaleFromPathname(chemin) : null) ?? cookie)
}

export const MESSAGE_FICHE_INTROUVABLE: Traductions = {
  fr: 'Fiche introuvable : elle a peut-être été supprimée entre-temps.',
  pt: 'Ficha não encontrada: pode ter sido eliminada entretanto.',
}

/** Ce qui retient une fiche, selon la table qui la désigne encore. */
const RATTACHEMENTS: Record<string, Traductions> = {
  situations_btp: { fr: 'une situation de travaux y est rattachée', pt: 'tem um auto de medição associado' },
  retenues_btp: { fr: 'une retenue de garantie y est rattachée', pt: 'tem uma retenção para garantia associada' },
  dc4_btp: { fr: 'un sous-traitant (DC4) y est rattaché', pt: 'tem um subempreiteiro associado' },
  devis: { fr: 'un devis y est rattaché', pt: 'tem um orçamento associado' },
  factures: { fr: 'une facture y est rattachée', pt: 'tem uma fatura associada' },
  pointages_btp: { fr: 'un pointage y est rattaché', pt: 'tem um registo de ponto associado' },
  depenses_btp: { fr: 'une dépense y est rattachée', pt: 'tem uma despesa associada' },
  equipes_btp: { fr: 'une équipe y est rattachée', pt: 'tem uma equipa associada' },
  equipe_membres_btp: { fr: 'une équipe y est rattachée', pt: 'tem uma equipa associada' },
  rapports_btp: { fr: 'un rapport y est rattaché', pt: 'tem um relatório associado' },
  membres_btp: { fr: 'un membre de l\'équipe y est rattaché', pt: 'tem um membro da equipa associado' },
  // Fiches de paie, contrat… d'un salarié (04/12/2026) : pièces à conserver ; la fiche se désactive au lieu d'être supprimée.
  documents_salaries_btp: {
    fr: 'des documents du salarié (fiches de paie, contrat…) y sont rattachés ; désactivez-le plutôt',
    pt: 'tem documentos associados (recibos de vencimento, contrato…); desative-o em vez de o eliminar',
  },
  // Documents d'une obra pour l'équipe (18/12/2026) : leurs fichiers ne partiraient pas avec l'obra.
  documents_obra_btp: {
    fr: 'des documents pour l\'équipe y sont rattachés ; retirez-les d\'abord',
    pt: 'tem documentos para a equipa associados; remova-os primeiro',
  },
}

/** Début de la phrase, selon la fiche dont la suppression est refusée. */
const SUJETS: Record<string, Traductions> = {
  chantiers_btp: { fr: 'Ce chantier ne peut pas être supprimé', pt: 'Esta obra não pode ser eliminada' },
  membres_btp: { fr: 'Ce membre de l\'équipe ne peut pas être supprimé', pt: 'Este membro da equipa não pode ser eliminado' },
  equipes_btp: { fr: 'Cette équipe ne peut pas être supprimée', pt: 'Esta equipa não pode ser eliminada' },
}

const SUJET_GENERAL: Traductions = { fr: 'Cette fiche ne peut pas être supprimée', pt: 'Esta ficha não pode ser eliminada' }
const RAISON_GENERALE: Traductions = { fr: 'd\'autres données y sont rattachées', pt: 'tem outros dados associados' }

const aLaCle = (objet: Record<string, unknown>, cle: string) => Object.prototype.hasOwnProperty.call(objet, cle)

/** « sujet : raison. » ; en portugais, sans espace avant les deux-points. */
const phrase = (sujet: string, raison: string, langue: LangueMessages) => `${sujet}${langue === 'pt' ? ':' : ' :'} ${raison}.`

/**
 * Suppression retenue par une clé étrangère : la table qui désigne encore la fiche, sinon null. PostgreSQL n'en nomme
 * qu'une, la première rencontrée : d'autres peuvent la retenir aussi.
 */
export function tableQuiRetient(erreur: ErreurBase | null | undefined): string | null {
  return erreur?.code === '23503' ? tableRattachee(erreur) : null
}

/** Table qui désigne encore la fiche, lue dans le message de PostgreSQL (« … on table "situations_btp" »). */
function tableRattachee(erreur: ErreurBase): string | null {
  const dansMessage = /on table "([^"]+)"\s*$/.exec(erreur.message ?? '')
  const dansDetail = /referenced from table "([^"]+)"/.exec(erreur.details ?? '')
  return dansMessage?.[1] ?? dansDetail?.[1] ?? null
}

/** Champ d'une contrainte nommée « <table>_<champ>_check », la convention de PostgreSQL. */
function champDeContrainte(message: string, table: string): string | null {
  const contrainte = /check constraint "([^"]+)"/.exec(message)?.[1]
  if (!contrainte || !contrainte.startsWith(`${table}_`) || !contrainte.endsWith('_check')) return null
  return contrainte.slice(table.length + 1, -'_check'.length) || null
}

/** Réponse dont le message existe dans les deux langues. */
interface ReponseTraduite { status: number; message: Traductions }

const ERREUR_SERVEUR: ReponseTraduite = { status: 500, message: { fr: 'Erreur serveur', pt: 'Erro do servidor' } }

const FORMAT_IMPOSSIBLE: ReponseTraduite = {
  status: 400,
  message: {
    fr: 'Enregistrement refusé : une des valeurs saisies n\'a pas le bon format (nombre, date, heure ou identifiant).',
    pt: 'Não foi possível guardar: um dos valores introduzidos não tem o formato correto (número, data, hora ou identificador).',
  },
}

/** Refus dont la réponse ne dépend que du code de l'erreur. */
const REPONSES_PAR_CODE: Record<string, ReponseTraduite> = {
  PGRST116: { status: 404, message: MESSAGE_FICHE_INTROUVABLE },
  '23505': { status: 409, message: { fr: 'Enregistrement refusé : cette fiche existe déjà.', pt: 'Não foi possível guardar: esta ficha já existe.' } },
  PGRST204: {
    status: 400,
    message: { fr: 'Enregistrement refusé : un des champs envoyés n\'existe pas.', pt: 'Não foi possível guardar: um dos campos enviados não existe.' },
  },
  // Nombre, date ou heure impossibles, identifiant mal formé, texte trop long.
  ...Object.fromEntries(['22P02', '22007', '22008', '22003', '22023', '22001'].map(code => [code, FORMAT_IMPOSSIBLE])),
}

const FICHE_LIEE_INTROUVABLE: Traductions = {
  fr: 'Enregistrement refusé : la fiche liée (chantier, membre ou équipe) est introuvable.',
  pt: 'Não foi possível guardar: a ficha associada (obra, membro ou equipa) não foi encontrada.',
}

/** Clé étrangère : suppression retenue par une fiche rattachée (409), ou fiche liée introuvable à l'écriture (400). */
function refusCleEtrangere(erreur: ErreurBase, action: string, table: string, langue: LangueMessages): ReponseErreur {
  if (action !== 'delete') return { status: 400, message: FICHE_LIEE_INTROUVABLE[langue] }
  const sujet = aLaCle(SUJETS, table) ? SUJETS[table] : SUJET_GENERAL
  const rattachee = tableRattachee(erreur)
  const raison = rattachee && aLaCle(RATTACHEMENTS, rattachee) ? RATTACHEMENTS[rattachee] : RAISON_GENERALE
  return { status: 409, message: phrase(sujet[langue], raison[langue], langue) }
}

const VALEUR_NON_AUTORISEE: Traductions = {
  fr: 'Enregistrement refusé : une des valeurs saisies n\'est pas autorisée.',
  pt: 'Não foi possível guardar: um dos valores introduzidos não é permitido.',
}
/** Suivi du nom du champ, puis d'un point. */
const VALEUR_NON_AUTORISEE_POUR: Traductions = {
  fr: 'Enregistrement refusé : valeur non autorisée pour',
  pt: 'Não foi possível guardar: valor não permitido no campo',
}

/** Contrainte CHECK : le champ est nommé quand la contrainte suit la convention de PostgreSQL. */
function refusContrainte(message: string, table: string, langue: LangueMessages): ReponseErreur {
  const champ = champDeContrainte(message, table)
  return { status: 400, message: champ ? `${VALEUR_NON_AUTORISEE_POUR[langue]} ${champ}.` : VALEUR_NON_AUTORISEE[langue] }
}

const CHAMP_MANQUANT: Traductions = {
  fr: 'Enregistrement refusé : un champ obligatoire est manquant.',
  pt: 'Não foi possível guardar: falta um campo obrigatório.',
}
/** Suivi du nom du champ entre parenthèses, puis d'un point. */
const CHAMP_MANQUANT_NOMME: Traductions = {
  fr: 'Enregistrement refusé : champ obligatoire manquant',
  pt: 'Não foi possível guardar: falta o campo obrigatório',
}

/** Champ obligatoire vide (NOT NULL) : le champ est nommé s'il se lit dans le message. */
function refusChampManquant(message: string, langue: LangueMessages): ReponseErreur {
  const champ = /null value in column "([^"]+)"/.exec(message)?.[1]
  return { status: 400, message: champ ? `${CHAMP_MANQUANT_NOMME[langue]} (${champ}).` : CHAMP_MANQUANT[langue] }
}

/**
 * Réponse à renvoyer pour une erreur de la base pendant l'action `action` sur la table `table`, avec le message dans la
 * langue de l'écran qui écrit (français par défaut).
 */
export function traduireErreurBase(
  erreur: ErreurBase | null | undefined, action: string, table: string, langue: LangueMessages = 'fr',
): ReponseErreur {
  const traduite = ({ status, message }: ReponseTraduite): ReponseErreur => ({ status, message: message[langue] })
  if (!erreur) return traduite(ERREUR_SERVEUR)
  const code = erreur.code ?? ''
  const message = erreur.message ?? ''
  if (code === '23503') return refusCleEtrangere(erreur, action, table, langue)
  if (code === '23514') return refusContrainte(message, table, langue)
  if (code === '23502') return refusChampManquant(message, langue)
  return traduite(aLaCle(REPONSES_PAR_CODE, code) ? REPONSES_PAR_CODE[code] : ERREUR_SERVEUR)
}
