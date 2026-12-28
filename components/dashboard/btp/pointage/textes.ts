// Textes de l'écran Pointage BTP (français / portugais) partagés par ses onglets.

import {
  ECART_ALERTE_M, PRECISION_APPROXIMATIVE_M, PRECISION_MAX_PLACEMENT_M, type EcartPlacement, type RaisonSansMesure,
} from './positionSurPlace'

type Langue = 'pt' | 'fr'
/** Pays de la société (écrit ici : l'appli Vitfix Equipa embarque ce fichier et n'a pas besoin des modules du pays). */
type PaysSociete = 'PT' | 'FR'

/**
 * « Le mode automatique est facultatif » : sans le téléphone en poche là où il n'est pas proposé (`enPoche` faux : appli
 * Android, d'où il est retiré, voir arrierePlanRetireIci).
 */
function pointFacultatif(isPt: boolean, enPoche: boolean): string {
  if (isPt) {
    return enPoche
      ? 'O modo automático é facultativo: funciona com esta página aberta e, na app Vitfix Pro, também com o telemóvel no bolso se o ativar além disso. Pode pará-lo a qualquer momento; o registo manual tem o mesmo valor.'
      : 'O modo automático é facultativo: funciona com esta página aberta. Pode pará-lo a qualquer momento; o registo manual tem o mesmo valor.'
  }
  return enPoche
    ? 'Le mode automatique est facultatif : il fonctionne page ouverte et, dans l’appli Vitfix Pro, aussi téléphone en poche si vous l’activez en plus. Vous pouvez l’arrêter à tout moment ; le pointage à la main a la même valeur.'
    : 'Le mode automatique est facultatif : il fonctionne page ouverte. Vous pouvez l’arrêter à tout moment ; le pointage à la main a la même valeur.'
}

/**
 * Information des employés sur ce que le pointage automatique enregistre (affichée avant l'activation). `enPoche` faux
 * dans l'appli Android, d'où le pointage téléphone en poche est retiré : il n'y est pas annoncé.
 */
export function noticePointage(isPt: boolean, enPoche: boolean): { titre: string; points: string[] } {
  return isPt
    ? {
        titre: 'Registo de horas: o que é registado',
        points: [
          'Apenas a obra, a hora de chegada, a hora de saída e o modo (automático ou manual).',
          'Em modo automático, a sua posição GPS e a distância à obra ficam no seu telemóvel: não são enviadas nem guardadas.',
          pointFacultatif(true, enPoche),
          'Estas informações são visíveis pela sua entidade empregadora, para o registo do seu tempo de trabalho.',
        ],
      }
    : {
        titre: 'Pointage : ce qui est enregistré',
        points: [
          'Seulement le chantier, l’heure d’arrivée, l’heure de départ et le mode (automatique ou à la main).',
          'En mode automatique, votre position GPS et la distance au chantier restent sur votre téléphone : elles ne sont ni envoyées ni conservées.',
          pointFacultatif(false, enPoche),
          'Ces informations sont visibles par votre employeur, pour le décompte de votre temps de travail.',
        ],
      }
}

/** Rappel avant l'activation : ce qui ne dépend que de la langue de l'écran. */
const RAPPEL: Record<Langue, { titre: string; information: string; confirmation: string }> = {
  pt: {
    titre: 'Antes de ativar o registo automático',
    information: 'Informe previamente cada trabalhador, por escrito: finalidade (registo dos tempos de trabalho), dados registados, quem os consulta e durante quanto tempo são conservados.',
    confirmation: 'Informei os meus trabalhadores e cumpri as formalidades acima.',
  },
  fr: {
    titre: 'Avant d’activer le pointage automatique',
    information: 'Informez au préalable chaque salarié, par écrit : finalité (décompte du temps de travail), données enregistrées, qui les consulte et combien de temps elles sont conservées.',
    confirmation: 'J’ai informé mes salariés et accompli les formalités ci-dessus.',
  },
}

/** Obligations de l'employeur selon le pays de la société, dans la langue de l'écran. */
const OBLIGATIONS: Record<PaysSociete, Record<Langue, string[]>> = {
  PT: {
    pt: [
      'Peça o parecer da comissão de trabalhadores, se existir, e faça uma avaliação de impacto (AIPD).',
      'O Código do Trabalho (art. 20.º) proíbe a vigilância à distância para controlar o desempenho profissional, e a CNPD considera a geolocalização de telemóveis uma forma de vigilância à distância: em caso de dúvida, consulte o seu jurista.',
      'Os registos não podem servir para avaliar o desempenho nem para sancionar. O registo manual continua sempre disponível, com o mesmo valor.',
    ],
    fr: [
      'Demandez l’avis de la commission des travailleurs (comissão de trabalhadores), s’il y en a une, et réalisez une analyse d’impact (AIPD).',
      'Le Code du travail portugais (art. 20) interdit la surveillance à distance pour contrôler la performance professionnelle, et la CNPD considère la géolocalisation des téléphones comme une forme de surveillance à distance : en cas de doute, consultez votre juriste.',
      'Les pointages ne peuvent servir ni à évaluer la performance ni à sanctionner. Le pointage à la main reste toujours possible, avec la même valeur.',
    ],
  },
  FR: {
    pt: [
      'Consulte o CSE (comité social e económico), se existir (empresa com 50 trabalhadores ou mais), e faça uma avaliação de impacto (AIPD).',
      'A jurisprudência francesa só admite o controlo do tempo de trabalho por geolocalização se nenhum outro meio o permitir: o registo automático continua a ser uma ajuda facultativa para o trabalhador, e o registo manual tem sempre o mesmo valor.',
      'Os registos não devem servir para medir o desempenho nem para sancionar.',
    ],
    fr: [
      'Consultez le CSE s’il y en a un (entreprise de 50 salariés et plus) et réalisez une analyse d’impact (AIPD).',
      'La jurisprudence n’admet le contrôle du temps de travail par géolocalisation que si aucun autre moyen ne le permet : le pointage automatique reste une aide facultative pour le salarié, le pointage à la main a toujours la même valeur.',
      'Les pointages ne doivent servir ni à mesurer la performance ni à sanctionner.',
    ],
  },
}

/** Pointage téléphone en poche : même présentation, puis la position de la CNPD (société portugaise, ou salariés au Portugal). */
const EN_POCHE: Record<Langue, { presentation: string; avis: Record<PaysSociete, string> }> = {
  pt: {
    presentation: 'Na app Vitfix Pro, cada trabalhador pode ainda escolher o registo com o telemóvel no bolso (localização « Sempre », zona de pelo menos 150 m à volta da obra, app fechada): só a obra e a hora lhe chegam, mas o acompanhamento é mais intrusivo; nunca o imponha.',
    avis: {
      PT: 'A CNPD (deliberação 7680/2014) não admite que a entidade empregadora ative o GPS dos telemóveis dos trabalhadores: peça o parecer de um advogado antes de o utilizar.',
      FR: 'Para trabalhadores em Portugal, a CNPD (deliberação 7680/2014) não admite que a entidade empregadora ative o GPS dos telemóveis: peça o parecer de um advogado antes de o utilizar.',
    },
  },
  fr: {
    presentation: 'Dans l’appli Vitfix Pro, chaque salarié peut en plus choisir le pointage téléphone en poche (localisation « Toujours », zone d’au moins 150 m autour du chantier, appli fermée) : seuls le chantier et l’heure vous parviennent, mais le suivi est plus intrusif ; ne l’imposez jamais.',
    avis: {
      PT: 'La CNPD (délibération 7680/2014) n’admet pas que l’employeur fasse activer le GPS des téléphones de ses salariés : demandez l’avis d’un avocat avant de l’utiliser.',
      FR: 'Pour des salariés au Portugal, la CNPD (délibération 7680/2014) n’admet pas que l’employeur fasse activer le GPS de leurs téléphones : demandez l’avis d’un avocat avant de l’utiliser.',
    },
  },
}

/**
 * Rappel au gérant avant d'activer le pointage automatique (recherche du 16/11/2026 sur les sources officielles :
 * Conseil d'État 15/12/2017 n° 403776, Code du travail L.1222-4 et L.2312-38, CNIL ; Código do Trabalho art. 20,
 * CNPD délibération 7680/2014 et liste des traitements soumis à analyse d'impact). Le droit est celui du pays de la
 * société, les mots ceux de l'écran. `enPoche` faux dans l'appli Android, d'où le pointage téléphone en poche est retiré
 * (arrierePlanRetireIci) : le point qui le présente n'y est pas affiché.
 */
export function rappelActivation(isPt: boolean, enPoche: boolean, pays: PaysSociete): { titre: string; points: string[]; confirmation: string } {
  const langue: Langue = isPt ? 'pt' : 'fr'
  const { titre, information, confirmation } = RAPPEL[langue]
  const { presentation, avis } = EN_POCHE[langue]
  const points = [information, ...OBLIGATIONS[pays][langue]]
  return { titre, points: enPoche ? [...points, `${presentation} ${avis[pays]}`] : points, confirmation }
}

/**
 * Pointage automatique activé pour la société : ce qu'en lit le gérant. Sans la phrase sur le téléphone en poche dans
 * l'appli Android, d'où il est retiré (`enPoche` faux, voir arrierePlanRetireIci).
 */
export function messageAutoActive(isPt: boolean, enPoche: boolean): string {
  if (isPt) {
    return enPoche
      ? 'Cada colaborador pode ativá-lo no seu telemóvel, no separador Registar ponto. Desativá-lo desliga também o registo com o telemóvel no bolso de todos: cada um terá de o reativar na app.'
      : 'Cada colaborador pode ativá-lo no seu telemóvel, no separador Registar ponto.'
  }
  return enPoche
    ? 'Chaque employé peut l’activer sur son téléphone, dans l’onglet Pointer. La désactiver coupe aussi le pointage téléphone en poche de tous : chacun devra le réactiver dans l’appli.'
    : 'Chaque employé peut l’activer sur son téléphone, dans l’onglet Pointer.'
}

/** Compte non relié à une fiche employé (ou relié à plusieurs) : ce qu'il faut faire. */
export function messageNonRelie(rattachement: 'aucun' | 'ambigu', gerant: boolean, isPt: boolean): string {
  if (rattachement === 'ambigu') {
    return isPt
      ? 'Várias fichas de colaborador (Equipas) têm o e-mail da sua conta: peça ao seu responsável para manter só uma.'
      : 'Plusieurs fiches employé (Équipes) portent l’adresse e-mail de votre compte : demandez à votre responsable de n’en garder qu’une.'
  }
  if (gerant) {
    return isPt
      ? 'Para registar as suas próprias horas, adicione-se em Equipas com o e-mail desta conta.'
      : 'Pour pointer vous-même, ajoutez-vous dans Équipes avec l’adresse e-mail de ce compte.'
  }
  return isPt
    ? 'A sua conta não está ligada a nenhuma ficha de colaborador: peça ao seu responsável para indicar o seu e-mail na sua ficha (módulo Equipas).'
    : 'Votre compte n’est relié à aucune fiche employé : demandez à votre responsable d’indiquer votre adresse e-mail sur votre fiche (module Équipes).'
}

/** Pointage automatique non activé pour la société : texte du gérant ou de l'employé. */
export function messageAutoDesactive(gerant: boolean, isPt: boolean): string {
  if (gerant) {
    return isPt
      ? 'Desativado para a sua empresa. Pode ativá-lo no separador Atribuições; entretanto, registe o ponto manualmente.'
      : 'Désactivé pour votre société. Vous pouvez l’activer dans l’onglet Affectations ; en attendant, pointez à la main.'
  }
  return isPt
    ? 'O registo automático não foi ativado pela sua entidade empregadora: registe o ponto manualmente a partir da lista das suas obras.'
    : 'Non activé par votre employeur : pointez à la main depuis la liste de vos chantiers.'
}

/**
 * Pointage automatique en cours, téléphone hors du chantier sans heure de sortie connue (suivi coupé par une veille ou
 * une page fermée) : l'employé termine à la main ; la dernière présence vue part avec, pour son responsable.
 */
export function messageSortieSansTrace(derniereVue: number | null, isPt: boolean): string {
  if (derniereVue === null) {
    return isPt
      ? 'Já não está na obra, mas este telemóvel não sabe a que horas saiu: termine o registo manualmente.'
      : 'Vous n’êtes plus sur le chantier, mais ce téléphone ne sait pas à quelle heure vous en êtes parti : terminez le pointage à la main.'
  }
  const heure = new Date(derniereVue).toLocaleTimeString(isPt ? 'pt-PT' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })
  return isPt
    ? `O acompanhamento foi interrompido (página fechada ou telemóvel em suspensão) e já não está na obra: última presença registada às ${heure}. Termine o registo manualmente; o seu responsável verá esta hora.`
    : `Le suivi a été interrompu (page fermée ou téléphone en veille) et vous n’êtes plus sur le chantier : dernière présence vue à ${heure}. Terminez le pointage à la main ; votre responsable verra cette heure.`
}

/** Bouton d'un chantier dans « Mes chantiers ». */
export function libelleBoutonChantier(surPlace: boolean, isPt: boolean): string {
  if (surPlace) return isPt ? 'No local' : 'Sur place'
  return isPt ? 'Registar aqui' : 'Pointer ici'
}

/** Message affiché pour un refus de /api/btp/pointage (code d'erreur de la route). */
export function messageErreurPointage(code: string, isPt: boolean): string {
  const messages: Record<string, [string, string]> = {
    chantier_non_affecte: ['Ce chantier ne vous est pas affecté (ou n’est plus en cours).', 'Esta obra não lhe está atribuída (ou já não está em curso).'],
    pointage_auto_desactive: ['Le pointage automatique n’est pas activé pour votre société : pointez à la main.', 'O registo automático não está ativado para a sua empresa: registe o ponto manualmente.'],
    chantier_sans_position: ['Ce chantier n’a pas de position GPS : pointez à la main.', 'Esta obra não tem posição GPS: registe o ponto manualmente.'],
    fiche_absente: ['Votre compte n’est relié à aucune fiche employé.', 'A sua conta não está ligada a nenhuma ficha de colaborador.'],
    perimetre_illisible: ['Votre accès n’a pas pu être vérifié pour le moment : rien n’a été enregistré. Réessayez dans un instant.', 'Não foi possível verificar o seu acesso neste momento: nada foi registado. Tente novamente dentro de instantes.'],
    fiche_ambigue: ['Plusieurs fiches employé portent votre adresse e-mail.', 'Várias fichas de colaborador têm o seu e-mail.'],
    aucun_pointage_en_cours: ['Aucun pointage en cours.', 'Nenhum registo em curso.'],
    pointage_different: ['Le pointage en cours n’a pas été commencé automatiquement sur ce chantier : terminez-le à la main.', 'O registo em curso não foi iniciado automaticamente nesta obra: termine-o manualmente.'],
    reserve_au_gerant: ['Réservé au gérant de la société.', 'Reservado ao gerente da empresa.'],
    confirmation_requise: ['Cochez d’abord la confirmation d’information des salariés.', 'Assinale primeiro a confirmação de informação dos trabalhadores.'],
    migration_requise: ['Disponible après la mise à jour de la base de données (migration du 16/11/2026).', 'Disponível após a atualização da base de dados (migração de 16/11/2026).'],
    migration_requise_appareils: ['Disponible après la mise à jour de la base de données (migration du 17/11/2026).', 'Disponível após a atualização da base de dados (migração de 17/11/2026).'],
    activation_en_cours: ['Une autre activation est en cours pour votre compte : réessayez dans un instant.', 'Outra ativação está em curso para a sua conta: tente novamente dentro de instantes.'],
    reseau: ['Pas de réseau : nouvel essai automatique dans quelques secondes.', 'Sem rede: nova tentativa automática dentro de segundos.'],
  }
  const message = messages[code]
  if (message) return isPt ? message[1] : message[0]
  return isPt ? 'O registo não foi guardado. Tente novamente.' : 'Le pointage n’a pas été enregistré. Réessayez.'
}

/**
 * Refus d'un geste (pointage à la main, téléphone en poche activé, réglage du gérant) : sans réseau, rien ne le renvoie,
 * contrairement à une arrivée ou un départ automatique.
 */
export function messageErreurPointageManuel(code: string, isPt: boolean): string {
  if (code !== 'reseau') return messageErreurPointage(code, isPt)
  return isPt
    ? 'Sem rede: nada foi registado. Verifique a ligação e tente de novo.'
    : 'Pas de réseau : rien n’a été enregistré. Vérifiez la connexion et réessayez.'
}

/**
 * Coupure du téléphone en poche refusée : sans réseau, ce téléphone ne suit déjà plus rien, mais le serveur le croit
 * encore actif et rien ne le lui redira. Réactivé puis coupé avec du réseau, il disparaît aussi du serveur.
 */
export function messageErreurCoupureArrierePlan(code: string, isPt: boolean): string {
  if (code !== 'reseau') return messageErreurPointage(code, isPt)
  return isPt
    ? 'Sem rede: desligado apenas neste telemóvel. Com rede, volte a ativá-lo e desligue-o de novo.'
    : 'Pas de réseau : coupé sur ce téléphone seulement. Avec du réseau, réactivez-le puis coupez-le de nouveau.'
}

/** Durée en heures décimales → « 7 h 30 ». */
export function formatHeures(heures: number): string {
  const minutes = Math.max(0, Math.round(heures * 60))
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

/** Distance lisible : « 350 m » ou « 1,2 km ». */
export function formatDistance(metres: number, isPt: boolean): string {
  if (metres < 1000) return `${Math.round(metres)} m`
  return `${(metres / 1000).toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { maximumFractionDigits: 1 })} km`
}

/** Bouton du gérant qui place un chantier à la position actuelle de son téléphone (onglet Affectations). */
export function libelleBoutonPlacer(mesureEnCours: boolean, isPt: boolean): string {
  if (mesureEnCours) return isPt ? 'A medir a posição…' : 'Mesure de la position…'
  return isPt ? 'Colocar na minha posição atual' : 'Placer à ma position actuelle'
}

/** Pourquoi le chantier n'a pas pu être placé à la position du téléphone. */
export function messagePlacementImpossible(raison: RaisonSansMesure, precisionM: number | undefined, isPt: boolean): string {
  if (raison === 'indisponible') {
    return isPt
      ? 'Este navegador não fornece a posição: abra esta página no seu telemóvel, na obra.'
      : 'Ce navigateur ne donne pas la position : ouvrez cette page sur votre téléphone, sur le chantier.'
  }
  if (raison === 'refusee') {
    return isPt
      ? 'Localização recusada: autorize-a para este site nas definições do navegador e tente de novo.'
      : 'Localisation refusée : autorisez-la pour ce site dans les réglages du navigateur, puis réessayez.'
  }
  if (raison === 'introuvable') {
    return isPt
      ? 'Posição não encontrada: coloque-se no exterior, na obra, e tente de novo.'
      : 'Position introuvable : mettez-vous à l’extérieur, sur le chantier, et réessayez.'
  }
  if (raison === 'annulee') return isPt ? 'Medição interrompida.' : 'Mesure interrompue.'
  const obtenue = precisionM ?? 0
  if (obtenue >= PRECISION_APPROXIMATIVE_M) {
    // Localisation approximative accordée au navigateur (iPhone « Position exacte » coupée, Android « approximative »).
    return isPt
      ? `O telemóvel só fornece uma posição aproximada (± ${formatDistance(obtenue, true)}): autorize a localização exata para este navegador nas definições do telemóvel e tente de novo.`
      : `Le téléphone ne donne qu’une position approximative (± ${formatDistance(obtenue, false)}) : autorisez la position exacte pour ce navigateur dans les réglages du téléphone, puis réessayez.`
  }
  const arrondie = Math.round(obtenue)
  return isPt
    ? `Posição demasiado imprecisa (± ${arrondie} m; no máximo ± ${PRECISION_MAX_PLACEMENT_M} m): coloque-se a céu aberto na obra e tente de novo.`
    : `Position trop imprécise (± ${arrondie} m ; il faut ± ${PRECISION_MAX_PLACEMENT_M} m au plus) : mettez-vous à découvert sur le chantier et réessayez.`
}

/** Ligne de la confirmation qui situe la position mesurée par rapport au repère du chantier. */
function ligneEcart(ecart: EcartPlacement, isPt: boolean): string {
  const distance = formatDistance(ecart.metres, isPt)
  const parAdresse = ecart.reference === 'adresse'
  if (ecart.metres >= ECART_ALERTE_M) {
    if (isPt) return `Atenção: está a ${distance} ${parAdresse ? 'da morada da obra' : 'da posição registada da obra'}. Está mesmo nesta obra?`
    return `Attention : vous êtes à ${distance} ${parAdresse ? 'de l’adresse du chantier' : 'de la position enregistrée du chantier'}. Êtes-vous bien sur ce chantier ?`
  }
  if (isPt) return parAdresse ? `Está a ${distance} da morada da obra.` : `Fica a ${distance} da posição registada até agora.`
  return parAdresse ? `Vous êtes à ${distance} de l’adresse du chantier.` : `C’est à ${distance} de la position enregistrée jusqu’ici.`
}

/** Question posée au gérant avant de remplacer la position d'un chantier par celle de son téléphone. */
export function confirmationPlacement(titre: string, precisionM: number, ecart: EcartPlacement | null, isPt: boolean): string {
  const precision = Math.round(precisionM)
  const lignes = isPt
    ? [
      `Colocar a obra « ${titre} » na sua posição atual (precisão ± ${precision} m)?`,
      'Faça-o na obra, onde os colaboradores trabalham: o registo automático dispara à volta deste ponto.',
    ]
    : [
      `Placer le chantier « ${titre} » à votre position actuelle (précision ± ${precision} m) ?`,
      'Faites-le sur le chantier, là où les employés travaillent : le pointage automatique se déclenche autour de ce point.',
    ]
  if (ecart !== null) lignes.push(ligneEcart(ecart, isPt))
  return lignes.join('\n\n')
}

/** Question posée avant de remplacer une position existante par celle de l'adresse (« Relocaliser l'adresse »). */
export function confirmationRelocaliser(titre: string, isPt: boolean): string {
  return isPt
    ? `Substituir a posição atual da obra « ${titre} » pela da sua morada? Uma posição colocada no local seria perdida.`
    : `Remplacer la position actuelle du chantier « ${titre} » par celle de son adresse ? Une position placée sur place serait perdue.`
}

/** Annonce pour les lecteurs d'écran pendant la mesure (le bouton, désactivé, ne la dit pas). */
export function annonceMesure(titre: string, isPt: boolean): string {
  return isPt
    ? `A medir a posição da obra « ${titre} »: fique imóvel alguns segundos.`
    : `Mesure de la position du chantier « ${titre} » : restez immobile quelques secondes.`
}

/** Confirmation affichée une fois le chantier placé. */
export function messageChantierPlace(precisionM: number, isPt: boolean): string {
  const precision = Math.round(precisionM)
  return isPt ? `Posição da obra colocada aqui (± ${precision} m)` : `Position du chantier placée ici (± ${precision} m)`
}

// ── Téléphone en poche (appli Vitfix Pro, 17/11/2026) ──

/**
 * Information affichée avant la demande d'autorisation du système, bien en vue (exigence de Google Play pour la
 * localisation en arrière-plan : localisation, appli fermée ou non utilisée, fonction concernée).
 */
export function noticeArrierePlan(isPt: boolean): string[] {
  return isPt
    ? [
        'A Vitfix Pro usa a localização deste telemóvel, mesmo com a app fechada ou sem uso, para registar a sua chegada e a sua saída nas obras que lhe estão atribuídas (zona de pelo menos 150 m à volta da obra).',
        'Só a obra e a hora são enviadas à sua entidade empregadora; a sua posição nunca sai do telemóvel. É facultativo: pode desligá-lo aqui a qualquer momento, e o registo manual tem o mesmo valor.',
        'Sem rede durante mais de 12 h, as chegadas e saídas detetadas deixam de contar: registe então o ponto manualmente.',
        'O telemóvel vai pedir-lhe que autorize a localização « Sempre » para a Vitfix Pro.',
      ]
    : [
        'Vitfix Pro utilise la position de ce téléphone, même appli fermée ou non utilisée, pour pointer votre arrivée et votre départ sur les chantiers qui vous sont affectés (zone d’au moins 150 m autour du chantier).',
        'Seuls le chantier et l’heure sont envoyés à votre employeur ; votre position ne quitte jamais le téléphone. C’est facultatif : vous pouvez le couper ici à tout moment, et le pointage à la main a la même valeur.',
        'Sans réseau pendant plus de 12 h, les arrivées et départs détectés ne comptent plus : pointez alors à la main.',
        'Le téléphone vous demandera d’autoriser la position « Toujours » pour Vitfix Pro.',
      ]
}

/** Ce que l'employé doit faire quand l'autorisation « Toujours » manque. */
export function messageAutorisationArrierePlan(autorisation: 'partielle' | 'refusee', isPt: boolean): string {
  if (autorisation === 'partielle') {
    return isPt
      ? 'A localização só está autorizada durante a utilização da app: nas definições do telemóvel, escolha « Permitir sempre » para a Vitfix Pro e volte a tentar.'
      : 'La position n’est autorisée que pendant l’utilisation de l’appli : dans les réglages du téléphone, choisissez « Toujours autoriser » pour Vitfix Pro, puis réessayez.'
  }
  return isPt
    ? 'Localização recusada: autorize-a para a Vitfix Pro nas definições do telemóvel, ou continue a registar o ponto com a página aberta ou manualmente.'
    : 'Localisation refusée : autorisez-la pour Vitfix Pro dans les réglages du téléphone, ou continuez à pointer page ouverte ou à la main.'
}

/** État du pointage téléphone en poche pour ce compte. */
export function statutArrierePlan(
  etat: 'actif' | 'ailleurs' | 'inactif' | 'sans_autorisation' | 'zones_indisponibles', isPt: boolean,
): string {
  const textes: Record<typeof etat, [string, string]> = {
    actif: [
      'Activé sur ce téléphone : arrivée et départ pointés tout seuls sur vos chantiers, même téléphone en poche. La page ouverte n’est plus nécessaire.',
      'Ativado neste telemóvel: chegada e saída registadas automaticamente nas suas obras, mesmo com o telemóvel no bolso. Já não é preciso ter a página aberta.',
    ],
    ailleurs: [
      'Un autre téléphone (ou une installation précédente de l’appli) pointe pour vous en arrière-plan. L’activer ici le coupe là-bas.',
      'Outro telemóvel (ou uma instalação anterior da app) regista o ponto por si em segundo plano. Ativá-lo aqui desliga-o lá.',
    ],
    zones_indisponibles: [
      'Activé sur ce téléphone, mais il ne surveille pas tous vos chantiers (localisation du téléphone coupée ?) : rallumez-la, puis revenez dans l’appli ; en attendant, pointez à la main.',
      'Ativado neste telemóvel, mas não acompanha todas as suas obras (localização do telemóvel desligada?): volte a ligá-la e regresse à app; entretanto, registe o ponto manualmente.',
    ],
    sans_autorisation: [
      'Activé sur ce téléphone, mais la position « Toujours » n’est plus autorisée pour Vitfix Pro : rien n’est pointé en arrière-plan. Rétablissez-la dans les réglages du téléphone ; en attendant, pointez à la main.',
      'Ativado neste telemóvel, mas a localização « Sempre » já não está autorizada para a Vitfix Pro: nada é registado em segundo plano. Reponha-a nas definições do telemóvel; entretanto, registe o ponto manualmente.',
    ],
    inactif: ['Désactivé', 'Desativado'],
  }
  return isPt ? textes[etat][1] : textes[etat][0]
}

export function messageArrierePlanActive(isPt: boolean): string {
  return isPt ? 'Registo com o telemóvel no bolso ativado' : 'Pointage téléphone en poche activé'
}

export function messageArrierePlanCoupe(isPt: boolean): string {
  return isPt ? 'Registo com o telemóvel no bolso desligado' : 'Pointage téléphone en poche coupé'
}

export function messageArrierePlanEchec(isPt: boolean): string {
  return isPt
    ? 'Não foi possível ativar o registo com o telemóvel no bolso. Tente de novo.'
    : 'Le pointage téléphone en poche n’a pas pu être activé. Réessayez.'
}

/** Appli Android (mode retiré le 26/11/2026) : ce qu'une version de test de l'appli y avait activé vient d'être coupé. */
export function messageArrierePlanRetire(isPt: boolean): string {
  return isPt
    ? 'O registo com o telemóvel no bolso já não está disponível na app Android: foi desligado neste telemóvel. Registe o ponto com a página aberta ou manualmente.'
    : 'Le pointage téléphone en poche n’est plus proposé dans l’appli Android : il a été coupé sur ce téléphone. Pointez page ouverte ou à la main.'
}

/** Chantiers suivis par le téléphone (zones du système), mis à jour à chaque ouverture de l'écran. */
export function messageZonesArrierePlan(zones: number, isPt: boolean): string {
  if (zones === 0) {
    return isPt
      ? 'Nenhuma das suas obras tem posição GPS: nada é acompanhado por agora. As obras acompanhadas são atualizadas sempre que abre este ecrã.'
      : 'Aucun de vos chantiers n’a de position GPS : rien n’est suivi pour l’instant. Les chantiers suivis se mettent à jour à chaque ouverture de cet écran.'
  }
  const pluriel = zones > 1 ? 's' : ''
  const nombre = isPt ? `${zones} obra${pluriel} acompanhada${pluriel}` : `${zones} chantier${pluriel} suivi${pluriel}`
  return isPt
    ? `${nombre} (20 no máximo). Quando lhe atribuírem uma nova obra, abra este ecrã: as obras acompanhadas são atualizadas a cada abertura.`
    : `${nombre} (20 au plus). Quand on vous affecte un nouveau chantier, ouvrez cet écran : les chantiers suivis se mettent à jour à chaque ouverture.`
}

/** Zones que le téléphone surveille vraiment, quand il n'en surveille pas autant qu'il faudrait. */
export function messageZonesIncompletes(surveillees: number, voulues: number, isPt: boolean): string {
  return isPt ? `Obras acompanhadas: ${surveillees} de ${voulues}.` : `Chantiers suivis : ${surveillees} sur ${voulues}.`
}

/** Aucun chantier affecté n'a de position : rien à confier au téléphone pour l'instant. */
export function messageAucuneZone(isPt: boolean): string {
  return isPt
    ? 'Nenhuma das suas obras tem posição GPS: não há nada a acompanhar por agora. O registo com o telemóvel no bolso poderá ser ativado quando o seu responsável localizar uma obra.'
    : 'Aucun de vos chantiers n’a de position GPS : il n’y a rien à suivre pour l’instant. Le pointage téléphone en poche pourra être activé quand votre responsable aura localisé un chantier.'
}

/** Carte du pointage page ouverte, quand ce téléphone est enregistré pour pointer en arrière-plan (en panne ou non). */
export function messageRemplaceParArrierePlan(enPanne: boolean, isPt: boolean): string {
  if (enPanne) {
    return isPt
      ? 'O registo com o telemóvel no bolso está ativado neste telemóvel, mas não funciona de momento (ver abaixo): registe o ponto manualmente.'
      : 'Le pointage téléphone en poche est activé sur ce téléphone mais ne fonctionne pas pour l’instant (voir ci-dessous) : pointez à la main.'
  }
  return isPt
    ? 'Assegurado pelo registo com o telemóvel no bolso, ativado neste telemóvel: não é preciso manter esta página aberta.'
    : 'Assuré par le pointage téléphone en poche, activé sur ce téléphone : inutile de garder cette page ouverte.'
}
