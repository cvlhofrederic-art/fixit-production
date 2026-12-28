// Ce que la fenêtre d'analyse de rentabilité lit, contrôle et dit, dans la langue de l'écran. Aucun affichage ici.
import type {
  AnalyseRentabilite, AnalyseResult, EtatDeLecture, LigneAnalysee, ReglagesDeLAnalyse, ReglagesLus, ReponseDeLAnalyse,
} from '@/hooks/dashboard/useAnalyseRentabilite'
import { reglagesDuPays, tauxDuType } from '@/lib/btp/pays-societe'
import { COMPANY_TYPES, type Country } from '@/lib/config/companyTypes'
import type { TonStatut } from '../../commun/Etiquettes'
import { compte, euros, INSECABLE, nombre } from '../../commun/formats'

export interface Mots { pt: string; fr: string }
export const dire = (mots: Mots, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

/** Un nombre sans décimale inutile : « 7,5 », « 23,75 », « 40 ». */
export function court(valeur: number): string {
  const [entier = '0', decimales = ''] = nombre(valeur, 2).split(',')
  // Deux décimales : « 50 » garde son 5, « 00 » disparaît, « 05 » reste.
  const utiles = decimales.endsWith('0') ? decimales.replaceAll('0', '') : decimales
  return utiles ? `${entier},${utiles}` : entier
}
/** Un taux dans une phrase : « 24,4 % ». */
export const taux = (valeur: number): string => `${court(valeur)}${INSECABLE}%`

// ── Ce qu'on règle ─────────────────────────────────────────────────────────

export type ChampDeLAnalyse = 'jours' | 'heures' | 'cout' | 'taux' | 'fixes'
/** Textes tapés. Vide : la valeur de la société, sauf pour les jours et les heures. */
export type SaisieDeLAnalyse = Readonly<Record<ChampDeLAnalyse, string>>
export const SAISIE_DE_DEPART: SaisieDeLAnalyse = { jours: '5', heures: '8', cout: '', taux: '', fixes: '' }

interface Champ { nom: Mots; min: number; max: number; pas: number }
/** Bornes de la route : au-delà, elle refuse tout l'envoi. */
export const CHAMPS: Readonly<Record<ChampDeLAnalyse, Champ>> = {
  jours: { nom: { fr: 'Jours sur le chantier', pt: 'Dias na obra' }, min: 0.5, max: 365, pas: 0.5 },
  heures: { nom: { fr: 'Heures par jour', pt: 'Horas por dia' }, min: 1, max: 14, pas: 0.5 },
  cout: { nom: { fr: 'Coût horaire (€)', pt: 'Custo por hora (€)' }, min: 0, max: 500, pas: 0.5 },
  taux: { nom: { fr: 'Charges patronales (%)', pt: 'Encargos patronais (%)' }, min: 0, max: 100, pas: 1 },
  fixes: { nom: { fr: 'Charges fixes du mois (€)', pt: 'Custos fixos do mês (€)' }, min: 0, max: 100_000, pas: 10 },
}
/** Lignes et personnes que la route accepte en une fois. */
const MAXIMUM = 100

/** Réglages vus avec le pays et la forme de la fiche : une société portugaise ne lit pas « SARL », ni le taux français. */
export function reglagesDeLaSociete(lus: ReglagesLus | null, pays: Country, forme: string): ReglagesLus {
  const reglages = reglagesDuPays({
    ...lus, country: pays, regime_tva: '', company_type: lus?.company_type ?? '', statut_juridique: lus?.statut_juridique ?? '', charges_patronales_pct: lus?.charges_patronales_pct ?? undefined,
  }, pays, forme)
  if (pays === 'FR') return reglages
  return { ...reglages, charges_patronales_pct: reglages.charges_patronales_pct ?? tauxDuType(reglages.statut_juridique, pays).charges_patronales_pct }
}

export const nomDuStatut = (cle: string | null, isPt: boolean): string | undefined => {
  if (!cle) return undefined
  const type = COMPANY_TYPES[cle]
  return type ? dire({ pt: type.label_pt, fr: type.label_fr }, isPt) : cle.toUpperCase()
}

// ── D'où viennent les valeurs ──────────────────────────────────────────────

export type ValeurLue = { valeur: number; origine: 'société' | 'personnes' | 'défaut' } | { manque: Exclude<EtatDeLecture, 'lue'> }

/** Coût horaire, taux et charges fixes de la société. Une liste que le serveur n'a pas rendue n'a pas de valeur, jamais 0 € ni 25 €/h. */
export function valeursLues({ etats, membres, reglagesLus, coutHoraireSelected, chargesPatronalesAuto, chargesFixesMensuelles }: AnalyseRentabilite): Readonly<Record<'cout' | 'taux' | 'fixes', ValeurLue>> {
  const reglages = etats.settings === 'lue' ? undefined : { manque: etats.settings }
  const cout = (): ValeurLue => {
    if (membres.length > 0) return { valeur: coutHoraireSelected, origine: 'personnes' }
    if (etats.membres !== 'lue') return { manque: etats.membres }
    return reglages ?? { valeur: coutHoraireSelected, origine: reglagesLus?.cout_horaire_moyen ? 'société' : 'défaut' }
  }
  return {
    cout: cout(),
    taux: reglages ?? { valeur: chargesPatronalesAuto, origine: reglagesLus?.charges_patronales_pct === chargesPatronalesAuto ? 'société' : 'défaut' },
    fixes: etats.charges_fixes === 'lue' ? { valeur: chargesFixesMensuelles, origine: 'société' } : { manque: etats.charges_fixes },
  }
}

const MANQUES: Readonly<Record<Exclude<EtatDeLecture, 'lue'>, Mots>> = {
  'non lue': { fr: 'non lu', pt: 'não lido' }, ferme: { fr: "pas d'accès", pt: 'sem acesso' }, incomplète: { fr: 'liste incomplète', pt: 'lista incompleta' },
}
export const direLeManque = (manque: Exclude<EtatDeLecture, 'lue'>, isPt: boolean): string => dire(MANQUES[manque], isPt)

// ── Contrôle avant l'envoi ─────────────────────────────────────────────────

export interface Refus { message: string; champs: readonly (ChampDeLAnalyse | 'personnes')[] }

const estHorsBornes = (champ: ChampDeLAnalyse, texte: string): boolean => {
  const { min, max } = CHAMPS[champ]
  const valeur = Number(texte)
  return texte === '' || !Number.isFinite(valeur) || valeur < min || valeur > max
}

/** Valeurs à envoyer : ce qui est tapé, sinon ce que la société a enregistré. */
export function reglagesDeLEnvoi(saisie: SaisieDeLAnalyse, lues: ReturnType<typeof valeursLues>): ReglagesDeLAnalyse {
  const retenue = (champ: 'cout' | 'taux' | 'fixes'): number | undefined => {
    const lue = lues[champ]
    if (saisie[champ] !== '') return Number(saisie[champ])
    return 'valeur' in lue ? lue.valeur : undefined
  }
  return {
    joursChantier: Number(saisie.jours), heuresParJour: Number(saisie.heures), coutHoraire: retenue('cout'), chargesPatronalesPct: retenue('taux'), chargesFixesMensuelles: retenue('fixes'),
  }
}

/** Ce qui empêche l'analyse, le premier point dit, tous les champs en cause marqués ; rien si tout va. */
export function refusDeLaSaisie(saisie: SaisieDeLAnalyse, lues: ReturnType<typeof valeursLues>, analyse: Pick<AnalyseRentabilite, 'enLecture' | 'enRelecture' | 'membres' | 'selectedMembreIds'>, lignes: number, isPt: boolean): Refus | null {
  const sansChamp = (mots: Mots): Refus => ({ message: dire(mots, isPt), champs: [] })
  if (analyse.enLecture || analyse.enRelecture) return sansChamp({ fr: "Les données de l'équipe se chargent encore. Réessayez dans un instant.", pt: 'Os dados da equipa ainda estão a carregar. Tente novamente dentro de momentos.' })
  if (lignes === 0) return sansChamp({ fr: "Ajoutez une ligne de main-d'œuvre chiffrée.", pt: 'Junte uma linha de mão de obra com preço.' })
  if (lignes > MAXIMUM) return sansChamp({ fr: `L'analyse prend ${MAXIMUM} lignes au plus : ce document en a ${lignes}.`, pt: `A análise aceita no máximo ${MAXIMUM} linhas: este documento tem ${lignes}.` })
  const cochees = analyse.selectedMembreIds.size
  if (analyse.membres.length > 0 && cochees === 0) return { message: dire({ fr: 'Cochez au moins une personne.', pt: 'Marque pelo menos uma pessoa.' }, isPt), champs: ['personnes'] }
  if (cochees > MAXIMUM) return { message: dire({ fr: `L'analyse prend ${MAXIMUM} personnes au plus.`, pt: `A análise aceita no máximo ${MAXIMUM} pessoas.` }, isPt), champs: ['personnes'] }
  const inconnus = new Set<ChampDeLAnalyse>((['cout', 'taux', 'fixes'] as const).filter((champ) => saisie[champ] === '' && 'manque' in lues[champ]))
  const faux = new Set((Object.keys(CHAMPS) as ChampDeLAnalyse[]).filter((champ) => (champ === 'jours' || champ === 'heures' || saisie[champ] !== '') && estHorsBornes(champ, saisie[champ])))
  const champs = (Object.keys(CHAMPS) as ChampDeLAnalyse[]).filter((champ) => faux.has(champ) || inconnus.has(champ))
  const [premier] = champs
  if (!premier) return null
  const { nom, min, max } = CHAMPS[premier]
  const message = faux.has(premier)
    ? { fr: `${nom.fr} : entre ${court(min)} et ${court(max)}.`, pt: `${nom.pt}: entre ${court(min)} e ${court(max)}.` }
    : { fr: `${nom.fr} : valeur inconnue, saisissez-la.`, pt: `${nom.pt}: valor desconhecido, preencha-o.` }
  return { message: dire(message, isPt), champs }
}

// ── Échecs de l'envoi ──────────────────────────────────────────────────────

const SESSION: Mots = { fr: "Votre session a expiré. Reconnectez-vous, puis relancez l'analyse.", pt: 'A sessão expirou. Inicie sessão novamente e repita a análise.' }
const SERVEUR: Mots = { fr: "L'analyse n'a pas abouti. Réessayez dans un instant.", pt: 'Não foi possível concluir a análise. Tente novamente dentro de momentos.' }
const ECHECS: ReadonlyMap<number | undefined, Mots> = new Map([
  [undefined, { fr: "Le serveur n'a pas répondu. Vérifiez votre connexion, puis réessayez.", pt: 'O servidor não respondeu. Verifique a ligação e tente novamente.' }],
  [400, { fr: 'Le serveur a refusé ces valeurs. Vérifiez vos choix et les lignes du document.', pt: 'O servidor recusou estes valores. Verifique as escolhas e as linhas do documento.' }],
  [401, SESSION], [403, SESSION],
  [429, { fr: "Trop d'analyses en peu de temps. Attendez une minute, puis réessayez.", pt: 'Demasiadas análises em pouco tempo. Aguarde um minuto e tente novamente.' }],
])

export function direLEchec(reponse: Extract<ReponseDeLAnalyse, { ok: false }>, isPt: boolean): string {
  if (reponse.raison !== 'envoi') return dire(SESSION, isPt)
  return dire(ECHECS.get(reponse.statut) ?? SERVEUR, isPt)
}

/** Une réponse sans ses chiffres ne se montre pas. */
export const estLisible = (resultat: AnalyseResult | null): resultat is AnalyseResult => Boolean(resultat?.totaux && resultat.stats && Array.isArray(resultat.lignesAnalysees))
export const illisible = (isPt: boolean): string => dire(SERVEUR, isPt)

// ── Le résultat ────────────────────────────────────────────────────────────

/** Objectifs de marge de la route, pour ses deux niveaux les plus bas. */
const NIVEAUX: Readonly<Record<AnalyseResult['niveau'], { ton: TonStatut; nom: Mots; conseil?: Mots }>> = {
  critique: { ton: 'bad', nom: { fr: 'Marge trop faible', pt: 'Margem demasiado baixa' }, conseil: { fr: `Visez au moins ${taux(20)}.`, pt: `O objetivo é de, pelo menos, ${taux(20)}.` } },
  attention: { ton: 'warn', nom: { fr: 'Marge faible', pt: 'Margem baixa' }, conseil: { fr: `Visez au moins ${taux(25)}.`, pt: `O objetivo é de, pelo menos, ${taux(25)}.` } },
  correct: { ton: 'ok', nom: { fr: 'Marge correcte', pt: 'Margem correta' } },
  excellent: { ton: 'ok', nom: { fr: 'Très bonne marge', pt: 'Margem muito boa' } },
}
export const niveauDe = ({ niveau }: AnalyseResult) => NIVEAUX[niveau] ?? NIVEAUX.attention

const marche = (portugaise: boolean): Mots => (portugaise ? { fr: 'marché français', pt: 'mercado francês' } : { fr: 'marché', pt: 'mercado' })

/** Le bilan en phrases, à partir des chiffres : celui du serveur n'est qu'en français. */
export function bilan(resultat: AnalyseResult, portugaise: boolean, isPt: boolean): string[] {
  const { totaux: { margePct, beneficeNet }, stats: { nbTropBas, nbTropHaut, nbNonAnalysees } } = resultat
  const { conseil } = niveauDe(resultat)
  const lieu = dire(marche(portugaise), isPt)
  const lignes = (n: number) => (isPt ? compte(n, 'linha', 'linhas', true) : compte(n, 'ligne', 'lignes', false))
  const accord = (n: number, un: string, plusieurs: string) => (n === 1 ? un : plusieurs)
  const phrases = [
    dire({ fr: `Marge de ${taux(margePct)} hors matériaux.`, pt: `Margem de ${taux(margePct)} sem materiais.` }, isPt),
    conseil && dire(conseil, isPt),
    beneficeNet < 0 && dire({ fr: `Perte estimée de ${euros(-beneficeNet)} sur la durée du chantier.`, pt: `Prejuízo estimado de ${euros(-beneficeNet)} ao longo da obra.` }, isPt),
    nbTropBas > 0 && `${lignes(nbTropBas)} ${dire({ fr: 'sous les prix du', pt: 'abaixo dos preços do' }, isPt)} ${lieu}.`,
    nbTropHaut > 0 && dire({ fr: `${lignes(nbTropHaut)} au-dessus des prix du ${lieu} : risque de perdre le chantier.`, pt: `${lignes(nbTropHaut)} acima dos preços do ${lieu}: risco de perder a obra.` }, isPt),
    nbNonAnalysees > 0 && dire({
      fr: `${lignes(nbNonAnalysees)} sans prix de référence : ${accord(nbNonAnalysees, 'elle ne se compare', 'elles ne se comparent')} pas.`,
      pt: `${lignes(nbNonAnalysees)} sem preço de referência: não ${accord(nbNonAnalysees, 'se compara', 'se comparam')}.`,
    }, isPt),
  ]
  return phrases.filter((phrase) => typeof phrase === 'string')
}

const VERDICTS: Readonly<Record<NonNullable<LigneAnalysee['verdict']>, { ton: TonStatut; nom: Mots }>> = {
  trop_bas: { ton: 'bad', nom: { fr: 'Trop bas', pt: 'Demasiado baixo' } },
  ok: { ton: 'ok', nom: { fr: 'Dans le marché', pt: 'Dentro do mercado' } },
  trop_haut: { ton: 'warn', nom: { fr: 'Trop haut', pt: 'Demasiado alto' } },
}
export const verdictDe = ({ matched, verdict }: LigneAnalysee): { ton: TonStatut; nom: Mots } => (
  matched && verdict ? VERDICTS[verdict] : { ton: 'mute', nom: { fr: 'Non analysée', pt: 'Não analisada' } }
)
