'use client'

import { useLocale } from '@/lib/i18n/context'

/** Seulement ce que le programme prévoit : une société invitée n'est pas « rattachée » au compte, on ne l'écrit pas. */
const ETAPES = {
  fr: [
    ['Partagez votre lien', "Envoyez-le à d'autres entreprises du BTP par WhatsApp, SMS ou e-mail."],
    ["L'entreprise s'abonne à Vitfix Pro", "L'entreprise s'inscrit et s'abonne à Vitfix Pro."],
    ['Vous gagnez 1 mois offert', "L'entreprise aussi, après le 1er mois payé (confirmé après 7 jours)."],
  ],
  pt: [
    ['Partilhe o seu link', 'Envie-o a outras empresas de construção por WhatsApp, SMS ou e-mail.'],
    ['A empresa subscreve o Vitfix Pro', 'A empresa regista-se e subscreve o Vitfix Pro.'],
    ['Ganha 1 mês oferecido', 'A empresa também, após a 1.ª mensalidade paga (confirmado após 7 dias).'],
  ],
} as const

export default function CommentCaMarche() {
  const isPt = useLocale() === 'pt'
  return (
    <article className="card rp-como">
      <h2 className="oc-h">{isPt ? 'Como funciona?' : 'Comment ça marche ?'}</h2>
      <ol className="rp-st">
        {ETAPES[isPt ? 'pt' : 'fr'].map(([titre, phrase], rang) => (
          <li key={titre}><b>{rang + 1}</b><span><strong>{titre}</strong><small>{phrase}</small></span></li>
        ))}
      </ol>
    </article>
  )
}
