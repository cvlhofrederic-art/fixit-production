import { joursEntre, type EtatSeguro, type Periodicite } from '@/lib/btp/seguros-regles'

// Textes de l'écran Seguros (04/12/2026), en portugais (PT-PT) et en français.

/** Libellé de chaque type d'assurance (codes de TYPES_SEGURO, lib/btp/seguros-regles.ts). */
const LIBELLES_TYPE: Readonly<Record<string, { pt: string; fr: string }>> = {
  tiers: { pt: 'Responsabilidade civil (terceiros)', fr: 'Responsabilité civile (au tiers)' },
  tous_risques: { pt: 'Danos próprios (todos os riscos)', fr: 'Tous risques' },
  flotte: { pt: 'Seguro de frota', fr: 'Flotte automobile' },
  accidents_travail: { pt: 'Acidentes de trabalho', fr: 'Accidents du travail' },
  responsabilite_civile: { pt: 'Responsabilidade civil (exploração)', fr: 'Responsabilité civile professionnelle' },
  tous_risques_chantier: { pt: 'Seguro de obra (todos os riscos)', fr: 'Tous risques chantier' },
  decennale: { pt: 'Seguro decenal', fr: 'Garantie décennale' },
  multirisque: { pt: 'Multirriscos (instalações)', fr: 'Multirisque (locaux)' },
  materiel: { pt: 'Máquinas e equipamentos', fr: 'Matériel et engins' },
  sante: { pt: 'Saúde', fr: 'Santé et prévoyance' },
  autre: { pt: 'Outro seguro', fr: 'Autre assurance' },
}

export function libelleType(code: string, isPt: boolean): string {
  const libelle = LIBELLES_TYPE[code] ?? LIBELLES_TYPE.autre
  return isPt ? libelle.pt : libelle.fr
}

const LIBELLES_PERIODICITE: Readonly<Record<Periodicite, { pt: string; fr: string; parPt: string; parFr: string }>> = {
  annuelle: { pt: 'Anual', fr: 'Annuelle', parPt: 'ano', parFr: 'an' },
  semestrielle: { pt: 'Semestral', fr: 'Semestrielle', parPt: 'semestre', parFr: 'semestre' },
  trimestrielle: { pt: 'Trimestral', fr: 'Trimestrielle', parPt: 'trimestre', parFr: 'trimestre' },
  mensuelle: { pt: 'Mensal', fr: 'Mensuelle', parPt: 'mês', parFr: 'mois' },
}

export const libellePeriodicite = (p: Periodicite, isPt: boolean): string =>
  (isPt ? LIBELLES_PERIODICITE[p].pt : LIBELLES_PERIODICITE[p].fr)

/** « 350,00 € / ano » */
export function prixParPeriode(prime: number, p: Periodicite, isPt: boolean): string {
  return `${euros(prime, isPt)} / ${isPt ? LIBELLES_PERIODICITE[p].parPt : LIBELLES_PERIODICITE[p].parFr}`
}

export function euros(montant: number, isPt: boolean): string {
  return new Intl.NumberFormat(isPt ? 'pt-PT' : 'fr-FR', { style: 'currency', currency: 'EUR' }).format(montant)
}

/** JJ/MM/AAAA, sans passer par le fuseau du navigateur. */
export function dateCourte(date: string): string {
  const [a, m, j] = date.split('-')
  return `${j}/${m}/${a}`
}

/** « vence hoje », « daqui a 12 dias », « venceu há 3 dias »… */
export function delai(aujourdhui: string, echeance: string, isPt: boolean): string {
  const jours = joursEntre(aujourdhui, echeance)
  if (jours === 0) return isPt ? 'vence hoje' : 'expire aujourd’hui'
  if (jours === 1) return isPt ? 'vence amanhã' : 'expire demain'
  if (jours > 1) return isPt ? `daqui a ${jours} dias` : `dans ${jours} jours`
  if (jours === -1) return isPt ? 'venceu ontem' : 'expirée hier'
  return isPt ? `venceu há ${-jours} dias` : `expirée depuis ${-jours} jours`
}

export const LIBELLES_ETAT: Readonly<Record<EtatSeguro, { pt: string; fr: string; classe: string }>> = {
  expire: { pt: 'Vencido', fr: 'Expirée', classe: 'v5-badge v5-badge-red' },
  a_renouveler: { pt: 'A renovar', fr: 'À renouveler', classe: 'v5-badge v5-badge-orange' },
  a_jour: { pt: 'Em dia', fr: 'À jour', classe: 'v5-badge v5-badge-green' },
}

export function messageErreurSeguros(code: string, isPt: boolean): string {
  const messages: Record<string, [string, string]> = {
    acces_refuse: ['Vous n’avez pas accès à ce module. Demandez-le à votre gérant.', 'Não tem acesso a este módulo. Peça acesso ao seu gerente.'],
    perimetre_illisible: ['Votre accès n’a pas pu être vérifié pour le moment. Réessayez dans un instant.', 'Não foi possível verificar o seu acesso neste momento. Tente novamente dentro de instantes.'],
    reserve_btp: ['Module réservé aux sociétés du BTP.', 'Módulo reservado às empresas de construção.'],
    reserve_a_la_gestion: ['Seul le gérant (ou un compte en accès complet) modifie les assurances.', 'Só o gerente (ou uma conta com acesso total) altera os seguros.'],
    migration_requise: ['Disponible après la mise à jour de la base de données (migration du 04/12/2026).', 'Disponível após a atualização da base de dados (migração de 04/12/2026).'],
    viatura_inconnue: ['Ce véhicule n’est plus dans le répertoire Outillage et véhicules : rechargez la page.', 'Esta viatura já não está no inventário de Ferramentas e viaturas: recarregue a página.'],
    seguro_introuvable: ['Cette assurance n’existe plus : la liste a été rechargée.', 'Este seguro já não existe: a lista foi recarregada.'],
    echeance_non_repoussee: ['La nouvelle échéance doit être après l’actuelle.', 'A nova data de renovação tem de ser posterior à atual.'],
    trop_de_seguros: ['Nombre maximal d’assurances atteint (500).', 'Número máximo de seguros atingido (500).'],
    reseau: ['Pas de réseau : rien n’a été enregistré. Réessayez.', 'Sem rede: nada foi guardado. Tente novamente.'],
  }
  const message = messages[code] ?? ['L’enregistrement a échoué. Réessayez.', 'Não foi possível guardar. Tente novamente.']
  return isPt ? message[1] : message[0]
}
