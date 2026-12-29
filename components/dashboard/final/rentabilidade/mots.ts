import { libelleJoursTravail, uniteJoursTravail } from '@/lib/btp/calendrier-obra'
import { LIBELLES_POSTES_DEPENSE as DEPENSES } from '@/lib/btp/rentabilite-obra'
import type { Badge } from '@/lib/rentabilite/chantiers'
import type { Chantier } from '../commun/chantier'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { compte, euros, INSECABLE, nombre, POINT } from '../commun/formats'
import { estManque } from '../commun/manque'
import type { Poste } from '../commun/Postes'
import type { CleDePoste, LigneRentabilite } from './lignes'

/** Ce que dit la note d'un chantier : 7 ou plus, 4 ou plus, moins de 4. */
export const NOTES: Readonly<Record<Badge, { ton: Extract<TonStatut, 'ok' | 'warn' | 'bad'>; pastille: 'g' | 'a' | 'r'; pt: string; fr: string }>> = {
  rentable: { ton: 'ok', pastille: 'g', pt: 'Rentável', fr: 'Rentable' },
  moyen: { ton: 'warn', pastille: 'a', pt: 'Médio', fr: 'Moyen' },
  a_risque: { ton: 'bad', pastille: 'r', pt: 'Em risco', fr: 'À risque' },
}

const POSTES: readonly { cle: CleDePoste; teinte: TeinteTuile; pt: string; fr: string }[] = [
  { cle: 'mainOeuvre', teinte: 'v', pt: 'Mão de obra', fr: "Main-d'œuvre" },
  { cle: 'materiaux', teinte: 'a', ...DEPENSES.materiaux },
  { cle: 'carburant', teinte: 'b', ...DEPENSES.carburant },
  { cle: 'peages', teinte: 'p', ...DEPENSES.peages },
  { cle: 'autres', teinte: 'm', pt: 'Outros custos', fr: 'Autres coûts' },
  { cle: 'fixes', teinte: 't', pt: 'Encargos fixos', fr: 'Charges fixes' },
]

/** « 12 h · 2 pessoas » : les heures d'abord, qui tiennent dans la rangée, puis les personnes. */
function heuresDites({ heures, personnes }: LigneRentabilite, isPt: boolean): Pick<Poste, 'precision' | 'suite'> {
  if (estManque(heures) || heures === 0) return {}
  return { precision: `${nombre(heures)} h`, suite: compte(personnes, isPt ? 'pessoa' : 'personne', isPt ? 'pessoas' : 'personnes', isPt) }
}

/** Les six postes d'un chantier, de la main-d'œuvre aux charges fixes. */
export const postesDe = (ligne: LigneRentabilite, isPt: boolean): (Poste & { cle: CleDePoste })[] => POSTES.map((poste) => ({
  ...poste, cout: ligne.montants[poste.cle], partiel: ligne.partiels.has(poste.cle), ...(poste.cle === 'mainOeuvre' && heuresDites(ligne, isPt)),
}))

export const nomDuPoste = ({ pt, fr }: { pt: string; fr: string }, isPt: boolean): string => (isPt ? pt : fr)

type Semaine = Pick<Chantier, 'joursOuvres'>
/** « 10 jours ouvrés » ; « de travail » pour un chantier qui travaille aussi le samedi. */
export const joursDites = (jours: number, { joursOuvres }: Semaine, isPt: boolean): string => libelleJoursTravail(jours, joursOuvres, isPt)
/** « jours ouvrés », sans le nombre. */
export const joursDuChantier = ({ joursOuvres }: Semaine, isPt: boolean): string => uniteJoursTravail(joursOuvres, isPt)
/** « jour ouvré », au singulier. */
export function unJour({ joursOuvres }: Semaine, isPt: boolean): string {
  if (isPt) return joursOuvres ? 'dia útil' : 'dia de trabalho'
  return joursOuvres ? 'jour ouvré' : 'jour de travail'
}

/** « CH-001 · 3 mots », sans le numéro si le chantier n'en a pas. */
export const apresLeNumero = ({ numero }: Pick<Chantier, 'numero'>, ...suite: readonly string[]): string => [numero, ...suite].filter(Boolean).join(POINT)

/** Vert à partir de la marge prévue, rouge en dessous ; sans marge prévue, seule une perte se juge. */
export function tonDeLaMarge(marge: number | null, prevue: number | null): 'ok' | 'bad' | undefined {
  if (marge === null) return undefined
  if (prevue === null) return marge < 0 ? 'bad' : undefined
  return marge < prevue ? 'bad' : 'ok'
}

/** « prévu 22% », avec l'espace insécable du français devant deux-points. */
export const deuxPoints = (isPt: boolean): string => (isPt ? ': ' : `${INSECABLE}: `)

/** Un écart avec son signe : « +1 234 € » au-dessus du prévu. */
export const ecartDit = (ecart: number): string => (ecart > 0 ? '+' : '') + euros(ecart)
