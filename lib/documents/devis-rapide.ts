// Devis rapide de l'appli des artisans (app/(commun)/pro/mobile/page.tsx) : le texte que le client reçoit par SMS ou e-mail.
import { remplir } from '@/lib/i18n/remplir'

export interface SaisieDevisRapide { client: string; service: string; description: string; montantHT: string; tva: string; validite: string }

/** Taux proposés selon la langue de l'écran, avec la clé de leur nom. */
export const TAUX_DEVIS_RAPIDE = {
  fr: [['0', 'mob.quickQuote.rates.exempt'], ['5.5', 'mob.quickQuote.rates.reduced'], ['10', 'mob.quickQuote.rates.intermediate'], ['20', 'mob.quickQuote.rates.standard']],
  pt: [['0', 'mob.quickQuote.rates.exempt'], ['6', 'mob.quickQuote.rates.reduced'], ['13', 'mob.quickQuote.rates.intermediate'], ['23', 'mob.quickQuote.rates.standard']],
} as const

/** Montant à deux décimales, sans signe : « 1250.50 » en français, comme avant, « 1250,50 » en portugais. */
export function deuxDecimales(montant: number, locale: string): string {
  return locale === 'pt' ? montant.toFixed(2).replace('.', ',') : montant.toFixed(2)
}

/** Texte du devis, dans la langue de l'écran. `maintenant` : date du devis, qui donne aussi son numéro et son échéance. */
export function texteDevisRapide(saisie: SaisieDevisRapide, contexte: {
  artisan: string
  locale: string
  dateFmtLocale: string
  t: (cle: string) => string
  maintenant: Date
}): string {
  const { artisan, locale, dateFmtLocale, t, maintenant } = contexte
  const ht = Number.parseFloat(saisie.montantHT)
  const taux = Number.parseFloat(saisie.tva)
  const echeance = new Date(maintenant.getTime() + Number.parseInt(saisie.validite, 10) * 86400000)
  return remplir(t('mob.quickQuote.text'), {
    trait: '━'.repeat(21),
    numero: `DEV-${maintenant.getTime().toString().slice(-6)}`,
    artisan,
    date: maintenant.toLocaleDateString(dateFmtLocale),
    echeance: echeance.toLocaleDateString(dateFmtLocale),
    client: saisie.client,
    service: saisie.service,
    detail: saisie.description ? remplir(t('mob.quickQuote.detail'), { description: saisie.description }) : '',
    ht: deuxDecimales(ht, locale),
    taux: String(taux).replace('.', locale === 'pt' ? ',' : '.'),
    tva: deuxDecimales(ht * taux / 100, locale),
    ttc: deuxDecimales(ht * (1 + taux / 100), locale),
    jours: saisie.validite,
  })
}
