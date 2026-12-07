import type { EtatSeguro, Periodicite } from '@/lib/btp/seguros-regles'

// Textes de l'écran Seguros (04/12/2026), en portugais (PT-PT) et en français. Les libellés des types, les dates et les
// délais sont dans lib/btp/seguros-textes.ts depuis le 05/12/2026 : l'alerte du Painel et l'e-mail de rappel s'en
// servent aussi.
export { dateCourte, delai, libelleType } from '@/lib/btp/seguros-textes'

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
