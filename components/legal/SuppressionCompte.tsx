// Page publique « Supprimer votre compte Vitfix Pro », en français (/fr/confidentialite/suppression-compte/, app/(commun))
// et en portugais (/pt/privacidade/eliminar-conta/) : l'adresse à donner à Google Play pour la suppression du compte
// (https://support.google.com/googleplay/android-developer/answer/13327111). Lisible sans connexion ; elle nomme
// l'appli (Vitfix Pro) et l'éditeur (Vitfix), met les étapes en tête, dit ce qui est effacé, ce qui est gardé, combien
// de temps et pourquoi.
//
// Ce qu'elle affirme suit le code et la politique de confidentialité, sans rien y ajouter :
// - étapes et libellés : ceux de la page « Mes données » (components/legal/MesDonneesRgpd.tsx, rgpd.* de locales/) et
//   des liens des réglages (components/common/LienSuppressionCompte.tsx) ; la suppression y aboutit pour tout compte
//   de l'appli (suppressionEnLigneOuverte, lib/suppression-compte.ts, que la route applique aussi) ;
// - données effacées : celles que supprime DELETE /api/user/delete-account (app/api/user/delete-account/route.ts) : ses
//   tables, dont la fiche de particulier (profiles_client, créée par /api/bookings : nom, téléphone, adresse ; en
//   production id = le compte) et ses favoris (client_favorites, /api/favorites), les avis reçus par la fiche
//   (booking_reviews, reviews), ses déclarations sociales, ses parrainages (ceux qu'elle a faits : referrals en cascade
//   avec leur journal, referral_risk_log de la fiche, lien des filleuls retiré ; celui par lequel elle s'est inscrite :
//   son journal anti-fraude effacé, ce que le parrainage du parrain a noté de son inscription vidé, sa fiche retirée de
//   la description du crédit du parrain, décision de Frédéric du 28/11/2026), le journal de l'équipe d'une société
//   (pro_team_audit_log), les avis laissés par le compte (reviews ; ceux de booking_reviews, ses rapports, rapports_btp,
//   et ses messages, conversation_messages, partent avec lui une fois appliquée la migration 20261128c : ci-dessous),
//   puis les
//   fichiers du stockage rangés sous les dossiers du compte (lib/suppression-compte-fichiers.ts : photo de profil et
//   logo, photos de chantier, documents de Conformité et photos des Références chantiers, libellés des menus du tableau
//   de bord V5 et de l'espace mobile, pièces d'inscription) et ses sessions de suivi GPS, retrouvées par son index quel
//   que soit leur âge (contenu d'une session : app/api/tracking/update/route.ts). Toute nouvelle version d'une photo,
//   d'un logo ou d'une pièce est rangée sous ces dossiers (/api/upload et inscription depuis le 28/10/2026,
//   /api/save-logo depuis la mise en production de ce correctif) et part avec le compte. Un fichier rangé hors de ces
//   dossiers mais désigné par une colonne du compte (fichier plus ancien, ou logo de la société déposé par un salarié)
//   n'est pas effacé par la route : elle le signale au support (réponse 207 et e-mail au support envoyé avant la
//   réponse, avec son chemin et sa colonne : lib/suppression-compte-signalement.ts), qui l'efface à la main dans les
//   30 jours après avoir vérifié que rien d'autre ne le désigne (docs/conformite/sentry-alerts.md, alerte 8) ;
// - copie en cache : en offre FREE de Supabase, l'effacement d'un fichier n'invalide ni le cache du CDN (invalidation
//   automatique et purge : « Pro Plan and above », https://supabase.com/docs/guides/storage/cdn/smart-cdn et
//   /purge-cdn-cache) ni celui d'un navigateur ; une copie reste disponible à l'ancienne adresse au plus pendant la
//   durée de cache de son envoi : 24 heures pour une photo ou un logo de /api/save-logo (DUREE_CACHE_IMAGE_ARTISAN),
//   une heure pour les autres envois des fichiers du compte (DUREE_CACHE_DEPOT : /api/upload, /api/artisan-photos,
//   pièces d'inscription, suivi GPS ; chaque envoi la pose, tests/lib/durees-cache-envois.test.ts), un an pour une
//   photo ou un logo envoyé par /api/save-logo avant la mise en production de ce correctif (depuis le 23/10/2026) ;
// - conservé, avec sa durée et sa raison (aucune autre phrase de la page ne dit garder quoi que ce soit, sauf la copie
//   en cache, bornée) : devis et factures, leur numérotation et leurs brouillons (10 ans ; refus 409 de la route, qui
//   compte les brouillons, doc_sequences en ON DELETE RESTRICT ; la procédure du support garde les brouillons avec les
//   documents), le profil professionnel que ces documents ou leur seule numérotation désignent (devis.artisan_id et
//   factures.artisan_id en ON DELETE RESTRICT : la fiche reste, réduite aux mentions de l'émetteur que garde la
//   requête 7 de la procédure, assurance et médiateur compris tant que le comptable ne les a pas tranchés, cas B ; la
//   requête 0 y mène aussi un compte qui n'a que la numérotation), les autres pièces comptables d'une société
//   (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie :
//   ON DELETE RESTRICT, refus de la base, gardées par le support comme les factures ; DC4, pointages et charges fixes
//   sont, eux, effacés à la main), les chantiers auxquels ces documents se rattachent (chantier_id de devis, factures,
//   situations, retenues et dépenses : la requête 5 les garde, la requête 7 les vide de leur client, de leur adresse,
//   de leur description, de leur équipe et de leur position ; relecture adverse du 28/11/2026), ce qu'un salarié a
//   fait pour sa société (à la société, qui le gère : la route
//   n'efface jamais ce qui est à la société ; ses Références chantiers et ses documents de Conformité, rangés sous son
//   compte, partent avec lui) et le journal de sécurité (audit_logs : ligne écrite par la route avant la suppression, et
//   par l'export des données ; les connexions n'y sont écrites que depuis la page de connexion des syndics ; user_id en
//   ON DELETE SET NULL, purge à un an par la tâche audit_logs_cleanup de la migration 20261128, à appliquer en
//   production avant de donner l'adresse à Google Play : la tâche de la migration 042 n'y existe pas, relevé du
//   28/11/2026). Relevé de la production du 27/11/2026 : aucun objet dans les seaux tracking, booking-attachments,
//   artisan-photos ni dans aucun autre seau que profile-photos et artisan-documents ; les 9 fichiers que plus rien ne
//   désigne y relèvent d'un effacement à la main, dont la page ne dépend pas ;
// - suppression faite à la main (demande par e-mail, compte refusé en ligne) : le support efface les données et les
//   fichiers du compte dans les 30 jours, sauf ce que « conservé » garde (docs/conformite/sentry-alerts.md,
//   « Suppression faite à la main ») ;
// - 30 jours : privacy.retention de locales/fr.json et pt.json ; refus 500 quand la base refuse de supprimer le compte,
//   faute de cascade (données d'une société et numérotation des devis et factures en ON DELETE RESTRICT, migration
//   20260612000002 ; charges fixes, migration 060 ; offres et candidatures de la Bourse aux Marchés, migration 006 ;
//   tests/helpers/cles-suppression-compte.ts, BLOQUANTES_APRES_MIGRATIONS_B_C) ;
// - compte qui a laissé un avis, écrit un rapport ou envoyé un message : sans action d'après le relevé de la production
//   du 28/11/2026, booking_reviews.client_id, rapports_btp.owner_id (et rapports_btp.chantier_id vers ses chantiers) et
//   conversation_messages.sender_id (vérifiée avant que la cascade des conversations n'efface leurs messages) font
//   refuser la suppression (500) jusqu'à la migration 20261128c, qui efface avis et rapports avec le compte et retire
//   l'expéditeur de ses messages (tests/migrations/suppression_compte_avis_rapports_messages.execution.test.ts) ; la
//   page ne nomme plus ce refus : la migration s'applique avant de donner l'adresse à Google Play (MOBILE_GUIDE.md) ;
// - professionnel qui a reçu une réservation, un avis, une déclaration sociale ou un filleul : sa fiche et ce qui la
//   désigne sont effacés en ligne (phase 3 de la route, fiche dépubliée d'abord, par la base puis par la route) une fois
//   appliquée la migration 20261128b (profiles_artisan.user_id en set null, et déclencheur qui dépublie la fiche dont le
//   compte disparaît) ; avant elle, la fiche part en cascade avec le compte et la base refuse la suppression (500), un
//   refus que la page ne nomme pas : la migration s'applique une fois terminé et vérifié le déploiement de la route,
//   jamais avant, et avant de donner l'adresse à Google Play (MOBILE_GUIDE.md) ;
// - salarié d'une société : ses devis et factures appartiennent à la société (route, commentaire du 25/11/2026), comme
//   sa fiche d'équipe (pro_team_members, membres_btp), ses pointages (pointages_btp : heures et, en mode géolocalisé,
//   positions d'arrivée et de départ), les rapports qu'il écrit pour elle (rapports_btp, que /api/btp range au compte
//   de la société), ses messages dans les conversations de la société (gardés sans expéditeur, migration
//   20261128c), ses notes de frais et leurs justificatifs (contas_btp : owner_id la société, auteur_id sans clé), les
//   documents de sa fiche (documents_salaries_btp : owner_id la société, justificatifs qu'il a envoyés compris) et les
//   fichiers de la société qu'il a déposés, que la route ne touche pas ;
// - société BTP (décision de Frédéric du 19/12/2026) : les documents de ses salariés et de l'entreprise
//   (documents_salaries_btp, migration 20261204), ses notes de frais et leurs justificatifs, photos ou PDF
//   (contas_btp et contas_btp_fichiers, migration 20261204c) et les documents pour l'équipe de ses chantiers
//   (documents_obra_btp, migration 20261218) sont effacés avec son compte, jamais avec celui d'un salarié : owner_id
//   en cascade, fichiers rangés sous son dossier dans les seaux documents-salaries, contas-btp et documents-obra
//   (dossiersDuCompte), en ligne comme à la main (procédure du support : requête 5, et requête 1 pour les fichiers).
//   Vitfix les traite pour la société, responsable du traitement (décision du 06/12/2026 pour les notes de frais,
//   app/api/user/export-data/route.ts, étendue le 19/12/2026 aux deux autres), qui choisit leur effacement en
//   supprimant son compte (RGPD, art. 28.3.g) : la page l'invite à les télécharger avant, sur vitfix.io (l'appli masque
//   les archives ZIP : telechargementsDisponibles, toutTelechargerDisponible), depuis les écrans nommés comme dans le
//   menu BTP (hooks/useModulesConfig.ts), qu'elle supprime son compte en ligne ou nous le demande (une société qui a
//   des devis ou des factures est refusée en ligne : 409). Ce ne sont pas les « autres pièces comptables » gardées
//   10 ans : la page y nomme les « dépenses saisies dans les chantiers » (depenses_btp), jamais « dépenses » seul, car
//   l'écran Notes de frais appelle aussi « dépense » chaque note, et la fiche d'un chantier montre celles qui y sont
//   rattachées (lib/btp/contas-obra.ts). Un salarié qui supprime son compte n'ouvre plus les documents de sa fiche
//   (/api/btp/espace-salarie) : la page l'invite à les télécharger avant, depuis l'écran nommé comme dans le menu
//   (components/dashboard/menu-pro/menu-btp.ts).
// Mise en page des pages légales (components/legal/PolitiqueConfidentialite.tsx). Chaque phrase est écrite dans les deux
// langues côte à côte : la page FR et la page PT ne divergent pas sans que le test le voie
// (tests/components/suppression-compte-page-publique.test.tsx).
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { CONTACT_EMAIL, SITE_URL } from '@/lib/constants'
import { titreAvecMarque } from '@/lib/seo/titre-avec-marque'
import {
  CHEMIN_MES_DONNEES,
  CHEMIN_PAGE_SUPPRESSION,
  CHEMIN_POLITIQUE_CONFIDENTIALITE,
  MOT_CONFIRMATION_SUPPRESSION,
  type LangueSuppression,
} from '@/lib/suppression-compte'

type Bilingue = Readonly<Record<LangueSuppression, string>>
type Ligne = Bilingue & { readonly id: string }
/** Phrase coupée autour d'un lien (avant, texte du lien, après…). */
type Morceaux<Cle extends string> = Readonly<Record<Cle, Bilingue>>

const TITRE: Bilingue = {
  fr: 'Supprimer votre compte Vitfix Pro',
  pt: 'Eliminar a sua conta Vitfix Pro',
}

const DESCRIPTION: Bilingue = {
  fr: 'Supprimer votre compte Vitfix Pro dans l’application, sur vitfix.io ou par e-mail : les étapes, les données effacées, celles qui sont conservées et pourquoi.',
  pt: 'Como eliminar a sua conta Vitfix Pro na aplicação, em vitfix.io ou por e-mail: os passos, os dados eliminados, os que são conservados e porquê.',
}

const INTRO: Bilingue = {
  fr: 'L’application Vitfix Pro, publiée par Vitfix, utilise le même compte que le site vitfix.io. Voici comment supprimer ce compte, et ce que deviennent vos données.',
  pt: 'A aplicação Vitfix Pro, publicada pela Vitfix, usa a mesma conta que o site vitfix.io. Saiba como eliminar esta conta e o que acontece aos seus dados.',
}

// Les mots entre ** ** sont mis en gras : ce sont les libellés des écrans.
const ETAPES_TITRE: Bilingue = {
  fr: 'Supprimer votre compte vous-même',
  pt: 'Eliminar a conta por si próprio',
}
const ETAPES: ReadonlyArray<Ligne> = [
  {
    id: 'ouvrir',
    fr: 'Ouvrez l’application **Vitfix Pro**, ou connectez-vous sur **vitfix.io**.',
    pt: 'Abra a aplicação **Vitfix Pro** ou inicie sessão em **vitfix.io**.',
  },
  {
    id: 'reglages',
    fr: 'Ouvrez l’onglet **Compte**, en bas de l’écran, ou **Mon profil** dans le menu (encadré **Sécurité** pour un compte professionnel), puis appuyez sur **Supprimer mon compte**.',
    pt: 'Abra o separador **Conta**, na parte inferior do ecrã, ou **O meu perfil** no menu (secção **Segurança**, numa conta profissional), e toque em **Eliminar a minha conta**.',
  },
  {
    id: 'confirmer',
    fr: `Sur la page **Mes données personnelles**, appuyez sur **Supprimer mon compte**, tapez **${MOT_CONFIRMATION_SUPPRESSION.fr}**, puis appuyez sur **Confirmer la suppression**.`,
    pt: `Na página **Os meus dados pessoais**, toque em **Eliminar a minha conta**, escreva **${MOT_CONFIRMATION_SUPPRESSION.pt}** e toque em **Confirmar eliminação**.`,
  },
  {
    id: 'fin',
    fr: 'Votre compte est alors supprimé, et vous êtes déconnecté.',
    pt: 'A sua conta é então eliminada e a sessão é terminada.',
  },
]
const LIEN_DIRECT: Morceaux<'avant' | 'lien' | 'apres'> = {
  avant: { fr: 'Vous pouvez aussi ouvrir directement la page ', pt: 'Também pode abrir diretamente a página ' },
  lien: { fr: 'Mes données personnelles', pt: 'Os meus dados pessoais' },
  apres: {
    fr: ' (connexion requise). Avant de supprimer votre compte, vous pouvez y télécharger vos données.',
    pt: ' (é necessário iniciar sessão). Antes de eliminar a conta, pode descarregar aí os seus dados.',
  },
}

const EFFACE_TITRE: Bilingue = { fr: 'Ce qui est effacé', pt: 'O que é eliminado' }

const EMAIL_TITRE: Bilingue = { fr: 'Ou par e-mail', pt: 'Ou por e-mail' }
const EMAIL: Morceaux<'avant' | 'apres' | 'objet'> = {
  avant: { fr: 'Écrivez à ', pt: 'Escreva para ' },
  apres: {
    fr: ` depuis l’adresse e-mail de votre compte, en demandant la suppression de votre compte Vitfix Pro. Nous traitons la demande à la main : l’adresse de votre compte nous permet de vérifier qu’elle vient bien de vous. Nous effaçons alors, dans les 30 jours, les données et les fichiers listés dans « ${EFFACE_TITRE.fr} ».`,
    pt: ` a partir do endereço de e-mail da sua conta, a pedir a eliminação da sua conta Vitfix Pro. Tratamos o pedido manualmente: o endereço da sua conta permite-nos confirmar que o pedido é seu. Eliminamos então, no prazo de 30 dias, os dados e os ficheiros indicados em «${EFFACE_TITRE.pt}».`,
  },
  objet: { fr: 'Suppression de mon compte Vitfix Pro', pt: 'Eliminação da minha conta Vitfix Pro' },
}

const EFFACE: ReadonlyArray<Ligne> = [
  {
    id: 'compte',
    fr: '**Votre compte** : adresse e-mail, mot de passe et nom.',
    pt: '**A sua conta**: endereço de e-mail, palavra-passe e nome.',
  },
  {
    id: 'particulier',
    fr: '**Votre profil de particulier** : nom, téléphone et adresse.',
    pt: '**O seu perfil de particular**: nome, telefone e morada.',
  },
  {
    id: 'profil',
    fr: '**Votre profil professionnel** : nom de l’entreprise, coordonnées, présentation, prestations, disponibilités, absences et avis reçus.',
    pt: '**O seu perfil profissional**: nome da empresa, contactos, apresentação, serviços, disponibilidades, ausências e avaliações recebidas.',
  },
  {
    id: 'activite',
    fr: '**Votre activité** : réservations, favoris, avis laissés, messages envoyés, rapports de chantier, notifications, abonnement, déclarations sociales et vos parrainages.',
    pt: '**A sua atividade**: reservas, favoritos, avaliações deixadas, mensagens enviadas, relatórios de obra, notificações, subscrição, declarações à Segurança Social e as suas referenciações no programa de recomendação.',
  },
  {
    id: 'societe',
    fr: '**Pour une société** : la liste de son équipe, les documents de ses salariés et de l’entreprise (fiches de paie, contrats, attestations…), ses notes de frais avec leurs justificatifs, même rattachées à un chantier, et les documents pour l’équipe de ses chantiers. Téléchargez-les sur vitfix.io (écrans Équipes, Notes de frais et Chantiers) avant de supprimer le compte ou de nous demander sa suppression : nous ne pourrons plus vous les fournir ensuite.',
    pt: '**No caso de uma empresa**: a lista da sua equipa, os documentos dos seus trabalhadores e da empresa (recibos de vencimento, contratos, declarações…), as compras da equipa registadas em Contas, mesmo quando ligadas a uma obra, com os respetivos comprovativos, e os documentos para a equipa das suas obras. Descarregue-os em vitfix.io (ecrãs Equipas, Contas e Obras) antes de eliminar a conta ou de nos pedir que a eliminemos: depois, já não os poderemos fornecer.',
  },
  {
    id: 'fichiers',
    fr: '**Vos fichiers** : photo de profil, logo, photos de chantier, documents de Conformité (Wallet conformité dans l’appli), photos des Références chantiers (Portfolio) et justificatifs d’inscription (Kbis, pièce d’identité, attestation d’assurance).',
    pt: '**Os seus ficheiros**: fotografia de perfil, logótipo, fotografias de obra, documentos de Conformidade (Carteira de conformidade na aplicação), fotografias das Referências de obra e documentos da inscrição (certidão permanente, documento de identificação, apólice de seguro).',
  },
  {
    id: 'suivi',
    fr: '**Suivi GPS** : vos sessions de suivi (position, nom affiché, intitulé et adresse de l’intervention, liens des photos, heure de départ).',
    pt: '**Seguimento GPS**: as suas sessões de seguimento (localização, nome apresentado, título e morada da intervenção, ligações das fotografias, hora de partida).',
  },
]
const EFFACE_DELAI: Bilingue = {
  fr: 'Comme le prévoit notre politique de confidentialité, ces données sont supprimées dans un délai de 30 jours après la suppression du compte. La suppression en ligne les efface aussitôt ; ce qu’elle ne peut pas effacer elle-même, notamment les fichiers les plus anciens, enregistrés hors du dossier de votre compte, notre équipe l’efface à la main dans ce délai, après avoir vérifié qu’il est bien à vous. Une copie d’un fichier effacé peut toutefois rester disponible à son ancienne adresse, dans le cache de notre hébergeur de fichiers ou d’un navigateur qui l’a déjà ouvert, pendant 24 heures au plus ; jusqu’à un an pour une photo de profil ou un logo plus anciens, enregistrés avec une durée de cache d’un an.',
  pt: 'Como prevê a nossa política de privacidade, estes dados são eliminados no prazo de 30 dias após a eliminação da conta. A eliminação online apaga-os de imediato; o que não consegue apagar por si só, nomeadamente os ficheiros mais antigos, guardados fora da pasta da sua conta, é apagado manualmente pela nossa equipa dentro desse prazo, depois de confirmar que lhe pertence. Uma cópia de um ficheiro eliminado pode, no entanto, continuar disponível no endereço antigo do ficheiro, na cache do nosso serviço de alojamento de ficheiros ou de um navegador que já o tenha aberto, durante 24 horas, no máximo; até um ano, no caso de uma fotografia de perfil ou de um logótipo mais antigos, guardados com uma duração de cache de um ano.',
}

const CONSERVE_TITRE: Bilingue = { fr: 'Ce qui est conservé, et combien de temps', pt: 'O que é conservado e durante quanto tempo' }
const CONSERVE: ReadonlyArray<Ligne> = [
  {
    id: 'documents',
    fr: '**Devis et factures**, avec leur numérotation et leurs brouillons : 10 ans, la durée de conservation des documents comptables imposée par la loi, que nous appliquons aussi aux brouillons. Un compte qui en contient ne peut pas être supprimé en ligne (voir ci-dessous).',
    pt: '**Orçamentos e faturas**, com a respetiva numeração e os respetivos rascunhos: 10 anos, o prazo de conservação dos documentos contabilísticos imposto por lei, que aplicamos também aos rascunhos. Uma conta que os contenha não pode ser eliminada online (ver abaixo).',
  },
  {
    id: 'emetteur',
    fr: '**Profil professionnel d’un compte dont les devis, les factures ou leur numérotation sont conservés** : le nom, la forme juridique, le capital, l’adresse et les identifiants légaux de l’émetteur, et les mentions de son assurance professionnelle et de son médiateur, qui figurent sur ces documents : 10 ans, comme eux.',
    pt: '**Perfil profissional de uma conta cujos orçamentos, faturas ou respetiva numeração são conservados**: o nome, a forma jurídica, o capital social, a morada e os números de identificação legal do emitente, e as menções do seu seguro profissional e da entidade de resolução alternativa de litígios, que constam desses documentos: 10 anos, tal como eles.',
  },
  {
    id: 'pieces',
    fr: '**Pour une société** : ses autres pièces comptables (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie) : 10 ans, la durée de conservation des pièces comptables imposée par la loi. Elles empêchent aussi la suppression en ligne (voir ci-dessous).',
    pt: '**No caso de uma empresa**: os seus outros documentos contabilísticos (despesas registadas nas obras, autos de medição, retenções de garantia): 10 anos, o prazo de conservação dos documentos contabilísticos imposto por lei. Também impedem a eliminação online (ver abaixo).',
  },
  {
    id: 'chantiers',
    fr: '**Pour une société, les chantiers auxquels se rattachent ces devis, factures et autres pièces comptables** : leur titre, leurs dates, leur budget, leur statut, leurs taux et montants (marge prévue, taux de TVA, montant facturé, acompte reçu, pénalité de retard) et le rayon du pointage, sans client, adresse, description, équipe ni position : 10 ans, comme ces documents.',
    pt: '**No caso de uma empresa, as obras a que se referem esses orçamentos, faturas e outros documentos contabilísticos**: o título, as datas, o valor previsto, o estado, as taxas e os montantes (margem prevista, taxa de IVA, montante faturado, adiantamento recebido, penalização por atraso) e o raio do registo de ponto, sem cliente, morada, descrição, equipa nem localização: 10 anos, tal como esses documentos.',
  },
  {
    id: 'salarie',
    fr: '**Salarié d’une société inscrite sur Vitfix** : les devis et les factures que vous avez établis pour elle appartiennent à la société et restent dans son compte, comme les photos et les rapports de ses chantiers, le logo ou la photo de la société que vous avez changés dans Mon profil, votre fiche dans son équipe (nom, e-mail, téléphone), vos pointages (heures et, pour un pointage géolocalisé, position), vos notes de frais avec leurs justificatifs, les documents de votre fiche (fiches de paie, contrat, justificatifs que vous avez envoyés…) et les messages que vous avez envoyés dans ses conversations. La société les gère et décide de leur durée de conservation. Une fois votre compte supprimé, vous n’y aurez plus accès : téléchargez avant, sur vitfix.io (écran Mon espace salarié), vos fiches de paie et vos autres documents. Les photos que vous avez ajoutées aux Références chantiers et les documents de Conformité déposés depuis votre compte sont, eux, effacés avec lui.',
    pt: '**Trabalhador de uma empresa inscrita na Vitfix**: os orçamentos e as faturas que emitiu para ela pertencem à empresa e ficam na conta dela, tal como as fotografias e os relatórios das obras da empresa, o logótipo ou a fotografia da empresa que alterou em O meu perfil, a sua ficha na equipa (nome, e-mail, telefone), os seus registos de ponto (horas e, quando o registo é feito com localização, a posição), as compras registadas em seu nome em Contas, com os respetivos comprovativos, os documentos da sua ficha (recibos de vencimento, contrato, justificativos que enviou…) e as mensagens que enviou nas conversas da empresa. É a empresa que os gere e decide durante quanto tempo os conserva. Depois de eliminar a sua conta, deixará de ter acesso a eles: descarregue antes, em vitfix.io (ecrã A minha área), os seus recibos de vencimento e os outros documentos. Já as fotografias que acrescentou às Referências de obra e os documentos de Conformidade carregados a partir da sua conta são eliminados com a sua conta.',
  },
  {
    id: 'journal',
    fr: '**Journal de sécurité** : la date et l’adresse IP des opérations sensibles du compte (export de vos données, demande de suppression), gardées pour la sécurité du service et la preuve des demandes, sans lien avec le compte une fois celui-ci supprimé : 1 an.',
    pt: '**Registo de segurança**: a data e o endereço IP das operações sensíveis da conta (exportação dos seus dados, pedido de eliminação), guardados para a segurança do serviço e como prova dos pedidos, sem ligação à conta depois de esta ser eliminada: 1 ano.',
  },
]

const DOCUMENTS_TITRE: Bilingue = {
  fr: 'Si la suppression en ligne est refusée',
  pt: 'Se a eliminação online for recusada',
}
const DOCUMENTS: Morceaux<'avant' | 'apres'> = {
  avant: {
    fr: 'C’est le cas d’un compte qui contient des devis ou des factures, ou des données que la suppression en ligne n’efface pas : pour une société, ses pointages, dépenses saisies dans les chantiers, situations de travaux, retenues de garantie, DC4 et charges fixes ; pour tout compte, la numérotation de ses devis et factures, une offre publiée ou une candidature déposée sur la Bourse aux Marchés. Rien n’est alors effacé : un message vous invite à contacter le support. Écrivez-nous à ',
    pt: 'É o caso de uma conta que tenha orçamentos ou faturas, ou dados que a eliminação online não apaga: no caso de uma empresa, os seus registos de ponto, despesas registadas nas obras, autos de medição, retenções de garantia, declarações DC4 e encargos fixos; em qualquer conta, a numeração dos seus orçamentos e faturas, uma oferta publicada ou uma candidatura apresentada na Bolsa de Mercados. Nada é então apagado: uma mensagem convida-o a contactar o suporte. Escreva-nos para ',
  },
  apres: {
    fr: ' depuis l’adresse de votre compte. Nous traitons alors votre demande à la main : vos devis et vos factures, avec leur numérotation et les mentions de leur émetteur, et les autres pièces comptables d’une société (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie) sont conservés pendant les 10 ans qu’impose la loi, comme les chantiers auxquels ces documents se rattachent ; vos autres données, vos fichiers compris, sont supprimées dans les 30 jours.',
    pt: ' a partir do endereço da sua conta. Tratamos então o pedido manualmente: os seus orçamentos e faturas, com a respetiva numeração e as menções do emitente, e os outros documentos contabilísticos de uma empresa (despesas registadas nas obras, autos de medição, retenções de garantia) são conservados durante os 10 anos exigidos por lei, tal como as obras a que esses documentos se referem; os seus outros dados, incluindo os seus ficheiros, são eliminados no prazo de 30 dias.',
  },
}

/** Lien vers la page jumelle, écrit dans la langue de celle-ci. */
const AUTRE_LANGUE: Readonly<Record<LangueSuppression, { langue: LangueSuppression; libelle: string }>> = {
  fr: { langue: 'pt', libelle: 'Versão portuguesa' },
  pt: { langue: 'fr', libelle: 'Version française' },
}

const QUESTIONS_TITRE: Bilingue = { fr: 'Une question ?', pt: 'Dúvidas?' }
const QUESTIONS: Morceaux<'avant' | 'milieu' | 'lien'> = {
  avant: { fr: 'Écrivez à ', pt: 'Escreva para ' },
  milieu: { fr: '. Voir aussi notre ', pt: '. Consulte também a nossa ' },
  lien: { fr: 'politique de confidentialité', pt: 'política de privacidade' },
}

/** Métadonnées de la page : jamais indexée (liens suivis), canonical sur elle-même, sans hreflang, hors sitemap. */
export function metadonneesSuppressionCompte(langue: LangueSuppression): Metadata {
  const adresse = `${SITE_URL}${CHEMIN_PAGE_SUPPRESSION[langue]}`
  return {
    // La phrase contient déjà la marque (« Vitfix Pro ») : titre absolu, que le template « %s | VITFIX » de app/pt ne
    // complète pas (app/(commun) n'a pas de template).
    title: titreAvecMarque(TITRE[langue]),
    description: DESCRIPTION[langue],
    robots: { index: false, follow: true },
    // Déclarer alternates remplace celui du layout racine PT (hreflang vers les accueils) et la canonical du layout de
    // /fr/confidentialite/.
    alternates: { canonical: adresse },
    // Aperçu d'un lien partagé : sans openGraph propre, la page hériterait de celui de son layout racine (accueil PT ou
    // FR), que Next ne complète pas.
    openGraph: {
      title: TITRE[langue],
      description: DESCRIPTION[langue],
      url: adresse,
      siteName: 'VITFIX',
      locale: langue === 'pt' ? 'pt_PT' : 'fr_FR',
      type: 'website',
    },
  }
}

/** Texte dont les segments entre ** ** sont mis en gras (libellés des écrans, jamais deux fois le même par phrase). */
function avecGras(texte: string): ReactNode[] {
  return texte.split('**').map((morceau, rang) => (rang % 2 === 1
    ? <strong key={`gras-${morceau}`} className="font-semibold text-gray-900">{morceau}</strong>
    : morceau))
}

const CLASSE_LIEN = 'font-semibold text-gray-900 underline'
const CLASSE_TITRE = 'text-xl font-bold text-gray-900 mb-3'
const CLASSE_TEXTE = 'text-gray-600 leading-relaxed'

function LienEmail({ langue }: Readonly<{ langue: LangueSuppression }>) {
  return (
    <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(EMAIL.objet[langue])}`} className={CLASSE_LIEN}>
      {CONTACT_EMAIL}
    </a>
  )
}

function Liste({ lignes, langue }: Readonly<{ lignes: ReadonlyArray<Ligne>; langue: LangueSuppression }>) {
  return (
    <ul className="list-disc list-inside text-gray-600 leading-relaxed space-y-1">
      {lignes.map((ligne) => <li key={ligne.id}>{avecGras(ligne[langue])}</li>)}
    </ul>
  )
}

export default function SuppressionCompte({ langue }: Readonly<{ langue: LangueSuppression }>) {
  const jumelle = AUTRE_LANGUE[langue]
  return (
    <div className="min-h-screen bg-gray-50 py-12">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">{TITRE[langue]}</h1>
        {/* Page jumelle dans l'autre langue : Google Play ne reçoit qu'une adresse, et le sélecteur de langue de l'en-tête
            n'a pas d'équivalent pour ces pages (lib/i18n/url-translator.ts). Un simple <a> : chaque langue a son layout
            racine. */}
        <p className="text-sm mb-4">
          <a href={CHEMIN_PAGE_SUPPRESSION[jumelle.langue]} lang={jumelle.langue} hrefLang={jumelle.langue} className={CLASSE_LIEN}>
            {jumelle.libelle}
          </a>
        </p>
        <p className={`${CLASSE_TEXTE} mb-8`}>{INTRO[langue]}</p>

        <div className="bg-white rounded-2xl shadow-sm p-8 space-y-6">
          <section>
            <h2 className={CLASSE_TITRE}>{ETAPES_TITRE[langue]}</h2>
            <ol className="list-decimal list-inside text-gray-700 leading-relaxed space-y-2">
              {ETAPES.map((etape) => <li key={etape.id}>{avecGras(etape[langue])}</li>)}
            </ol>
            <p className={`${CLASSE_TEXTE} mt-4`}>
              {LIEN_DIRECT.avant[langue]}
              <a href={CHEMIN_MES_DONNEES[langue]} className={CLASSE_LIEN}>{LIEN_DIRECT.lien[langue]}</a>
              {LIEN_DIRECT.apres[langue]}
            </p>
          </section>

          <section>
            <h2 className={CLASSE_TITRE}>{EMAIL_TITRE[langue]}</h2>
            <p className={CLASSE_TEXTE}>
              {EMAIL.avant[langue]}
              <LienEmail langue={langue} />
              {EMAIL.apres[langue]}
            </p>
          </section>

          <section>
            <h2 className={CLASSE_TITRE}>{EFFACE_TITRE[langue]}</h2>
            <Liste lignes={EFFACE} langue={langue} />
            <p className={`${CLASSE_TEXTE} mt-3`}>{EFFACE_DELAI[langue]}</p>
          </section>

          <section>
            <h2 className={CLASSE_TITRE}>{CONSERVE_TITRE[langue]}</h2>
            <Liste lignes={CONSERVE} langue={langue} />
          </section>

          <section>
            <h2 className={CLASSE_TITRE}>{DOCUMENTS_TITRE[langue]}</h2>
            <p className={CLASSE_TEXTE}>
              {DOCUMENTS.avant[langue]}
              <LienEmail langue={langue} />
              {DOCUMENTS.apres[langue]}
            </p>
          </section>

          <section>
            <h2 className={CLASSE_TITRE}>{QUESTIONS_TITRE[langue]}</h2>
            <p className={CLASSE_TEXTE}>
              {QUESTIONS.avant[langue]}
              <LienEmail langue={langue} />
              {QUESTIONS.milieu[langue]}
              <a href={CHEMIN_POLITIQUE_CONFIDENTIALITE[langue]} className={CLASSE_LIEN}>{QUESTIONS.lien[langue]}</a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
