'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { estAppMobile } from '@/lib/app-mobile'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { CHEMIN_PAGE_SUPPRESSION, MOT_CONFIRMATION_SUPPRESSION, suppressionEnLigneOuverte } from '@/lib/suppression-compte'

// Page « mes données » du RGPD (consulter, exporter, supprimer le compte), commune à /fr/confidentialite/mes-donnees/
// (app/(commun)), /pt/privacidade/meus-dados/ et /en/privacy/my-data/. Les textes viennent de locales/*.json ; les
// libellés écrits dans le code (mot de confirmation, rôles, messages d'erreur) suivent la page : français pour la page
// FR, portugais pour la page PT (variante fr en langue pt, depuis la mise en production de ce correctif : elle
// affichait le français), anglais pour la page EN (ses refus aussi, depuis la mise en production de ce correctif). Le
// mot de confirmation de la page PT est ELIMINAR, celui que sa consigne demande d'écrire (rgpd.deleteConfirmPrompt de
// locales/pt.json).
export type VarianteMesDonnees = 'fr' | 'en'

/**
 * Refus de la route DELETE /api/user/delete-account reconnus par leur code (corps { error, code }) ;
 * fichiers_non_verifies (503) : le relevé des fichiers du compte a échoué, rien n'a été effacé ;
 * suppression_en_ligne_fermee (403) : syndic, super admin ou « vue en tant que », refusés par la route elle-même
 * (décision C16), rien n'a été effacé ;
 * suppression_non_confirmee (500) : ni la réponse de la suppression du compte ni sa relecture ne sont arrivées, le
 * compte a peut-être été supprimé (le support en est prévenu).
 */
const CODES_REFUS = [
  'documents_a_conserver', 'suppression_impossible', 'fichiers_non_verifies', 'suppression_en_ligne_fermee', 'suppression_non_confirmee',
] as const
type CodeRefus = (typeof CODES_REFUS)[number]
const estCodeRefus = (code: unknown): code is CodeRefus => (CODES_REFUS as readonly unknown[]).includes(code)

type TextesCode = {
  nonAuthentifie: string
  erreurExport: string
  erreur: string
  motConfirmation: string
  aideConfirmation: string
  roles: Record<string, string>
  /**
   * Page dont la langue n'est pas celle des messages de la route (en français) : texte de chaque refus reconnu (dont celui
   * d'un compte Vitfix Signal géré par son cabinet, demande_au_cabinet), et texte de tout autre échec. Absent : le
   * message de la route est affiché tel quel.
   */
  refus?: Readonly<Record<CodeRefus | 'demande_au_cabinet' | 'autre', string>>
}

const TEXTES_CODE: Record<VarianteMesDonnees, TextesCode> = {
  fr: {
    nonAuthentifie: 'Non authentifie',
    erreurExport: "Erreur lors de l'export",
    erreur: 'Erreur',
    motConfirmation: MOT_CONFIRMATION_SUPPRESSION.fr,
    aideConfirmation: `Tapez ${MOT_CONFIRMATION_SUPPRESSION.fr} pour confirmer`,
    roles: { particulier: 'Particulier', artisan: 'Artisan', syndic: 'Syndic / Gestionnaire', pro_societe: 'Professionnel' },
  },
  en: {
    nonAuthentifie: 'Not authenticated',
    erreurExport: 'Export failed',
    erreur: 'Error',
    motConfirmation: MOT_CONFIRMATION_SUPPRESSION.en,
    aideConfirmation: `Type ${MOT_CONFIRMATION_SUPPRESSION.en} to confirm`,
    roles: { particulier: 'Individual', artisan: 'Artisan', syndic: 'Property Manager', pro_societe: 'Professional' },
    // Refus de la route, traduits (la page EN les affichait en français), le support étant joint par contact@vitfix.io.
    refus: {
      documents_a_conserver: 'Your account holds accounting documents (quotes or invoices) that the law requires us to keep: contact support to delete your account.',
      suppression_impossible: 'Your account could not be deleted and no data has been erased: contact support.',
      fichiers_non_verifies: 'Your files could not be checked and no data has been erased: try again in a few minutes or contact support.',
      suppression_en_ligne_fermee: 'Online deletion is not available for this account and no data has been erased: contact support to delete your account.',
      suppression_non_confirmee: 'We could not confirm that your account was deleted: it may already have been. Contact support, who will check and complete the deletion if needed.',
      demande_au_cabinet: 'Your Vitfix Signal account is managed by your employer: send your request to the firm.',
      autre: 'Error while deleting your account.',
    },
  },
}

// Page PT (variante fr en langue pt). Mot de confirmation : sa consigne dit « Escreva ELIMINAR… » ; elle attendait
// SUPPRIMER, et le bouton de confirmation restait grisé pour qui suivait la consigne. Types de compte : ceux de l'écran de
// connexion PT (auth.espaceParticulier, auth.espaceArtisan, auth.espacePro de locales/pt.json). Refus : ceux de la route,
// traduits (la page PT les affichait en français), le support étant joint par contact@vitfix.io (page publique
// /pt/privacidade/eliminar-conta/).
const TEXTES_PT: TextesCode = {
  nonAuthentifie: 'Sessão não iniciada',
  erreurExport: 'Erro na exportação',
  erreur: 'Erro',
  motConfirmation: MOT_CONFIRMATION_SUPPRESSION.pt,
  aideConfirmation: `Escreva ${MOT_CONFIRMATION_SUPPRESSION.pt} para confirmar`,
  roles: { particulier: 'Particular', artisan: 'Profissional', syndic: 'Gestor de condomínio', pro_societe: 'Empresa' },
  refus: {
    documents_a_conserver: 'A sua conta contém documentos contabilísticos (orçamentos ou faturas) que a lei obriga a conservar: contacte o suporte para eliminar a sua conta.',
    suppression_impossible: 'Não foi possível concluir a eliminação da sua conta e nenhum dado foi apagado: contacte o suporte.',
    fichiers_non_verifies: 'Não foi possível verificar os seus ficheiros e nenhum dado foi apagado: tente novamente dentro de alguns minutos ou contacte o suporte.',
    suppression_en_ligne_fermee: 'A eliminação online não está disponível para esta conta e nenhum dado foi apagado: contacte o suporte para eliminar a sua conta.',
    suppression_non_confirmee: 'Não foi possível confirmar a eliminação da sua conta: pode já ter sido concluída. Contacte o suporte, que verifica e conclui a eliminação, se necessário.',
    demande_au_cabinet: 'A sua conta Vitfix Signal é gerida pela sua entidade empregadora: dirija o pedido ao gabinete.',
    autre: 'Erro ao eliminar a conta.',
  },
}

/**
 * Message d'un refus de la route : texte de la langue de la page pour un refus reconnu (sinon son texte « autre »), ou
 * le message de la route. Compte Vitfix Signal géré par son cabinet (403) : la route met son code dans « error », sans
 * « code », et son texte (en français) dans « message » ; il est lu avant la table des refus, qui le rendrait « autre ».
 */
function messageRefus(corps: unknown, textes: TextesCode): string {
  const reponse = (corps !== null && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
  const code = reponse.code
  if (reponse.error === 'demande_au_cabinet') {
    if (textes.refus) return textes.refus.demande_au_cabinet
    if (typeof reponse.message === 'string') return reponse.message
  }
  if (textes.refus) {
    return estCodeRefus(code) ? textes.refus[code] : textes.refus.autre
  }
  return typeof reponse.error === 'string' && reponse.error !== '' ? reponse.error : textes.erreur
}

type UserData = {
  id: string
  email: string | undefined
  created_at: string
  role: string
  full_name: string
  /** Administrateur en « vue en tant que » (app_metadata._original_role) : ce n'est pas son propre rôle. */
  vueEnTantQue: boolean
  /** Compte de la société BTP elle-même : seule sa suppression efface les documents de la société. */
  titulaireSociete: boolean
}

/**
 * Le compte est-il la société elle-même, comme estTitulaireSociete (lib/auth-helpers.ts, réservé au serveur) ? Un salarié
 * ou un co-gérant invité porte la société d'un autre compte (company_id) ou, à défaut, un rôle d'équipe autre que GERANT ;
 * un administrateur en « vue en tant que » n'est pas sur son compte.
 */
function estTitulaire(compteId: string, meta: Record<string, unknown>): boolean {
  return meta.role === 'pro_societe' && !meta._original_role
    && (!meta.company_id || meta.company_id === compteId)
    && (!meta.pro_team_role || meta.pro_team_role === 'GERANT')
}

export default function MesDonneesRgpd({ variante = 'fr' }: Readonly<{ variante?: VarianteMesDonnees }>) {
  const { t } = useTranslation()
  const locale = useLocale()
  const textes: TextesCode = variante === 'fr' && locale === 'pt' ? TEXTES_PT : TEXTES_CODE[variante]
  const dateFmtLocale = locale === 'en' ? 'en-GB' : locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const [user, setUser] = useState<UserData | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteInput, setDeleteInput] = useState('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    const loadUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user) {
        window.location.href = '/auth/login'
        return
      }
      const u = session.user
      setUser({
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        role: u.app_metadata?.role || 'particulier',
        full_name: u.user_metadata?.full_name || '',
        vueEnTantQue: Boolean(u.app_metadata?._original_role),
        titulaireSociete: estTitulaire(u.id, u.app_metadata ?? {}),
      })
      setLoading(false)
    }
    void loadUser()
  }, [])

  const handleExport = async () => {
    setExporting(true)
    setMessage(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error(textes.nonAuthentifie)

      const res = await fetch('/api/user/export-data', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })

      if (!res.ok) {
        throw new Error(textes.erreurExport)
      }

      // Download the JSON file
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `vitfix-export-${Date.now()}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      setMessage({
        type: 'success',
        text: t('rgpd.exportSuccess', 'Vos donn\u00e9es ont \u00e9t\u00e9 t\u00e9l\u00e9charg\u00e9es avec succ\u00e8s.'),
      })
    } catch {
      setMessage({
        type: 'error',
        text: t('rgpd.exportError', 'Erreur lors de l\'export de vos donn\u00e9es.'),
      })
    } finally {
      setExporting(false)
    }
  }

  const handleDelete = async () => {
    if (deleteInput !== textes.motConfirmation) return
    setDeleting(true)
    setMessage(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error(textes.nonAuthentifie)

      // La route exige la confirmation dans le corps de la requête. Elle part pour tout compte ouvert à la suppression en
      // ligne (lib/suppression-compte.ts) : artisan, particulier, société BTP et ses salariés… (sociétés BTP depuis le
      // 15/11/2026, tous ces comptes depuis la mise en production de ce correctif). Syndic, super admin et « vue en tant
      // que » d'un administrateur gardent la requête sans confirmation, que la route refuse elle-même (403
      // suppression_en_ligne_fermee, même règle), le message affiché dans la langue de la page.
      const confirmation = user !== null && suppressionEnLigneOuverte(user.role, user.vueEnTantQue)
      const res = await fetch('/api/user/delete-account', confirmation
        ? {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmation: 'DELETE_MY_ACCOUNT' }),
        }
        : {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })

      if (!res.ok) {
        // Corps illisible (page d'erreur d'un intermédiaire) : message générique de la page.
        const data: unknown = await res.json().catch(() => null)
        throw new Error(messageRefus(data, textes))
      }

      // Sign out and redirect
      await supabase.auth.signOut()
      window.location.href = '/'
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.message || t('rgpd.deleteError', 'Erreur lors de la suppression.'),
      })
      setDeleting(false)
    }
  }

  const roleLabels = textes.roles

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-4 border-yellow border-t-transparent rounded-full"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link href="/" className="text-yellow hover:underline text-sm font-medium mb-4 inline-block">
            &larr; {t('common.back', 'Retour')}
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">
            {t('rgpd.title', 'Mes donn\u00e9es personnelles')}
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            {t('rgpd.subtitle', 'Conform\u00e9ment au RGPD, vous pouvez consulter, exporter ou supprimer vos donn\u00e9es.')}
          </p>
        </div>

        {/* Message */}
        {message && (
          <div className={`mb-6 p-4 rounded-lg text-sm border ${
            message.type === 'success'
              ? 'bg-green-50 text-green-700 border-green-200'
              : 'bg-red-50 text-red-600 border-red-200'
          }`}>
            {message.text}
          </div>
        )}

        {/* Section 1: Stored Data Overview */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            {t('rgpd.storedData', 'Donn\u00e9es stock\u00e9es')}
          </h2>

          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-sm text-gray-600">{t('auth.email', 'Email')}</span>
              <span className="text-sm font-medium text-gray-900">{user?.email || '-'}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-sm text-gray-600">{t('auth.fullName', 'Nom complet')}</span>
              <span className="text-sm font-medium text-gray-900">{user?.full_name || '-'}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-sm text-gray-600">{t('rgpd.accountType', 'Type de compte')}</span>
              <span className="text-sm font-medium text-gray-900">
                {roleLabels[user?.role || ''] || user?.role}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-sm text-gray-600">{t('rgpd.createdAt', 'Date d\'inscription')}</span>
              <span className="text-sm font-medium text-gray-900">
                {user?.created_at ? new Date(user.created_at).toLocaleDateString(dateFmtLocale, {
                  day: 'numeric', month: 'long', year: 'numeric',
                }) : '-'}
              </span>
            </div>
          </div>

          <div className="mt-4 bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p className="text-xs text-blue-700">
              {t('rgpd.dataCategories', 'Nous stockons \u00e9galement : vos r\u00e9servations, messages, profil artisan (le cas \u00e9ch\u00e9ant), et donn\u00e9es de facturation. Utilisez l\'export ci-dessous pour obtenir l\'int\u00e9gralit\u00e9.')}
            </p>
          </div>
        </div>

        {/* Section 2: Data Export (Art. 20) */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-gray-900 mb-2">
            {t('rgpd.exportTitle', 'Exporter mes donn\u00e9es')}
          </h2>
          <p className="text-sm text-gray-500 mb-4">
            {t('rgpd.exportDesc', 'T\u00e9l\u00e9chargez toutes vos donn\u00e9es personnelles au format JSON (RGPD Art. 20 \u2014 Droit \u00e0 la portabilit\u00e9).')}
          </p>
          {/* L'appli n'enregistre pas un fichier produit dans la page (Capacitor n'a aucun gestionnaire de téléchargement) :
              elle renvoie vers le site, au lieu d'annoncer un téléchargement qui n'a pas eu lieu. L'adresse est écrite en
              toutes lettres : un lien s'ouvrirait dans l'appli. */}
          {estAppMobile() ? (
            <p className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700 break-words">
              {t('rgpd.exportInApp', 'Cet export n\'est pas possible dans l\'application. Connectez-vous sur vitfix.io, dans le navigateur de votre téléphone ou sur un ordinateur, puis ouvrez vitfix.io/fr/confidentialite/mes-donnees pour télécharger vos données.')}
            </p>
          ) : (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="bg-yellow hover:bg-yellow-light text-gray-900 py-2.5 px-6 rounded-xl font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed text-sm shadow-sm hover:shadow-md"
            >
              {exporting
                ? t('common.loading', 'Chargement...')
                : t('rgpd.exportButton', 'T\u00e9l\u00e9charger mes donn\u00e9es')}
            </button>
          )}
        </div>

        {/* Section 3: Account Deletion (Art. 17) */}
        <div className="bg-white rounded-2xl shadow-sm border border-red-200 p-6">
          <h2 className="text-lg font-bold text-red-700 mb-2">
            {t('rgpd.deleteTitle', 'Supprimer mon compte')}
          </h2>
          <p className="text-sm text-gray-600 mb-4">
            {/* Ce que la suppression garde, comme la page publique (components/legal/SuppressionCompte.tsx). */}
            {t('rgpd.deleteDesc', 'Cette action est irr\u00e9versible. Votre compte et vos donn\u00e9es personnelles sont supprim\u00e9s, sauf ce que la loi ou la s\u00e9curit\u00e9 du service obligent \u00e0 garder : le journal de s\u00e9curit\u00e9 (1 an), et les documents comptables, dont les devis et les factures (10 ans), qui emp\u00eachent la suppression en ligne.')}
          </p>
          {/* Dans les mots de la ligne « Pour une société » de la page publique, vers laquelle mène le lien. Elle n'existe pas en
              anglais : la page EN mène à la portugaise, comme la politique de confidentialité. */}
          {user?.titulaireSociete && (
            <p className="text-sm font-medium text-red-700 mb-4">
              {t('rgpd.deleteCompanyDocs', 'Les documents de vos salariés et de l\'entreprise, vos notes de frais et les documents pour l\'équipe de vos chantiers sont effacés avec le compte : téléchargez-les avant, sur vitfix.io (écrans Équipes, Notes de frais et Chantiers).')}{' '}
              <a href={CHEMIN_PAGE_SUPPRESSION[locale === 'fr' ? 'fr' : 'pt']} className="underline">
                {t('rgpd.deleteCompanyDocsLink', 'Voir ce qui est effacé')}
              </a>
            </p>
          )}

          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="bg-red-600 hover:bg-red-700 text-white py-2.5 px-6 rounded-xl font-bold transition-all text-sm"
            >
              {t('rgpd.deleteButton', 'Supprimer mon compte')}
            </button>
          ) : (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-sm font-medium text-red-700 mb-3">
                {t('rgpd.deleteConfirmPrompt', 'Tapez SUPPRIMER pour confirmer la suppression d\u00e9finitive :')}
              </p>
              <input
                type="text"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
                placeholder={textes.motConfirmation}
                aria-label={textes.aideConfirmation}
                className="w-full px-4 py-2 border-2 border-red-300 rounded-lg focus:border-red-500 focus:ring-2 focus:ring-red-500/20 focus:outline-none text-sm mb-3"
              />
              <div className="flex gap-3">
                <button
                  onClick={handleDelete}
                  disabled={deleteInput !== textes.motConfirmation || deleting}
                  className="bg-red-600 hover:bg-red-700 text-white py-2 px-4 rounded-lg font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed text-sm"
                >
                  {deleting
                    ? t('common.loading', 'Chargement...')
                    : t('rgpd.confirmDelete', 'Confirmer la suppression')}
                </button>
                <button
                  onClick={() => { setShowDeleteConfirm(false); setDeleteInput('') }}
                  className="bg-gray-200 hover:bg-gray-300 text-gray-700 py-2 px-4 rounded-lg font-medium transition-all text-sm"
                >
                  {t('common.cancel', 'Annuler')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Contact DPO */}
        <div className="mt-6 text-center text-sm text-gray-400">
          <p>
            {t('rgpd.contactDpo', 'Pour toute question concernant vos donn\u00e9es, contactez notre DPO :')}
          </p>
          <a href="mailto:dpo@vitfix.io" className="text-yellow hover:underline font-medium">
            dpo@vitfix.io
          </a>
        </div>
      </div>
    </div>
  )
}
