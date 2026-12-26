// Textes de l'écran Outillage et véhicules (société BTP), en français et en portugais d'Europe : communs à l'écran actuel
// et au design final.

import { decalerDate, type EtatVerification, type GroupeOutil, type LigneVerifiee, type TypeOutil } from './outillage-regles'

const JOURS_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const JOURS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** « sexta-feira 27/11 » ou « vendredi 27/11 » (date AAAA-MM-JJ). */
export function jourEtDate(date: string, isPt: boolean): string {
  const [a, m, j] = date.split('-').map(Number)
  const jour = new Date(Date.UTC(a, m - 1, j)).getUTCDay()
  return `${(isPt ? JOURS_PT : JOURS_FR)[jour]} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/** « 27/11 às 17:05 » ou « 27/11 à 17:05 » (instant ISO, heure du téléphone). */
export function dateEtHeure(instant: string, isPt: boolean): string {
  const d = new Date(instant)
  const date = d.toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { day: '2-digit', month: '2-digit' })
  const heure = d.toLocaleTimeString(isPt ? 'pt-PT' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })
  return isPt ? `${date} às ${heure}` : `${date} à ${heure}`
}

export function libelleType(type: TypeOutil, isPt: boolean, pluriel = false): string {
  if (type === 'vehicule') return isPt ? (pluriel ? 'Viaturas' : 'Viatura') : (pluriel ? 'Véhicules' : 'Véhicule')
  return isPt ? (pluriel ? 'Ferramentas' : 'Ferramenta') : (pluriel ? 'Outils' : 'Outil')
}

export const iconeType = (type: TypeOutil) => (type === 'vehicule' ? '🚐' : '🔧')

// Catégories (28/11/2026). Icônes toutes présentes dès Emoji 1.0 (2015) : lisibles aussi sur un vieux téléphone
// Android (l'appli accepte Android 7, minSdkVersion 24).
const GROUPES: Record<GroupeOutil, { icone: string; pt: string; fr: string }> = {
  main: { icone: '🔨', pt: 'Ferramentas de mão', fr: 'Outillage à main' },
  electroportatif: { icone: '🔌', pt: 'Ferramentas elétricas', fr: 'Outillage électroportatif' },
  echafaudage: { icone: '🏗️', pt: 'Andaimes e escadas', fr: 'Échafaudages et échelles' },
  coffrage: { icone: '🔩', pt: 'Cofragem e escoramento', fr: 'Coffrage et étaiement' },
  machines: { icone: '⚙️', pt: 'Máquinas e equipamentos', fr: 'Machines et matériel' },
  mesure: { icone: '📏', pt: 'Medição e nivelamento', fr: 'Mesure et nivellement' },
  securite: { icone: '⛑️', pt: 'Segurança e EPI', fr: 'Sécurité et EPI' },
  autre: { icone: '🔧', pt: 'Outras ferramentas', fr: 'Autres outils' },
  vehicule: { icone: '🚐', pt: 'Viaturas', fr: 'Véhicules' },
  sans: { icone: '🔧', pt: 'Sem categoria', fr: 'Sans catégorie' },
}

export const libelleGroupe = (groupe: GroupeOutil, isPt: boolean): string => (isPt ? GROUPES[groupe].pt : GROUPES[groupe].fr)
export const iconeGroupe = (groupe: GroupeOutil): string => GROUPES[groupe].icone

/** Badge d'état de la vérification d'un chantier : texte et couleur (classes v5-badge-*). */
export function badgeVerification(etat: EtatVerification, vendredi: string, isPt: boolean): { texte: string; couleur: string } {
  switch (etat) {
    case 'faite': return { texte: isPt ? 'Verificada' : 'Vérifiée', couleur: 'green' }
    case 'a_faire': return { texte: isPt ? 'A verificar hoje' : 'À vérifier aujourd’hui', couleur: 'orange' }
    case 'en_retard': return { texte: isPt ? `Em atraso (${jourEtDate(vendredi, true)})` : `En retard (${jourEtDate(vendredi, false)})`, couleur: 'red' }
    case 'sans_outils': return { texte: isPt ? 'Sem ferramentas registadas' : 'Aucun outil enregistré', couleur: 'gray' }
    default: {
      const prochain = decalerDate(vendredi, 7)
      return { texte: isPt ? `Próxima: ${jourEtDate(prochain, true)}` : `Prochaine : ${jourEtDate(prochain, false)}`, couleur: 'blue' }
    }
  }
}

/** Résumé d'une vérification : « Tudo presente » ou « 2 em falta · 1 avariada ». */
export function resumeVerification(manquants: number, enPanne: number, isPt: boolean): string {
  const parties: string[] = []
  if (manquants > 0) parties.push(isPt ? `${manquants} em falta` : `${manquants} manquant${manquants > 1 ? 's' : ''}`)
  if (enPanne > 0) parties.push(isPt ? `${enPanne} avariada${enPanne > 1 ? 's' : ''}` : `${enPanne} en panne`)
  if (parties.length === 0) return isPt ? 'Tudo presente' : 'Tout est là'
  return parties.join(' · ')
}

/** « em falta », ou pour un lot « faltam 3 de 4 » / « 3 manquants sur 4 ». */
function textePourManque(manque: number, attendus: number, isPt: boolean): string {
  if (attendus <= 1) return isPt ? 'em falta' : 'manquant'
  if (isPt) return `${manque > 1 ? 'faltam' : 'falta'} ${manque} de ${attendus}`
  return `${manque} manquant${manque > 1 ? 's' : ''} sur ${attendus}`
}

/** Ce qu'une vérification a constaté pour un élément : « em falta », « 2 manquants sur 4, en panne », ou « présent ». */
export function constatDeLaLigne({ attendus, presents, enPanne }: Pick<LigneVerifiee, 'attendus' | 'presents' | 'enPanne'>, isPt: boolean): string {
  const constats: string[] = []
  if (presents < attendus) constats.push(textePourManque(attendus - presents, attendus, isPt))
  if (enPanne) constats.push(isPt ? 'avariada' : 'en panne')
  if (constats.length === 0) constats.push(isPt ? 'presente' : 'présent')
  return constats.join(', ')
}

/** Ce que devient le contenu d'un véhicule qu'on retire, en une phrase ; vide s'il ne contient rien. */
export function contenuLaisseSurPlace(nombre: number, ou: string, isPt: boolean): string {
  if (nombre === 0) return ''
  if (nombre === 1) return isPt ? `A ferramenta que está nela fica em « ${ou} ».` : `L’outil qu’il contient reste à « ${ou} ».`
  return isPt
    ? `As ${nombre} ferramentas que estão nela ficam em « ${ou} ».`
    : `Les ${nombre} outils qu’il contient restent à « ${ou} ».`
}

/** Ce que devient ce qui se trouve à un point qu'on supprime, en une phrase ; vide s'il n'y a rien. */
export function retourAuDepot(nombre: number, isPt: boolean): string {
  if (nombre === 0) return ''
  if (isPt) return `${nombre === 1 ? 'O elemento que lá está volta' : `Os ${nombre} elementos que lá estão voltam`} para o Armazém.`
  return `${nombre === 1 ? 'L’élément qui s’y trouve revient' : `Les ${nombre} éléments qui s’y trouvent reviennent`} au dépôt.`
}

// Types de compte d'une fiche employé, libellés de l'écran Equipas (components/dashboard/EquipesBTPV2.tsx).
const TYPES_COMPTE: ReadonlyMap<string, readonly [string, string]> = new Map([
  ['ouvrier', ['Ouvrier', 'Operário']],
  ['chef_chantier', ['Chef de chantier', 'Encarregado']],
  ['conducteur_travaux', ['Conducteur de travaux', 'Diretor de obra']],
  ['secretaire', ['Secrétaire', 'Administrativo(a)']],
  ['gerant', ['Gérant / Patron', 'Gerente']],
])

/** Texte aux espaces réduits (un écran affiche « Ana  Silva » comme « Ana Silva »). */
const espacesReduits = (texte: string) => texte.replace(/\s+/g, ' ').trim()
/** Clé de comparaison : espaces réduits, sans majuscules. */
const cle = (texte: string) => espacesReduits(texte).toLocaleLowerCase('pt')

/**
 * Libellé de chaque fiche dans la liste « Responsável » et sur la carte d'une viatura : le nom seul ; pour deux fiches
 * au même nom (majuscules et espaces ignorés), le nom et la fonction (fonction libre, sinon type de compte traduit) ;
 * si elles se confondent encore (même fonction, aux majuscules et espaces près), un numéro dans l'ordre de la liste,
 * que la route garde stable (la fiche la plus ancienne d'abord).
 */
export function libellesMembres(membres: ReadonlyArray<{ id: string; nom: string; poste?: string }>, isPt: boolean): Map<string, string> {
  const parNom = new Map<string, Array<{ id: string; nom: string; poste?: string }>>()
  for (const m of membres) parNom.set(cle(m.nom), [...(parNom.get(cle(m.nom)) ?? []), m])
  const libelles = new Map<string, string>()
  for (const groupe of parNom.values()) {
    if (groupe.length === 1) {
      libelles.set(groupe[0].id, espacesReduits(groupe[0].nom))
      continue
    }
    const avecPoste = groupe.map(m => {
      const type = TYPES_COMPTE.get(m.poste ?? '')
      let poste = espacesReduits(m.poste ?? '') || (isPt ? 'sem função' : 'sans fonction')
      if (type) poste = isPt ? type[1] : type[0]
      return { m, texte: `${espacesReduits(m.nom)} (${poste})` }
    })
    const vus = new Map<string, number>()
    for (const { m, texte } of avecPoste) {
      const memes = avecPoste.filter(x => cle(x.texte) === cle(texte)).length
      const rang = (vus.get(cle(texte)) ?? 0) + 1
      vus.set(cle(texte), rang)
      libelles.set(m.id, memes > 1 ? texte.replace(/\)$/, `, ${rang})`) : texte)
    }
  }
  return libelles
}

/** Message affiché pour un refus de /api/btp/outillage (code d'erreur de la route). */
export function messageErreurOutillage(code: string, isPt: boolean): string {
  const messages: Record<string, [string, string]> = {
    acces_refuse: ['Vous n’avez pas accès à ce module. Demandez-le à votre gérant.', 'Não tem acesso a este módulo. Peça acesso ao seu gerente.'],
    perimetre_illisible: ['Votre accès n’a pas pu être vérifié pour le moment. Réessayez dans un instant.', 'Não foi possível verificar o seu acesso neste momento. Tente novamente dentro de instantes.'],
    observations_requises: ['Aucun outil sur ce chantier : écrivez une remarque pour envoyer la vérification.', 'Nenhuma ferramenta nesta obra: escreva uma observação para enviar a verificação.'],
    reserve_btp: ['Module réservé aux sociétés du BTP.', 'Módulo reservado às empresas de construção.'],
    reserve_a_la_gestion: ['Seul le gérant (ou un compte en accès complet) modifie le répertoire.', 'Só o gerente (ou uma conta com acesso total) altera o inventário.'],
    chantier_non_affecte: ['Ce chantier ne vous est pas affecté (ou n’est plus en cours).', 'Esta obra não lhe está atribuída (ou já não está em curso).'],
    chantier_inconnu: ['Ce chantier n’existe plus. Rechargez la page.', 'Esta obra já não existe. Recarregue a página.'],
    outil_introuvable: ['Cet élément a déjà été retiré ou n’existe plus. Rechargez la page.', 'Este elemento já foi retirado ou já não existe. Recarregue a página.'],
    liste_changee: ['La liste de ce chantier a changé entre-temps : elle a été rechargée, vérifiez-la de nouveau.', 'A lista desta obra mudou entretanto: foi recarregada, verifique-a de novo.'],
    quantite_invalide: ['Le nombre présent dépasse la quantité prévue : indiquez l’excédent dans les remarques.', 'O número presente ultrapassa a quantidade prevista: indique o excedente nas observações.'],
    fiche_absente: ['Votre compte n’est relié à aucune fiche employé (même adresse e-mail que dans Équipes).', 'A sua conta não está ligada a nenhuma ficha de colaborador (o mesmo e-mail que em Equipas).'],
    fiche_ambigue: ['Plusieurs fiches employé portent votre adresse e-mail : prévenez votre gérant.', 'Várias fichas de colaborador têm o seu e-mail: avise o seu gerente.'],
    migration_requise: ['Disponible après la mise à jour de la base de données (migration du 26/11/2026).', 'Disponível após a atualização da base de dados (migração de 26/11/2026).'],
    migration_categorie: ['Les catégories seront disponibles après la mise à jour de la base de données (migration du 28/11/2026) : rien n’a été enregistré.', 'As categorias ficam disponíveis após a atualização da base de dados (migração de 28/11/2026): nada foi guardado.'],
    migration_points: ['Les points de chantier et le rangement des outils dans les véhicules seront disponibles après la mise à jour de la base de données (migration du 28/11/2026).', 'Os pontos de obra e as ferramentas guardadas nas viaturas ficam disponíveis após a atualização da base de dados (migração de 28/11/2026).'],
    emplacement_multiple: ['Un élément ne peut être qu’à un seul endroit.', 'Um elemento só pode estar num sítio.'],
    viatura_dans_viatura: ['Un véhicule ne se range pas dans un autre véhicule.', 'Uma viatura não se guarda dentro de outra viatura.'],
    viatura_introuvable: ['Ce véhicule a été retiré ou n’existe plus. Rechargez la page.', 'Esta viatura foi retirada ou já não existe. Recarregue a página.'],
    viatura_com_ferramentas: ['Ce véhicule contient des outils : déchargez-les avant d’en faire un outil.', 'Esta viatura tem ferramentas: descarregue-as antes de a transformar em ferramenta.'],
    point_introuvable: ['Ce point de chantier a été supprimé. Rechargez la page.', 'Este ponto de obra foi apagado. Recarregue a página.'],
    responsavel_inconnu: ['Ce responsable n’est pas un employé de la société (fiche supprimée ?). Rechargez la page.', 'Este responsável não é um colaborador da empresa (ficha apagada?). Recarregue a página.'],
    migration_responsavel: ['Le responsable des véhicules sera disponible après la mise à jour de la base de données (migration du 29/11/2026) : rien n’a été enregistré.', 'O responsável das viaturas fica disponível após a atualização da base de dados (migração de 29/11/2026): nada foi guardado.'],
    trop_de_points: ['Nombre maximal de points de chantier atteint (100) : supprimez-en un avant d’en créer un autre.', 'Número máximo de pontos de obra atingido (100): apague um antes de criar outro.'],
    reseau: ['Pas de réseau : rien n’a été enregistré. Réessayez.', 'Sem rede: nada foi guardado. Tente novamente.'],
  }
  const message = messages[code]
  if (message) return isPt ? message[1] : message[0]
  return isPt ? 'Não foi guardado. Tente novamente.' : 'Rien n’a été enregistré. Réessayez.'
}
