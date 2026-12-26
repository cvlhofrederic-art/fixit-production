import { cleDate, dateDeCle, dateValide } from '@/lib/agenda/dates'
import { joursDeRetard } from '@/lib/btp/accueil'
import { avancementSelonStatut, calendrierDeLaFiche, libelleJoursTravail, semaineParDefaut } from '@/lib/btp/calendrier-obra'
import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { chefDuChantier, STATUTS_CHANTIER } from '@/lib/btp/liste-chantiers'
import { tachesDuPlanning } from '@/lib/btp/planning-obra'
import type { TonStatut } from './Etiquettes'
import { compte, joursEntre } from './formats'
import type { Obra } from './useObras'

export type StatutChantier = (typeof STATUTS_CHANTIER)[number]

/** Statut d'un chantier sur la couleur de son sens. */
export const TONS_DES_STATUTS: Readonly<Record<StatutChantier, TonStatut>> = { 'En attente': 'warn', 'En cours': 'yel', Terminé: 'ok', Annulé: 'mute' }

/** Ce que l'écran sait autour des chantiers pour les décrire ; ce qu'il ne donne pas ne se dit pas. */
export interface ContexteChantiers {
  aujourdhui: Date
  /** Pays d'un chantier dont le code postal ne le dit pas : ses jours fériés comptent dans le retard. */
  paysSociete: PaysObra
  /** « CH-001 », par identifiant (`useObras`). */
  numeros: ReadonlyMap<string, string>
  /** Absents : pas lus, ou fermés à ce compte. */
  employes?: readonly Pick<EmployeChiffre, 'id' | 'prenom' | 'nom' | 'type_compte'>[]
  equipes?: readonly { nom: string; chantierId?: string }[]
  /** Numéro du client (`useTelephones`). */
  telephoneDe?: (chantier: Pick<Obra, 'id' | 'client'>) => string | undefined
}

/** Un chantier prêt à montrer, dans une liste, une bulle ou un planning. */
export interface Chantier<O extends Obra = Obra> {
  id: string
  numero?: string
  titre: string
  statut: StatutChantier
  client: string
  telephone?: string
  /** « 1 rue des Lilas, 75001 Paris » ; vide sans adresse ni ville. */
  adresse: string
  /** null : aucun chef désigné ; absent : les employés ne sont pas connus. */
  chef?: string | null
  equipe?: string
  /** Étape du planning en cours aujourd'hui, la dernière commencée. */
  travaux?: string
  debut: Date | null
  fin: Date | null
  /** Jours du calendrier avant la fin, négatif si elle est passée ; 0 sans date de fin. */
  joursRestants: number
  /** En cours ou en attente : son délai compte encore. */
  actif: boolean
  /** En cours, et un jour de travail au moins perdu depuis sa fin. */
  enRetard: boolean
  joursPerdus: number
  /** Le chantier travaille du lundi au vendredi : ses jours se disent « ouvrés ». */
  joursOuvres: boolean
  /** De 0 à 100 ; null si ses dates ne permettent pas de le calculer. */
  avancement: number | null
  /** La fiche, sans valeur qui casserait un calcul. */
  fiche: O
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '')
const jour = (valeur: unknown): string => {
  const cle = texte(valeur).slice(0, 10)
  return dateValide(cle) ? cle : ''
}
const estUnStatut = (valeur: string): valeur is StatutChantier => (STATUTS_CHANTIER as readonly string[]).includes(valeur)

/** Une ligne abîmée (texte absent, nombre à sa place, liste qui n'en est pas une) reste lisible au lieu d'arrêter l'écran. */
const lisible = <O extends Obra>(brut: O): O & { statut: StatutChantier; membres_ids: string[] } => ({
  ...brut,
  titre: texte(brut.titre), client: texte(brut.client), adresse: texte(brut.adresse), ville: texte(brut.ville), codePostal: texte(brut.codePostal),
  dateDebut: jour(brut.dateDebut), dateFin: jour(brut.dateFin), equipe: texte(brut.equipe),
  // Sans statut connu, l'écran d'avant montrait aussi le premier de la liste.
  statut: estUnStatut(brut.statut) ? brut.statut : 'En attente',
  membres_ids: Array.isArray(brut.membres_ids) ? brut.membres_ids.filter((id): id is string => typeof id === 'string') : [],
})

/** Équipe envoyée sur le chantier ; à défaut celle qu'une ancienne fiche nomme (elle y note plutôt un nombre d'ouvriers). */
function equipeDe({ id, equipe }: Obra, equipes: ContexteChantiers['equipes']): string | undefined {
  const envoyees = (equipes ?? []).filter(({ chantierId }) => chantierId === id).map(({ nom }) => texte(nom)).filter(Boolean)
  return envoyees.join(', ') || (/\p{L}/u.test(equipe) ? equipe : undefined)
}

function travauxDuJour(chantier: Obra & { sousTaches?: unknown }, aujourdhui: string): string | undefined {
  const enCours = tachesDuPlanning(chantier.sousTaches, chantier.id).filter(({ debut, fin }) => debut <= aujourdhui && aujourdhui <= fin)
  // Une étape longue (échafaudage) court derrière les autres : la dernière commencée dit mieux ce qui se fait.
  return enCours.sort((a, b) => b.debut.localeCompare(a.debut))[0]?.nom
}

export const nomDeLEmploye = ({ prenom, nom }: { prenom?: string; nom?: string }): string => `${prenom ?? ''} ${nom ?? ''}`.trim()

/** Avancement, retard, chef, équipe et textes d'un chantier : les mêmes sur tous les écrans du design final. */
export function decrireChantier<O extends Obra>(brut: O, contexte: ContexteChantiers): Chantier<O> {
  const { aujourdhui, paysSociete, numeros, employes, equipes, telephoneDe } = contexte
  const fiche = lisible(brut)
  const { id, titre, statut, client, adresse, ville, codePostal, dateDebut, dateFin } = fiche
  const cle = cleDate(aujourdhui)
  const enCours = statut === 'En cours'
  const joursPerdus = enCours ? joursDeRetard(fiche, aujourdhui, paysSociete) : 0
  const chef = employes && chefDuChantier(fiche.membres_ids, employes as readonly EmployeChiffre[])
  const datee = dateDebut !== '' && dateFin !== ''
  return {
    id, numero: numeros.get(id), titre, statut, client, fiche, joursPerdus,
    telephone: telephoneDe?.(fiche),
    adresse: [adresse, [codePostal, ville].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    chef: chef ? nomDeLEmploye(chef) : chef,
    equipe: equipeDe(fiche, equipes), travaux: travauxDuJour(fiche, cle),
    debut: dateDebut ? dateDeCle(dateDebut) : null, fin: dateFin ? dateDeCle(dateFin) : null,
    joursRestants: dateFin ? joursEntre(aujourdhui, dateDeCle(dateFin)) : 0,
    actif: enCours || statut === 'En attente', enRetard: joursPerdus > 0, joursOuvres: semaineParDefaut(fiche.joursTravail),
    avancement: enCours && !datee ? null : avancementSelonStatut(statut, dateDebut, dateFin, cle, calendrierDeLaFiche(fiche, paysSociete)),
  }
}

type Delai = Pick<Chantier, 'enRetard' | 'joursPerdus'> & Partial<Pick<Chantier, 'joursOuvres' | 'statut'>>

/** Délai d'un chantier en toutes lettres : « En retard de 3 jours ouvrés », « Se termine dans 23 jours ». */
export function delaiEnMots({ enRetard, joursPerdus, joursOuvres = true, statut }: Delai, jours: number, isPt: boolean): string {
  if (enRetard) return `${isPt ? 'Atrasada' : 'En retard de'} ${libelleJoursTravail(joursPerdus, joursOuvres, isPt)}`
  if (jours < 0) {
    // Pas encore commencé, il ne perd pas de jours de travail : sa date est seulement passée.
    if (statut === 'En attente') return isPt ? 'Prazo terminado' : 'Délai dépassé'
    return isPt ? 'Prazo terminado sem dia de trabalho perdido' : 'Délai terminé sans jour de travail perdu'
  }
  if (jours === 0) return isPt ? 'Termina hoje' : "Se termine aujourd'hui"
  return isPt ? `Termina dentro de ${compte(jours, 'dia', 'dias', true)}` : `Se termine dans ${compte(jours, 'jour', 'jours', false)}`
}
