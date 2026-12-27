import type { ReactNode } from 'react'
import type { TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, nombre, nomCourt, POINT, pourcent } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import type { Bilan } from './bilan'
import { chantierNomme, coutDeLEquipe, type LigneCompta } from './lignes'

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Contabilidade inteligente da construção' : 'Comptabilité intelligente du BTP')

/** Pourcentage dans une phrase : le français y met une espace devant le signe. */
export const pourcentEnMots = (valeur: number, isPt: boolean): string => (isPt ? pourcent(valeur) : `${pourcent(valeur).slice(0, -1)}${INSECABLE}%`)

/** Un taux tel qu'il est réglé ou fixé par la loi, avec toutes ses décimales : « 23,75 % ». */
export const tauxEcrit = (taux: number): string => {
  const decimales = [0, 1].find((n) => Math.abs(taux - Number(taux.toFixed(n))) < 0.005) ?? 2
  return `${nombre(taux, decimales)}${INSECABLE}%`
}

/** Contenu d'une infobulle : « Façade · 1 200 € ». */
export const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

/** Un montant, ou un tiret si on ne le connaît pas. */
export const montantOuTiret = (montant: number | null | undefined): string => (montant === null || montant === undefined ? ABSENT : euros(montant))

// ── Où va l'argent ───────────────────────────────────────────────────────────

export interface Poste { nom: string; montant: number; teinte: TeinteTuile | 'lc' }

/** Les coûts d'un chantier, puis ce qui lui reste. */
export function postesDe(ligne: LigneCompta, isPt: boolean): Poste[] {
  return [
    { nom: isPt ? 'Mão de obra' : "Main-d'œuvre", montant: coutDeLEquipe(ligne), teinte: 'v' },
    { nom: isPt ? 'Materiais' : 'Matériaux', montant: ligne.materiaux ?? 0, teinte: 'a' },
    { nom: isPt ? 'Gasolina' : 'Carburant', montant: ligne.carburant ?? 0, teinte: 'b' },
    { nom: isPt ? 'Portagens' : 'Péages', montant: ligne.peages ?? 0, teinte: 'p' },
    { nom: isPt ? 'Outras despesas' : 'Autres dépenses', montant: ligne.autres ?? 0, teinte: 'm' },
    { nom: isPt ? 'Lucro' : 'Bénéfice', montant: Math.max(0, ligne.benefice ?? 0), teinte: 'lc' },
  ]
}

// ── Alertes et phrases de Léa ────────────────────────────────────────────────

export interface Alerte { cle: string; ton: 'bad' | 'warn' | 'info'; texte: string }

const enPerte = (ligne: LigneCompta): ligne is LigneCompta & { benefice: number } => ligne.benefice !== null && ligne.benefice < 0

/** `retards` : les fiches des chantiers sont lues, leur calendrier dit lesquels ont dépassé leur fin. */
export function alertesDe(lignes: readonly LigneCompta[], { resultat, objectif, impot }: Pick<Bilan, 'resultat' | 'objectif' | 'impot'>, retards: boolean, isPt: boolean): Alerte[] {
  const alertes: Alerte[] = []
  const taux = estManque(resultat) ? null : resultat.taux
  if (taux !== null && typeof objectif === 'number' && taux < objectif) {
    const [marge, voulue] = [pourcentEnMots(taux, isPt), pourcentEnMots(objectif, isPt)]
    alertes.push({ cle: 'marge', ton: 'bad', texte: isPt ? `Margem bruta de ${marge}, abaixo do objetivo de ${voulue}.` : `Marge brute de ${marge}, sous l'objectif de ${voulue}.` })
  }
  for (const ligne of lignes.filter((candidate) => enPerte(candidate))) {
    alertes.push({ cle: `perte-${ligne.id}`, ton: 'bad', texte: `${chantierNomme(ligne)} ${isPt ? 'está em perda' : 'est en perte'} (${euros(ligne.benefice)}).` })
  }
  for (const ligne of retards ? lignes.filter(({ enRetard }) => enRetard) : []) alertes.push({ cle: `retard-${ligne.id}`, ton: 'warn', texte: retardEnMots(ligne, isPt) })
  const revenu = estManque(impot) ? undefined : impot.impotSurLeRevenu
  if (revenu !== undefined && !estManque(impot)) {
    alertes.push({ cle: 'impot', ton: 'info', texte: isPt
      ? `O IR estimado (${euros(revenu)}) seria mais vantajoso do que o IS (${euros(impot.montant)}) para este lucro.`
      : `L'IR estimé (${euros(revenu)}) serait plus avantageux que l'IS (${euros(impot.montant)}) pour ce bénéfice.` })
  }
  return alertes
}

function retardEnMots(ligne: LigneCompta, isPt: boolean): string {
  const nom = chantierNomme(ligne)
  if (ligne.perteParJour <= 0) return isPt ? `${nom} está atrasada.` : `${nom} est en retard.`
  return isPt
    ? `${nom} está atrasada: perda estimada de ${euros(ligne.perteParJour)} por dia.`
    : `${nom} est en retard${INSECABLE}: perte estimée de ${euros(ligne.perteParJour)} par jour.`
}

/** De quoi parle une phrase de Léa : son icône et sa teinte en dépendent. */
export type Sujet = 'rentable' | 'objectif' | 'retard' | 'charges' | 'impot'
export interface Conseil { sujet: Sujet; texte: string }

const plusGrand = (lignes: readonly LigneCompta[], valeur: (ligne: LigneCompta) => number): LigneCompta | undefined =>
  [...lignes].sort((a, b) => valeur(b) - valeur(a))[0]

function lePlusRentable(lignes: readonly LigneCompta[], isPt: boolean): string | undefined {
  const meilleur = plusGrand(lignes.filter(({ marge }) => (marge ?? 0) > 0), ({ marge }) => marge ?? 0)
  if (!meilleur) return undefined
  const nom = meilleur.numero ? `${nomCourt(meilleur.titre)} (${meilleur.numero})` : nomCourt(meilleur.titre)
  const marge = pourcentEnMots(meilleur.marge ?? 0, isPt)
  const phrase = isPt ? `A obra mais rentável é ${nom}, com ${marge} de margem` : `Le chantier le plus rentable est ${nom}, avec ${marge} de marge`
  if (meilleur.parHommeJour === null) return `${phrase}.`
  const parJour = euros(meilleur.parHommeJour)
  return isPt ? `${phrase} e ${parJour} de lucro por homem-dia.` : `${phrase} et ${parJour} de bénéfice par homme-jour.`
}

/** Le chantier en cours le plus loin de l'objectif : un chantier terminé n'a plus de situation à venir. */
function sousLObjectif(lignes: readonly LigneCompta[], objectif: Bilan['objectif'], isPt: boolean): string | undefined {
  if (typeof objectif !== 'number') return undefined
  const dessous = lignes.filter(({ statut, marge }) => statut === 'En cours' && marge !== null && marge < objectif)
  const pire = plusGrand(dessous, ({ marge }) => -(marge ?? 0))
  if (!pire) return undefined
  const [nom, marge] = [nomCourt(pire.titre), pourcentEnMots(pire.marge ?? 0, isPt)]
  return isPt
    ? `${nom} está abaixo do objetivo (${marge}): reveja as despesas de materiais e o tempo de equipa antes do próximo auto.`
    : `${nom} est sous l'objectif (${marge})${INSECABLE}: revoyez les dépenses de matériaux et le temps d'équipe avant la prochaine situation.`
}

function retardLePlusCher(lignes: readonly LigneCompta[], isPt: boolean): string | undefined {
  const cher = plusGrand(lignes.filter(({ enRetard, perteParJour }) => enRetard && perteParJour > 0), ({ perteParJour }) => perteParJour)
  if (!cher) return undefined
  const nom = cher.numero ?? nomCourt(cher.titre)
  return isPt
    ? `Cada dia de atraso em ${nom} custa cerca de ${euros(cher.perteParJour)} por dia. Use o simulador para avaliar reforçar a equipa.`
    : `Chaque jour de retard sur ${nom} coûte environ ${euros(cher.perteParJour)} par jour. Utilisez le simulateur pour évaluer un renfort d'équipe.`
}

function chargesParJour(parMois: Bilan['parMois'], isPt: boolean): string | undefined {
  if (estManque(parMois) || parMois.total <= 0) return undefined
  // Nommer les amortissements quand ils comptent : sans eux, le montant serait plus bas.
  const amortissements = isPt ? ', as amortizações' : ', les amortissements'
  const amortis = parMois.amortissements > 0 ? amortissements : ''
  return isPt
    ? `Os encargos fixos${amortis} e o custo do gerente representam ${euros(parMois.parJour)} por dia útil: cada obra deve cobrir a sua parte antes de dar lucro.`
    : `Les charges fixes${amortis} et le coût du gérant représentent ${euros(parMois.parJour)} par jour ouvré${INSECABLE}: chaque chantier doit couvrir sa part avant d'être bénéficiaire.`
}

function impotEnMots(impot: Bilan['impot'], isPt: boolean): string | undefined {
  if (estManque(impot) || impot.impotSurLeRevenu === undefined) return undefined
  const [ir, is] = [euros(impot.impotSurLeRevenu), euros(impot.montant)]
  return isPt
    ? `Com este nível de lucro, o IR estimado (${ir}) seria inferior ao IS (${is}).`
    : `À ce niveau de bénéfice, l'IR estimé (${ir}) serait inférieur à l'IS (${is}).`
}

/** Phrases calculées sur les chantiers, celles qui se vérifient seulement. */
export function conseilsDe(lignes: readonly LigneCompta[], { objectif, parMois, impot }: Pick<Bilan, 'objectif' | 'parMois' | 'impot'>, retards: boolean, isPt: boolean): Conseil[] {
  const phrases: readonly (readonly [Sujet, string | undefined])[] = [
    ['rentable', lePlusRentable(lignes, isPt)],
    ['objectif', sousLObjectif(lignes, objectif, isPt)],
    ['retard', retards ? retardLePlusCher(lignes, isPt) : undefined],
    ['charges', chargesParJour(parMois, isPt)],
    ['impot', impotEnMots(impot, isPt)],
  ]
  return phrases.flatMap(([sujet, texte]) => (texte ? [{ sujet, texte }] : []))
}

/** Le chiffre, ou un tiret ; ce qui manque se dit au survol. */
export const ouTiret = <T,>(donnee: T | Manque, dire: (lue: T) => string): string => (estManque(donnee) ? ABSENT : dire(donnee))
