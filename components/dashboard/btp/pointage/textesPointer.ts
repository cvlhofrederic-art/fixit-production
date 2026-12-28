import type { ContextePointage } from '@/lib/btp/pointage-regles'
import type { StatutGps } from './usePointageAuto'

// Textes de l'onglet « Pointer » que montrent l'écran actuel et celui du design final. À part de textes.ts, que
// l'appli Vitfix Equipa embarque.

export function texteStatut(statut: StatutGps, isPt: boolean): string {
  const textes: Record<StatutGps, [string, string]> = {
    arrete: ['Désactivé', 'Desativado'],
    recherche: ['Recherche de votre position…', 'À procura da sua posição…'],
    actif: ['Actif : le pointage démarre dès votre arrivée dans le rayon d’un de vos chantiers.', 'Ativo: o registo começa quando chegar ao raio de uma das suas obras.'],
    refuse: ['Localisation refusée : autorisez-la pour vitfix.io dans les réglages du navigateur, ou pointez à la main.', 'Localização recusada: autorize-a para vitfix.io nas definições do navegador, ou registe o ponto manualmente.'],
    indisponible: ['Position introuvable pour le moment : nouvel essai automatique.', 'Posição indisponível de momento: nova tentativa automática.'],
    non_supporte: ['Ce navigateur ne permet pas la localisation : pointez à la main.', 'Este navegador não permite a localização: registe o ponto manualmente.'],
  }
  return isPt ? textes[statut][1] : textes[statut][0]
}

export const messageAttenteManuel = (isPt: boolean): string => (isPt
  ? 'Registo manual em curso: o registo automático retoma depois de o terminar.'
  : 'Pointage à la main en cours : le pointage automatique reprendra quand vous l’aurez terminé.')

export const messageArriveeDetectee = (titre: string, secondes: number, isPt: boolean): string => (isPt
  ? `Chegada detetada em ${titre}: registo dentro de ${secondes} s.`
  : `Arrivée détectée sur ${titre} : pointage dans ${secondes} s.`)

export const messageSortieDeZone = (secondes: number, isPt: boolean): string => (isPt
  ? `Saiu da zona da obra: saída registada dentro de ${secondes} s, se não voltar.`
  : `Sortie de la zone du chantier : départ pointé dans ${secondes} s si vous n’y revenez pas.`)

export const messageChantierBloque = (titre: string, isPt: boolean): string => (isPt
  ? `Registo terminado em ${titre}: a chegada automática só volta a funcionar nesta obra depois de sair da zona. Para retomar já, registe o ponto manualmente.`
  : `Pointage terminé sur ${titre} : l’arrivée automatique n’y reprendra qu’après votre sortie de la zone. Pour reprendre tout de suite, pointez à la main.`)

export const messagePageOuverte = (isPt: boolean): string => (isPt
  ? 'Mantenha esta página aberta: o navegador para a localização quando a página é fechada ou o telemóvel entra em suspensão.'
  : 'Gardez cette page ouverte : le navigateur arrête la localisation quand la page est fermée ou le téléphone en veille.')

export const messageAucunChantierAffecte = (isPt: boolean): string => (isPt
  ? 'Nenhuma obra em curso lhe está atribuída. O seu responsável atribui-as em Registo de horas › Atribuições.'
  : 'Aucun chantier en cours ne vous est affecté. Votre responsable vous affecte depuis Pointage › Affectations.')

export const messageSansPositionGps = (isPt: boolean): string => (isPt ? 'sem posição GPS: registo manual' : 'sans position GPS : pointage à la main')

const dateCourte = (date: string, isPt: boolean) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { day: '2-digit', month: 'short' })

/** Départs oubliés un jour précédent. */
export function messagePointagesOublies(oublies: ContextePointage['pointagesOublies'], isPt: boolean): string {
  const jours = oublies.map(p => `${dateCourte(p.date, isPt)} (${p.chantierNom || '—'})`).join(', ')
  return isPt
    ? `Saída não registada em ${jours}: estes registos serão fechados sem horas e o seu responsável regulariza-os.`
    : `Départ non pointé le ${jours} : ces pointages seront refermés sans heures et votre responsable les régularisera.`
}
