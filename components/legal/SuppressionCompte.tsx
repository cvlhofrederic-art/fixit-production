// Page publique « Supprimer votre compte Vitfix Pro », en français (/fr/confidentialite/suppression-compte/, app/(commun))
// et en portugais (/pt/privacidade/eliminar-conta/) : l'adresse à donner à Google Play pour la suppression du compte
// (https://support.google.com/googleplay/android-developer/answer/13327111). Lisible sans connexion ; elle nomme
// l'appli (Vitfix Pro) et l'éditeur (Vitfix), met les étapes en tête, dit ce qui est effacé, ce qui est gardé et combien
// de temps.
//
// Ce qu'elle affirme suit le code et la politique de confidentialité, sans rien y ajouter :
// - étapes et libellés : ceux de la page « Mes données » (components/legal/MesDonneesRgpd.tsx, rgpd.* de locales/) et
//   des liens des réglages (components/common/LienSuppressionCompte.tsx) ; la suppression y aboutit pour tout compte
//   de l'appli (suppressionEnLigneOuverte, lib/suppression-compte.ts) ;
// - données effacées : celles que supprime DELETE /api/user/delete-account (app/api/user/delete-account/route.ts),
//   tables seulement : aucun fichier du stockage (photo, logo, photos, pièces jointes, justificatifs, session de suivi
//   GPS du seau « tracking »), d'où leur place dans « Ce qui est conservé » ;
// - 30 jours : privacy.retention de locales/fr.json et pt.json ; 10 ans : refus 409 de la route pour un compte qui
//   détient des devis ou des factures (le support traite alors la demande à la main) ; refus 500 quand la base refuse
//   de supprimer le compte, faute de cascade (données d'une société en ON DELETE RESTRICT, migration 20260612000002 ;
//   charges fixes, migration 060 ; offres et candidatures de la Bourse aux Marchés, migration 006) ;
// - salarié d'une société : ses devis et factures appartiennent à la société (route, commentaire du 25/11/2026), comme
//   sa fiche d'équipe (pro_team_members, membres_btp) et ses pointages (pointages_btp), que la route ne touche pas ;
// - journal de sécurité : audit_logs (ligne écrite par la route avant la suppression, user_id en ON DELETE SET NULL,
//   purge à un an par la tâche audit_logs_cleanup de la migration 042).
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
  fr: 'Supprimer votre compte Vitfix Pro dans l’application, sur vitfix.io ou par e-mail : les étapes, les données effacées et celles que la loi fait conserver.',
  pt: 'Como eliminar a sua conta Vitfix Pro na aplicação, em vitfix.io ou por e-mail: os passos, os dados eliminados e os que a lei obriga a conservar.',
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

const EMAIL_TITRE: Bilingue = { fr: 'Ou par e-mail', pt: 'Ou por e-mail' }
const EMAIL: Morceaux<'avant' | 'apres' | 'objet'> = {
  avant: { fr: 'Écrivez à ', pt: 'Escreva para ' },
  apres: {
    fr: ' depuis l’adresse e-mail de votre compte, en demandant la suppression de votre compte Vitfix Pro. Nous traitons la demande à la main : l’adresse de votre compte nous permet de vérifier qu’elle vient bien de vous.',
    pt: ' a partir do endereço de e-mail da sua conta, a pedir a eliminação da sua conta Vitfix Pro. Tratamos o pedido manualmente: o endereço da sua conta permite-nos confirmar que o pedido é seu.',
  },
  objet: { fr: 'Suppression de mon compte Vitfix Pro', pt: 'Eliminação da minha conta Vitfix Pro' },
}

const EFFACE_TITRE: Bilingue = { fr: 'Ce qui est effacé', pt: 'O que é eliminado' }
const EFFACE: ReadonlyArray<Ligne> = [
  {
    id: 'compte',
    fr: '**Votre compte** : adresse e-mail, mot de passe et nom.',
    pt: '**A sua conta**: endereço de e-mail, palavra-passe e nome.',
  },
  {
    id: 'profil',
    fr: '**Votre profil professionnel** : nom de l’entreprise, coordonnées, présentation, prestations, disponibilités et absences.',
    pt: '**O seu perfil profissional**: nome da empresa, contactos, apresentação, serviços, disponibilidades e ausências.',
  },
  {
    id: 'activite',
    fr: '**Votre activité** : réservations, messages envoyés, notifications et abonnement.',
    pt: '**A sua atividade**: reservas, mensagens enviadas, notificações e subscrição.',
  },
  {
    id: 'societe',
    fr: '**Pour une société** : la liste de son équipe.',
    pt: '**No caso de uma empresa**: a lista da sua equipa.',
  },
]
const EFFACE_DELAI: Bilingue = {
  fr: 'Comme le prévoit notre politique de confidentialité, ces données sont supprimées dans un délai de 30 jours après la suppression du compte.',
  pt: 'Como prevê a nossa política de privacidade, estes dados são eliminados no prazo de 30 dias após a eliminação da conta.',
}

const CONSERVE_TITRE: Bilingue = { fr: 'Ce qui est conservé, et combien de temps', pt: 'O que é conservado e durante quanto tempo' }
const CONSERVE: ReadonlyArray<Ligne> = [
  {
    id: 'documents',
    fr: '**Devis et factures** : 10 ans, la durée de conservation des documents comptables imposée par la loi. Un compte qui en contient ne peut pas être supprimé en ligne (voir ci-dessous).',
    pt: '**Orçamentos e faturas**: 10 anos, o prazo de conservação dos documentos contabilísticos imposto por lei. Uma conta que os contenha não pode ser eliminada online (ver abaixo).',
  },
  {
    id: 'fichiers',
    fr: '**Fichiers déposés** (photo de profil, logo, photos de chantier, pièces jointes, justificatifs d’inscription) et **dernière position d’un suivi GPS resté ouvert** : ils ne sont pas encore effacés avec le compte. Demandez-en la suppression par e-mail (voir plus haut) : nous les effaçons à la main.',
    pt: '**Ficheiros enviados** (fotografia de perfil, logótipo, fotografias de obra, anexos, documentos da inscrição) e **última localização de um seguimento GPS que ficou aberto**: ainda não são apagados com a conta. Peça a sua eliminação por e-mail (ver acima): apagamo-los manualmente.',
  },
  {
    id: 'salarie',
    fr: '**Salarié d’une société inscrite sur Vitfix** : les devis et les factures que vous avez établis pour elle appartiennent à la société et restent dans son compte, comme votre fiche dans son équipe (nom, e-mail, téléphone) et vos pointages. La société les gère et décide de leur durée de conservation.',
    pt: '**Trabalhador de uma empresa inscrita na Vitfix**: os orçamentos e as faturas que emitiu para ela pertencem à empresa e ficam na conta dela, tal como a sua ficha na equipa (nome, e-mail, telefone) e os seus registos de ponto. É a empresa que os gere e decide durante quanto tempo os conserva.',
  },
  {
    id: 'journal',
    fr: '**Journal de sécurité** : la date et l’adresse IP des opérations sensibles du compte (connexions, export de vos données, demande de suppression), sans lien avec le compte une fois celui-ci supprimé : 1 an.',
    pt: '**Registo de segurança**: a data e o endereço IP das operações sensíveis da conta (inícios de sessão, exportação dos seus dados, pedido de eliminação), sem ligação à conta depois de esta ser eliminada: 1 ano.',
  },
]

const DOCUMENTS_TITRE: Bilingue = {
  fr: 'Si la suppression en ligne est refusée',
  pt: 'Se a eliminação online for recusada',
}
const DOCUMENTS: Morceaux<'avant' | 'apres'> = {
  avant: {
    fr: 'C’est le cas d’un compte qui contient des devis ou des factures, ou des données que la suppression en ligne n’efface pas : pour une société, ses pointages, dépenses, situations de travaux, retenues de garantie, DC4 et charges fixes ; pour tout compte, une offre publiée ou une candidature déposée sur la Bourse aux Marchés. Rien n’est alors effacé : un message vous invite à contacter le support. Écrivez-nous à ',
    pt: 'É o caso de uma conta que tenha orçamentos ou faturas, ou dados que a eliminação online não apaga: no caso de uma empresa, os seus registos de ponto, despesas, autos de medição, retenções de garantia, declarações DC4 e encargos fixos; em qualquer conta, uma oferta publicada ou uma candidatura apresentada na Bolsa de Mercados. Nada é então apagado: uma mensagem convida-o a contactar o suporte. Escreva-nos para ',
  },
  apres: {
    fr: ' depuis l’adresse de votre compte. Nous traitons alors votre demande à la main : vos devis et vos factures sont conservés pendant les 10 ans qu’impose la loi, et vos autres données sont supprimées, sauf celles que la loi impose aussi de garder.',
    pt: ' a partir do endereço da sua conta. Tratamos então o pedido manualmente: os seus orçamentos e faturas são conservados durante os 10 anos exigidos por lei e os seus outros dados são eliminados, exceto os que a lei também obrigue a conservar.',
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
