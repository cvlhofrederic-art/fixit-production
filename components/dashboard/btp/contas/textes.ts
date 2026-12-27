// Textes de l'écran Contas (société BTP), en portugais (Portugal) et en français. Ce qui dépend du pays de la société (NIF
// sur la fatura au Portugal, facture au nom de la société et URSSAF en France) : AUTRE_PAYS, plus bas.

import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'

// Chaque texte avec ses deux langues, côte à côte : une traduction oubliée se voit, et deux blocs pt / fr aux mêmes
// clés ne forment pas une longue duplication (Sonar compare les jetons, chaînes comprises).
const DEFINITIONS = {
  titre: { pt: 'Contas', fr: 'Notes de frais' },
  sousTitreGestion: {
    pt: 'Talões, faturas e recibos das compras da equipa, por categoria e por mês',
    fr: 'Tickets, factures et reçus des achats de l’équipe, par catégorie et par mois',
  },
  sousTitreEmploye: {
    pt: 'As suas despesas: fotografe o talão, a fatura ou o recibo e escolha a categoria',
    fr: 'Vos dépenses : photographiez le ticket, la facture ou le reçu et choisissez la catégorie',
  },
  nouvelle: { pt: 'Nova conta', fr: 'Nouvelle dépense' },
  moisPrecedent: { pt: 'Mês anterior', fr: 'Mois précédent' },
  moisSuivant: { pt: 'Mês seguinte', fr: 'Mois suivant' },
  total: { pt: 'Total do mês', fr: 'Total du mois' },
  aRembourser: { pt: 'A reembolsar', fr: 'À rembourser' },
  sansJustificatif: { pt: 'Sem comprovativo', fr: 'Sans justificatif' },
  sansNif: { pt: 'Sem NIF da empresa', fr: 'Sans facture au nom de la société' },
  contas: { pt: (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`, fr: (n: number) => `${n} ${n === 1 ? 'dépense' : 'dépenses'}` },
  parCategorie: { pt: 'Por categoria', fr: 'Par catégorie' },
  parEmploye: { pt: 'Por colaborador', fr: 'Par employé' },
  annee: { pt: (a: number) => `Ano ${a}`, fr: (a: number) => `Année ${a}` },
  toutes: { pt: 'Todas', fr: 'Toutes' },
  tousEmployes: { pt: 'Todos os colaboradores', fr: 'Tous les employés' },
  filtreARembourser: { pt: 'Só a reembolsar', fr: 'À rembourser seulement' },
  filtreSansJustificatif: { pt: 'Só sem comprovativo', fr: 'Sans justificatif seulement' },
  filtreSansNif: { pt: 'Só sem NIF da empresa', fr: 'Seulement sans facture au nom de la société' },
  vide: { pt: 'Nenhuma conta neste mês.', fr: 'Aucune dépense ce mois-ci.' },
  videFiltre: { pt: 'Nenhuma conta corresponde aos filtros.', fr: 'Aucune dépense ne correspond aux filtres.' },
  videEmploye: {
    pt: 'Ainda não registou nenhuma conta este mês. Toque em « Nova conta » e fotografe o talão.',
    fr: 'Vous n’avez encore enregistré aucune dépense ce mois-ci. Touchez « Nouvelle dépense » et photographiez le ticket.',
  },
  chargement: { pt: 'A carregar as contas…', fr: 'Chargement des dépenses…' },
  indisponible: {
    pt: 'O módulo Contas ainda não está ativado nesta conta (atualização da base de dados pendente).',
    fr: 'Le module Notes de frais n’est pas encore activé sur ce compte (mise à jour de la base de données en attente).',
  },
  reessayer: { pt: 'Tentar novamente', fr: 'Réessayer' },
  plafond: { pt: 'Só são mostradas as primeiras 1000 contas do mês.', fr: 'Seules les 1000 premières dépenses du mois sont affichées.' },
  telechargerMois: { pt: 'Descarregar o mês (ZIP)', fr: 'Télécharger le mois (ZIP)' },
  telechargementEnCours: {
    pt: (f: number, t: number) => `A descarregar… ${f}/${t}`,
    fr: (f: number, t: number) => `Téléchargement… ${f}/${t}`,
  },
  exportCsv: { pt: 'Exportar (CSV)', fr: 'Exporter (CSV)' },
  // Formulaire
  titreNouvelle: { pt: 'Nova conta', fr: 'Nouvelle dépense' },
  titreModifier: { pt: 'Editar a conta', fr: 'Modifier la dépense' },
  photos: { pt: 'Comprovativos (fotografia ou PDF)', fr: 'Justificatifs (photo ou PDF)' },
  prendrePhoto: { pt: 'Tirar fotografia', fr: 'Prendre une photo' },
  choisirFichier: { pt: 'Escolher ficheiro', fr: 'Choisir un fichier' },
  photosAide: { pt: 'Até 6 ficheiros: talão, fatura, recibo do cartão…', fr: 'Jusqu’à 6 fichiers : ticket, facture, reçu de carte…' },
  justificatifsConserves: {
    pt: 'Conta reembolsada: os comprovativos ficam guardados (pode juntar outros).',
    fr: 'Dépense remboursée : ses justificatifs sont conservés (vous pouvez en ajouter).',
  },
  retirerPhoto: { pt: 'Retirar', fr: 'Retirer' },
  date: { pt: 'Data da despesa', fr: 'Date de la dépense' },
  categorie: { pt: 'Categoria', fr: 'Catégorie' },
  valeur: { pt: 'Valor pago (€, IVA incluído)', fr: 'Montant payé (€ TTC)' },
  fournisseur: { pt: 'Fornecedor / local (opcional)', fr: 'Fournisseur / lieu (facultatif)' },
  fournisseurExemple: { pt: 'ex.: Brisa A1, Leroy Merlin, Galp…', fr: 'ex. : autoroute A7, Point P, Total…' },
  chantier: { pt: 'Obra (opcional)', fr: 'Chantier (facultatif)' },
  sansChantier: { pt: 'Sem obra', fr: 'Aucun chantier' },
  employe: { pt: 'Colaborador', fr: 'Employé' },
  moiMeme: { pt: 'Eu próprio(a)', fr: 'Moi-même' },
  payePar: { pt: 'Quem pagou?', fr: 'Qui a payé ?' },
  nifEmpresa: { pt: 'Fatura com o NIF da empresa', fr: 'Facture au nom de la société' },
  nifAPresenter: { pt: (nif: string) => `NIF a indicar na caixa: ${nif}`, fr: (nif: string) => `NIF à donner en caisse : ${nif}` },
  aideSansNif: {
    pt: 'Sem o NIF da empresa, o IVA não se recupera e a despesa pode não ser aceite pelo contabilista. Peça sempre a fatura com o NIF. Cartão de frota ou Via Verde: a fatura mensal traz o NIF, deixe a opção assinalada.',
    fr: 'Sans facture au nom de la société, la TVA ne se récupère pas : demandez-la toujours. Laissez la case cochée pour une carte carburant ou un télépéage (facture mensuelle au nom de la société), et pour un ticket de péage ou de parking où vous avez inscrit le nom et l’adresse de la société dans la case prévue.',
  },
  aideRepas: {
    pt: 'Refeição paga, com fatura. O subsídio de refeição diário está na ficha do colaborador (Equipas): não o registe aqui.',
    fr: 'Repas payé, avec facture. Le panier repas journalier est dans la fiche de l’employé (Équipes) : ne l’enregistrez pas ici.',
  },
  aideTransport: {
    pt: 'Bilhete ou viagem pagos, com fatura. A deslocação diária fixa está na ficha do colaborador (Equipas): não a registe aqui.',
    fr: 'Billet ou trajet payé, avec facture. L’indemnité de trajet journalière est dans la fiche de l’employé (Équipes) : ne l’enregistrez pas ici.',
  },
  description: { pt: 'Nota (opcional)', fr: 'Note (facultatif)' },
  enregistrer: { pt: 'Guardar', fr: 'Enregistrer' },
  enregistrement: { pt: 'A guardar…', fr: 'Enregistrement…' },
  annuler: { pt: 'Cancelar', fr: 'Annuler' },
  // Carte
  rembourseLe: { pt: (d: string) => `Reembolsado a ${d}`, fr: (d: string) => `Remboursé le ${d}` },
  marquerRembourse: { pt: 'Marcar como reembolsado', fr: 'Marquer comme remboursé' },
  rembourseFige: {
    pt: 'Conta reembolsada: o valor, a data, quem pagou e o colaborador ficam bloqueados. Para os alterar, anule primeiro o reembolso.',
    fr: 'Dépense remboursée : montant, date, payeur et employé sont bloqués. Pour les changer, annulez d’abord le remboursement.',
  },
  confirmerRemboursementSansJustificatif: {
    pt: 'Esta conta não tem comprovativo: a despesa pode não ser aceite pelo contabilista e o reembolso pode ser considerado rendimento do colaborador. Reembolsar mesmo assim?',
    fr: 'Cette dépense n’a pas de justificatif : sa déduction peut être refusée et l’URSSAF peut réintégrer son remboursement dans l’assiette des cotisations. Rembourser quand même ?',
  },
  rembourserQuandMeme: { pt: 'Reembolsar mesmo assim', fr: 'Rembourser quand même' },
  annulerRemboursement: { pt: 'Anular reembolso', fr: 'Annuler le remboursement' },
  modifier: { pt: 'Editar', fr: 'Modifier' },
  supprimer: { pt: 'Apagar', fr: 'Supprimer' },
  confirmerSuppression: { pt: 'Apagar esta conta e os seus comprovativos?', fr: 'Supprimer cette dépense et ses justificatifs ?' },
  voir: { pt: 'Ver', fr: 'Voir' },
  ajouterPhoto: { pt: 'Adicionar comprovativo', fr: 'Ajouter un justificatif' },
  parAutre: { pt: (nom: string) => `Registada por si para ${nom}`, fr: (nom: string) => `Enregistrée par vous pour ${nom}` },
  // Messages
  enregistree: { pt: 'Conta guardada.', fr: 'Dépense enregistrée.' },
  modifiee: { pt: 'Conta atualizada.', fr: 'Dépense mise à jour.' },
  supprimee: { pt: 'Conta apagada.', fr: 'Dépense supprimée.' },
  remboursee: { pt: 'Marcada como reembolsada.', fr: 'Marquée comme remboursée.' },
  photoAjoutee: { pt: 'Comprovativo adicionado.', fr: 'Justificatif ajouté.' },
  photoRetiree: { pt: 'Comprovativo retirado.', fr: 'Justificatif retiré.' },
  valeurInvalide: { pt: 'Indique o valor pago (por exemplo 12,50).', fr: 'Indiquez le montant payé (par exemple 12,50).' },
  dateInvalide: { pt: 'Indique a data da despesa.', fr: 'Indiquez la date de la dépense.' },
}

type Definitions = typeof DEFINITIONS
export type TextesContas = { readonly [K in keyof Definitions]: Definitions[K]['pt'] }

/** Textes d'une société dont l'écran n'est pas dans la langue de son pays : les règles du pays, les mots de l'écran. */
const AUTRE_PAYS: Readonly<Record<'pt' | 'fr', Partial<TextesContas>>> = {
  // Société portugaise, écran en français.
  fr: {
    sansNif: 'Sans NIF de la société',
    filtreSansNif: 'Seulement sans NIF de la société',
    nifEmpresa: 'Facture avec le NIF de la société',
    fournisseurExemple: 'ex. : Brisa A1, Leroy Merlin, Galp…',
    aideSansNif: 'Sans le NIF de la société, la TVA ne se récupère pas et le comptable peut refuser la dépense. Demandez toujours la facture avec le NIF. Carte carburant ou Via Verde : la facture mensuelle porte le NIF, laissez la case cochée.',
    confirmerRemboursementSansJustificatif: 'Cette dépense n’a pas de justificatif : le comptable peut la refuser et le remboursement peut être considéré comme un revenu de l’employé. Rembourser quand même ?',
  },
  // Société française, écran en portugais.
  pt: {
    sansNif: 'Sem fatura em nome da empresa',
    filtreSansNif: 'Só sem fatura em nome da empresa',
    nifEmpresa: 'Fatura em nome da empresa',
    fournisseurExemple: 'ex.: autoestrada A7, Point P, Total…',
    aideSansNif: 'Sem fatura em nome da empresa, a TVA não se recupera: peça-a sempre. Deixe a opção assinalada para um cartão de combustível ou um identificador de portagens (fatura mensal em nome da empresa), e para um talão de portagem ou de estacionamento em que escreveu o nome e a morada da empresa no espaço previsto.',
    confirmerRemboursementSansJustificatif: 'Esta conta não tem comprovativo: a sua dedução pode ser recusada e a URSSAF pode sujeitar o reembolso a contribuições sociais. Reembolsar mesmo assim?',
  },
}

function textesEn(langue: 'pt' | 'fr', pays: Country): TextesContas {
  const textes = Object.fromEntries(Object.entries(DEFINITIONS).map(([cle, texte]) => [cle, texte[langue]])) as unknown as TextesContas
  return pays === paysOuLangue(undefined, langue === 'pt') ? textes : { ...textes, ...AUTRE_PAYS[langue] }
}

const TEXTES_CONTAS: Readonly<Record<Country, Readonly<Record<'pt' | 'fr', TextesContas>>>> = {
  FR: { pt: textesEn('pt', 'FR'), fr: textesEn('fr', 'FR') },
  PT: { pt: textesEn('pt', 'PT'), fr: textesEn('fr', 'PT') },
}

/** Textes de l'écran : la langue affichée, avec les règles du pays de la société (sans pays : celui de la langue). */
export function textesContas(isPt: boolean, pays?: Country): TextesContas {
  return TEXTES_CONTAS[paysOuLangue(pays, isPt)][isPt ? 'pt' : 'fr']
}

const MESSAGES: Record<string, { pt: string; fr: string }> = {
  reseau: { pt: 'Sem ligação. Verifique a rede e tente novamente.', fr: 'Pas de connexion. Vérifiez le réseau et réessayez.' },
  non_authentifie: { pt: 'Sessão expirada: volte a entrar.', fr: 'Session expirée : reconnectez-vous.' },
  acces_refuse: { pt: 'Não tem acesso às contas.', fr: 'Vous n’avez pas accès aux notes de frais.' },
  reserve_btp: { pt: 'Reservado às empresas de construção.', fr: 'Réservé aux sociétés du BTP.' },
  migration_requise: { pt: 'O módulo Contas ainda não está ativado (atualização da base de dados pendente).', fr: 'Le module n’est pas encore activé (mise à jour de la base de données en attente).' },
  nif_indisponible: {
    pt: 'A opção « sem NIF da empresa » ainda não está ativada (atualização da base de dados pendente): guarde com a opção assinalada.',
    fr: 'L’option « sans facture au nom de la société » n’est pas encore activée (mise à jour de la base de données en attente) : enregistrez avec la case cochée.',
  },
  perimetre_illisible: { pt: 'Não foi possível ler os seus acessos. Tente novamente dentro de instantes.', fr: 'Vos droits n’ont pas pu être lus. Réessayez dans un instant.' },
  societe_non_resolue: { pt: 'A sua conta já não está ligada a uma empresa ativa.', fr: 'Votre compte n’est plus rattaché à une société active.' },
  saisie_invalide: { pt: 'Verifique a data, a categoria e o valor.', fr: 'Vérifiez la date, la catégorie et le montant.' },
  date_future: { pt: 'A data da despesa não pode ser no futuro.', fr: 'La date de la dépense ne peut pas être dans le futur.' },
  date_invalide: { pt: 'Data inválida.', fr: 'Date invalide.' },
  chantier_inconnu: { pt: 'Esta obra já não existe.', fr: 'Ce chantier n’existe plus.' },
  employe_inconnu: { pt: 'Este colaborador já não existe.', fr: 'Cet employé n’existe plus.' },
  employe_reserve: { pt: 'Só pode registar as suas próprias contas.', fr: 'Vous ne pouvez enregistrer que vos propres dépenses.' },
  fichier_vide: { pt: 'Ficheiro vazio.', fr: 'Fichier vide.' },
  fichier_trop_lourd: { pt: 'Ficheiro demasiado pesado (10 MB no máximo).', fr: 'Fichier trop lourd (10 Mo au maximum).' },
  type_refuse: { pt: 'Formato não aceite: fotografia (JPEG, PNG, WEBP) ou PDF.', fr: 'Format refusé : photo (JPEG, PNG, WEBP) ou PDF.' },
  trop_de_fichiers: { pt: 'No máximo 6 comprovativos por conta.', fr: '6 justificatifs au maximum par dépense.' },
  envoi_trop_lourd: { pt: 'Envio demasiado pesado (10 MB no máximo de cada vez).', fr: 'Envoi trop lourd (10 Mo au maximum à la fois).' },
  justificatifs_non_envoyes: { pt: 'Conta guardada, mas alguns comprovativos não foram enviados: abra-a para os juntar de novo.', fr: 'Dépense enregistrée, mais certains justificatifs n’ont pas été envoyés : ouvrez-la pour les rajouter.' },
  // Design final : la fiche s'ouvre avec eux.
  justificatifs_a_renvoyer: { pt: 'Conta guardada, mas alguns comprovativos não foram enviados: toque em « Enviar de novo ».', fr: 'Dépense enregistrée, mais certains justificatifs ne sont pas partis : appuyez sur « Renvoyer ».' },
  creee_sans_reponse: { pt: 'Conta guardada, mas a resposta do servidor chegou incompleta: verifique-a na lista, com os comprovativos.', fr: 'Dépense enregistrée, mais la réponse du serveur est arrivée incomplète : vérifiez-la dans la liste, avec ses justificatifs.' },
  photo_illisible: { pt: 'Não foi possível ler este ficheiro. Tente novamente.', fr: 'Ce fichier n’a pas pu être lu. Réessayez.' },
  introuvable: { pt: 'Esta conta já não existe.', fr: 'Cette dépense n’existe plus.' },
  deja_rembourse: { pt: 'Conta já reembolsada: só o escritório a pode alterar.', fr: 'Dépense déjà remboursée : seul le bureau peut la modifier.' },
  modification_refusee: { pt: 'Só pode alterar as contas que registou.', fr: 'Vous ne pouvez modifier que les dépenses que vous avez enregistrées.' },
  retrait_refuse: { pt: 'Só pode apagar as contas que registou.', fr: 'Vous ne pouvez supprimer que les dépenses que vous avez enregistrées.' },
  rembourse_annuler_avant: {
    pt: 'Conta já reembolsada: anule primeiro o reembolso para a apagar ou retirar um comprovativo.',
    fr: 'Dépense déjà remboursée : annulez d’abord le remboursement pour la supprimer ou retirer un justificatif.',
  },
  rembourse_montant_fige: {
    pt: 'Conta já reembolsada: o valor, a data e o colaborador já não mudam. Anule primeiro o reembolso.',
    fr: 'Dépense déjà remboursée : montant, date et employé ne changent plus. Annulez d’abord le remboursement.',
  },
  rembourse_paye_societe: {
    pt: 'Conta já reembolsada ao colaborador: anule primeiro o reembolso para indicar que foi paga pela empresa.',
    fr: 'Dépense déjà remboursée au salarié : annulez d’abord le remboursement pour indiquer qu’elle a été payée par la société.',
  },
  remboursement_reserve: { pt: 'Só o escritório marca os reembolsos.', fr: 'Seul le bureau marque les remboursements.' },
  rien_a_rembourser: { pt: 'Esta conta foi paga pela empresa: nada a reembolsar.', fr: 'Dépense payée par la société : rien à rembourser.' },
  telechargement_impossible: { pt: 'Não foi possível descarregar os comprovativos.', fr: 'Les justificatifs n’ont pas pu être téléchargés.' },
  rate_limit: { pt: 'Demasiados pedidos: aguarde um minuto.', fr: 'Trop de demandes : patientez une minute.' },
}

export function messageContas(code: string, isPt: boolean): string {
  const message = MESSAGES[code] ?? (code === 'http_429' ? MESSAGES.rate_limit : undefined)
  if (message) return message[isPt ? 'pt' : 'fr']
  return isPt ? 'Ocorreu um erro. Tente novamente.' : 'Une erreur est survenue. Réessayez.'
}
