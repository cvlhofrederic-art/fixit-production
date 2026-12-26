/** Mots d'une phrase du serveur, sans accents ni majuscules : la même erreur s'écrit parfois avec et sans accents. */
const cleDe = (phrase: string): string => phrase.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const SESSION = { fr: 'Votre session a expiré. Reconnectez-vous.', pt: 'A sua sessão expirou. Inicie sessão novamente.' }
const INCONNUE = { fr: "Une erreur est survenue. Réessayez.", pt: 'Ocorreu um erro. Tente novamente.' }
const SAISIE = { fr: 'Vérifiez votre saisie.', pt: 'Verifique os dados introduzidos.' }
const COMPTE = { fr: "Réservé au compte de l'entreprise.", pt: 'Reservado à conta da empresa.' }
const ANNONCE_DISPARUE = { fr: "Cette annonce n'existe plus.", pt: 'Este anúncio já não existe.' }
const EVALUATION_FAITE = { fr: 'Vous avez déjà évalué cette mission.', pt: 'Já avaliou este trabalho.' }
const DEJA_CANDIDAT = { fr: 'Vous avez déjà envoyé une offre pour cette annonce.', pt: 'Já enviou uma proposta para este anúncio.' }

/** Phrases des routes /api/marches, toutes en français, et ce que l'écran en dit dans sa langue. */
const PHRASES: ReadonlyMap<string, { fr: string; pt: string }> = new Map([
  ['authentification requise', SESSION],
  ['authentification ou token requis', SESSION],
  ['session expiree', SESSION],
  ['sessao expirada', SESSION],
  ['non connecte', SESSION],
  ['sessao nao iniciada', SESSION],
  ['donnees invalides', SAISIE],
  ['corps de requete invalide', SAISIE],
  ['profil artisan non trouve', COMPTE],
  ['cette candidature ne vous appartient pas', COMPTE],
  ['non autorise', { fr: "Seul le compte qui a publié cette annonce peut le faire.", pt: 'Só a conta que publicou este anúncio o pode fazer.' }],
  ['publication reservee aux societes btp', COMPTE],
  ["cette fiche societe n'est pas celle de votre compte", COMPTE],
  ['marche non trouve', ANNONCE_DISPARUE],
  ['marche introuvable', ANNONCE_DISPARUE],
  ['candidature introuvable', { fr: "Cette candidature n'existe plus.", pt: 'Esta candidatura já não existe.' }],
  ["ce marche n'est plus ouvert aux candidatures", { fr: "Cette annonce n'accepte plus d'offres.", pt: 'Este anúncio já não aceita propostas.' }],
  ['la date limite de candidature est depassee', { fr: 'Le délai pour répondre est dépassé.', pt: 'O prazo para responder terminou.' }],
  ['nombre maximum de candidatures atteint', { fr: 'Cette annonce a déjà reçu toutes les offres prévues.', pt: 'Este anúncio já recebeu todas as propostas previstas.' }],
  ['abonnement artisan pro requis pour candidater', { fr: 'Un abonnement est demandé pour candidater.', pt: 'É necessária uma subscrição para se candidatar.' }],
  ['rc pro requise', { fr: "Cette annonce demande une assurance RC Pro : ajoutez-la à votre profil.", pt: 'Este anúncio exige um seguro de responsabilidade civil: adicione-o ao seu perfil.' }],
  ['assurance decennale requise', { fr: 'Cette annonce demande une assurance décennale : ajoutez-la à votre profil.', pt: 'Este anúncio exige um seguro decenal: adicione-o ao seu perfil.' }],
  ['certification rge requise', { fr: 'Cette annonce demande la certification RGE.', pt: 'Este anúncio exige a certificação RGE.' }],
  ['certification qualibat requise', { fr: 'Cette annonce demande la certification Qualibat.', pt: 'Este anúncio exige a certificação Qualibat.' }],
  ['vous avez deja soumis une candidature pour ce marche', DEJA_CANDIDAT],
  ['les evaluations ne sont possibles que pour les marches attribues', { fr: "L'évaluation s'ouvre une fois la mission attribuée.", pt: 'A avaliação abre depois de o trabalho ser adjudicado.' }],
  ['vous avez deja soumis une evaluation pour cette candidature', EVALUATION_FAITE],
  ['candidature non trouvee', { fr: "Cette offre n'existe plus.", pt: 'Esta proposta já não existe.' }],
  ['too many requests. please wait before retrying.', { fr: 'Trop de demandes. Réessayez dans quelques minutes.', pt: 'Demasiados pedidos. Tente novamente dentro de alguns minutos.' }],
  ['selectionnez un corps de metier dans le menu deroulant', { fr: 'Choisissez une catégorie ou vos spécialités avant de chercher.', pt: 'Escolha uma categoria ou as suas especialidades antes de pesquisar.' }],
  ['selecione uma categoria primeiro', { fr: 'Choisissez une catégorie ou vos spécialités avant de chercher.', pt: 'Escolha uma categoria ou as suas especialidades antes de pesquisar.' }],
])

/** Erreur du serveur, dite dans la langue de l'écran. Une phrase inconnue n'est jamais montrée telle quelle. */
export function erreurDeLaBourse(phrase: string, isPt: boolean): string {
  const { fr, pt } = PHRASES.get(cleDe(phrase)) ?? INCONNUE
  return isPt ? pt : fr
}
