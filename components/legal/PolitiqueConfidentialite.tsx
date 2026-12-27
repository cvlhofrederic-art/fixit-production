// Politique de confidentialité, commune à /fr/confidentialite/ (app/(commun)/confidentialite), à /pt/privacidade/ et à
// /en/privacy/ : textes de locales/*.json dans la langue du chemin (getServerTranslation). Les trois pages listent les
// mêmes sous-traitants, dont ceux des agents d'IA (Groq, Tavily, OpenRouter).
import { getServerTranslation } from '@/lib/i18n/server'
import { CHEMIN_PAGE_SUPPRESSION } from '@/lib/suppression-compte'

export default async function PolitiqueConfidentialite() {
  const { t, locale } = await getServerTranslation()

  return (
    <div className="min-h-screen bg-gray-50 py-12">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">{t('privacy.title')}</h1>

        <div className="bg-white rounded-2xl shadow-sm p-8 space-y-6">
          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.collection.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.collection.p1')}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.usage.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.usage.intro')}
            </p>
            <ul className="list-disc list-inside text-gray-600 mt-2 space-y-1">
              <li>{t('privacy.usage.item1')}</li>
              <li>{t('privacy.usage.item2')}</li>
              <li>{t('privacy.usage.item3')}</li>
              <li>{t('privacy.usage.item4')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.protection.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.protection.p1')}
            </p>
            <h3 className="text-lg font-semibold text-gray-800 mt-4 mb-2">{t('privacy.protection.subProcessorsTitle')}</h3>
            <p className="text-gray-600 leading-relaxed mb-2">
              {t('privacy.protection.subProcessorsIntro')}
            </p>
            <ul className="list-disc list-inside text-gray-600 space-y-1">
              <li>{t('privacy.protection.subProcessorCloudflare')}</li>
              <li>{t('privacy.protection.subProcessorSupabase')}</li>
              <li>{t('privacy.protection.subProcessorStripe')}</li>
              <li>{t('privacy.protection.subProcessorSentry')}</li>
              <li>{t('privacy.protection.subProcessorResend')}</li>
              <li>{t('privacy.protection.subProcessorUpstash')}</li>
              <li>{t('privacy.protection.subProcessorLangfuse')}</li>
              <li>{t('privacy.protection.subProcessorDocuseal')}</li>
              <li>{t('privacy.protection.subProcessorGroq')}</li>
              <li>{t('privacy.protection.subProcessorTavily')}</li>
              <li>{t('privacy.protection.subProcessorOpenrouter')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.rights.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.rights.intro')}
            </p>
            <ul className="list-disc list-inside text-gray-600 mt-2 space-y-1">
              <li><strong>{t('privacy.rights.access.label')}</strong> {t('privacy.rights.access.desc')}</li>
              <li><strong>{t('privacy.rights.rectification.label')}</strong> {t('privacy.rights.rectification.desc')}</li>
              <li><strong>{t('privacy.rights.erasure.label')}</strong> {t('privacy.rights.erasure.desc')}</li>
              <li><strong>{t('privacy.rights.portability.label')}</strong> {t('privacy.rights.portability.desc')}</li>
              <li><strong>{t('privacy.rights.opposition.label')}</strong> {t('privacy.rights.opposition.desc')}</li>
            </ul>
            <p className="text-gray-600 mt-3">
              {t('privacy.rights.contactInfo')} <strong>dpo@vitfix.io</strong>
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.cookies.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.cookies.p1')}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.retention.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.retention.p1')}
            </p>
            {/* Ce qui est conservé après la suppression du compte, et combien de temps (Google Play, answer/13327111) : le
                détail est sur la page publique de suppression du compte, dans la langue de la page. Elle n'existe pas en
                anglais : /en/privacy/, qui vise le Portugal, mène à la page portugaise. */}
            <p className="text-gray-600 leading-relaxed mt-3">
              {t('privacy.retention.exceptions')}{' '}
              <a href={CHEMIN_PAGE_SUPPRESSION[locale === 'fr' ? 'fr' : 'pt']} className="font-semibold text-gray-900 underline">
                {t('privacy.retention.lienSuppression')}
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold text-gray-900 mb-3">{t('privacy.contact.title')}</h2>
            <p className="text-gray-600 leading-relaxed">
              {t('privacy.contact.p1')}
              <strong> dpo@vitfix.io</strong>
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
