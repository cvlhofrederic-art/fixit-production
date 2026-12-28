'use client'

import { useRef, type MouseEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { useParrainage } from '@/hooks/dashboard/useParrainage'
import { useLocale } from '@/lib/i18n/context'
import { INSECABLE } from '../commun/formats'

type LienDeParrainageProps = Readonly<Pick<ReturnType<typeof useParrainage>, 'stats' | 'copied' | 'copier' | 'messages' | 'shareWhatsApp'> & {
  relire: () => void
  enRelecture: boolean
}>

/** Lien de l'entreprise, à copier ou à envoyer par un message déjà écrit. */
export default function LienDeParrainage({ stats, copied, copier, messages, shareWhatsApp, relire, enRelecture }: LienDeParrainageProps) {
  const isPt = useLocale() === 'pt'
  const champ = useRef<HTMLInputElement>(null)
  const titre = <h2 className="oc-h">{isPt ? 'O seu link de referenciação' : 'Votre lien de parrainage'}</h2>

  if (!stats?.referral_link || !messages) {
    return (
      <article className="card rp-link">
        {titre}
        <div className="rp-row">
          <p className="cap" role="status">{phraseSansLien(stats !== null, isPt)}</p>
          <Reessayer relire={relire} enCours={enRelecture} />
        </div>
      </article>
    )
  }

  const surCopier = async () => {
    if (await copier() || !champ.current) return
    // Sélectionner ne donne pas le clavier au champ dans tous les navigateurs : sans lui, Ctrl+C ne copierait rien.
    champ.current.focus()
    champ.current.select()
    toast.error(isPt ? 'Não foi possível copiar: o link está selecionado, copie-o.' : 'Impossible de copier : le lien est sélectionné, copiez-le.')
  }
  const surWhatsApp = (e: MouseEvent) => {
    // Refusée par le garde-fou des adresses : le lien s'ouvre comme un lien ordinaire.
    if (!shareWhatsApp()) return
    e.preventDefault()
    toast.success(isPt ? 'A abrir o WhatsApp com a mensagem preenchida' : 'Ouverture de WhatsApp avec le message pré-rempli')
  }
  // Sur un ordinateur sans application de messages, rien ne s'ouvre : la phrase le laisse comprendre.
  const surSms = () => {
    toast.info(isPt ? 'Mensagem preparada: abre na aplicação de SMS deste dispositivo, se houver uma.' : "Message préparé : il s'ouvre dans l'application SMS de cet appareil, s'il y en a une.")
  }
  const copie = isPt ? 'Copiado!' : 'Copié !'
  return (
    <article className="card rp-link">
      {titre}
      <div className="rp-row">
        <input ref={champ} type="text" value={stats.referral_link} readOnly aria-label={isPt ? 'Link de referenciação' : 'Lien de parrainage'} />
        <button className="btn btn-y" type="button" onClick={() => { void surCopier() }}>{copied ? copie : libelleCopier(isPt)}</button>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(messages.whatsapp)}`} target="_blank" rel="noopener noreferrer" onClick={surWhatsApp}>WhatsApp</a>
        {/* « ?&body= » : la forme que lisent les iPhone comme les téléphones Android. */}
        <a className="btn" href={`sms:?&body=${encodeURIComponent(messages.sms)}`} onClick={surSms}>SMS</a>
      </div>
      <small className="cap">{isPt ? 'Código da empresa: ' : `Code de l'entreprise${INSECABLE}: `}<b>{stats.referral_code}</b></small>
      <span className="ax-sr" role="status">{copied && copie}</span>
    </article>
  )
}

const libelleCopier = (isPt: boolean): string => (isPt ? 'Copiar' : 'Copier')

/** Le serveur a répondu, sans lien : c'est sa création qui a échoué. */
function phraseSansLien(lu: boolean, isPt: boolean): string {
  if (lu) return isPt ? 'Não foi possível criar o link.' : "Le lien n'a pas pu être créé."
  return isPt ? 'Não carregado' : 'Non chargé'
}

/** Garde le clavier pendant la relecture : `disabled` lui ferait perdre sa place. */
export function Reessayer({ relire, enCours }: Readonly<{ relire: () => void; enCours: boolean }>) {
  const isPt = useLocale() === 'pt'
  return (
    <button type="button" className="btn btn-y" aria-disabled={enCours} onClick={relire}>
      <RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}
    </button>
  )
}
