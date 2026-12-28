/**
 * Carte « Créer un chantier » de Fixy, champs modifiables : de la proposition à la saisie, puis de la saisie à ce que
 * l'écran Chantiers accepte. Un champ que `normaliserActionFixyBtp` écarterait est nommé ; il ne disparaît pas en silence.
 */
import { normaliserActionFixyBtp, type ChantierProposeFixy } from './actions-fixy'

export type ChampChantier = keyof ChantierProposeFixy
/** Tel que tapé : un champ vide reste vide. */
export type SaisieChantier = Readonly<Record<ChampChantier, string>>

/** `manque` : le nom, seul obligatoire. `ordre` : la fin tombe avant le début. */
export interface ChampRefuse {
  champ: ChampChantier
  motif: 'manque' | 'illisible' | 'ordre'
}

/** Dans l'ordre de la carte, qui est aussi celui des contrôles. */
export const CHAMPS_DU_CHANTIER: readonly ChampChantier[] = [
  'titre', 'client', 'adresse', 'ville', 'codePostal', 'dateDebut', 'dateFin', 'budget', 'description',
]

/** Ce que l'IA a compris, et rien d'autre : ni date ni montant proposés à sa place. */
export const saisieDuChantier = (chantier: ChantierProposeFixy): SaisieChantier =>
  Object.fromEntries(CHAMPS_DU_CHANTIER.map((champ) => [champ, String(chantier[champ] ?? '')])) as SaisieChantier

/** « 0026 » : une année à moitié tapée, que le champ de date accepte pourtant. */
const anneeMalTapee = (champ: ChampChantier, valeur: string): boolean => (champ === 'dateDebut' || champ === 'dateFin') && !valeur.startsWith('20')

/** Un montant laissé vide n'en est pas un : lu comme un texte, il deviendrait un budget de 0 €. */
const normaliser = (saisie: SaisieChantier): ChantierProposeFixy | undefined =>
  normaliserActionFixyBtp({ ...saisie, budget: saisie.budget.trim() || undefined, type: 'create_chantier' })?.chantier

/** Le chantier à créer, ou le premier champ à corriger. `illisibles` : saisies à moitié tapées, que le navigateur rend vides. */
export function relireSaisie(saisie: SaisieChantier, illisibles: readonly string[] = []): ChantierProposeFixy | ChampRefuse {
  const chantier = normaliser(saisie)
  if (!chantier) return { champ: 'titre', motif: 'manque' }
  const refuse = CHAMPS_DU_CHANTIER.find((champ) => illisibles.includes(champ) || (saisie[champ].trim() !== '' && (chantier[champ] === undefined || anneeMalTapee(champ, saisie[champ]))))
  if (!refuse) return chantier
  // Une fin juste en elle-même n'est écartée que si elle précède le début.
  const inversee = refuse === 'dateFin' && !illisibles.includes(refuse) && !anneeMalTapee(refuse, saisie[refuse]) && normaliser({ ...saisie, dateDebut: '' })?.dateFin !== undefined
  return { champ: refuse, motif: inversee ? 'ordre' : 'illisible' }
}

export const estRefuse = (relue: ChantierProposeFixy | ChampRefuse): relue is ChampRefuse => 'motif' in relue
