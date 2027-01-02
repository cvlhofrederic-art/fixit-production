'use client'

// Demande d'accès à l'espace syndic : elle part par e-mail à l'équipe (/api/contact) et ne crée aucun compte. Jusqu'au
// 23/12/2026, la page créait un compte sans aucun droit et annonçait « Compte créé ! » avec 14 jours d'essai, sans que
// personne ne soit prévenu : les comptes syndic ne s'ouvrent que sur invitation (app/api/auth/init-role).

import { useEffect, useRef, useState, type FormEvent } from 'react'
import LocaleLink from '@/components/common/LocaleLink'
import { useLocale } from '@/lib/i18n/context'

const CHAMP = 'w-full px-4 py-3 border-2 border-gray-200 rounded-lg focus:border-purple-400 focus:outline-none bg-white'
const ETIQUETTE = 'block text-sm font-medium text-gray-700 mb-1'
const TRANCHES = [['1', '5'], ['6', '15'], ['16', '50'], ['51', '100']]

export default function DemandeAccesSyndicPage() {
  const isPt = useLocale() === 'pt'
  const dire = (fr: string, pt: string) => (isPt ? pt : fr)
  const [envoi, setEnvoi] = useState(false)
  const [echec, setEchec] = useState('')
  /** Adresse à laquelle l'équipe répondra, une fois la demande partie. */
  const [reponseA, setReponseA] = useState('')
  const zoneEnvoyee = useRef<HTMLDivElement>(null)

  useEffect(() => { if (reponseA) zoneEnvoyee.current?.focus() }, [reponseA])

  const messageEchec = (statut: number) => {
    if (statut === 400) return dire(
      'Votre demande n’est pas partie : vérifiez votre nom et votre adresse e-mail (exemple : nom@example.com).',
      'O seu pedido não foi enviado: verifique o seu nome e o seu endereço de e-mail (exemplo: nome@example.com).',
    )
    if (statut === 429) return dire(
      'Votre demande n’est pas partie : trop d’essais à la suite. Attendez une minute, puis renvoyez-la.',
      'O seu pedido não foi enviado: demasiadas tentativas seguidas. Aguarde um minuto e volte a enviá-lo.',
    )
    return dire(
      'Votre demande n’est pas partie. Réessayez, ou écrivez-nous à contact@vitfix.io.',
      'O seu pedido não foi enviado. Tente novamente ou escreva-nos para contact@vitfix.io.',
    )
  }

  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (envoi) return
    // Lu dans les champs, sans copie dans l'état ni attribut « name » : mêmes raisons que la page Contact.
    const champs = e.currentTarget.elements
    const valeur = (id: string) => (champs.namedItem(id) as HTMLInputElement).value.trim()
    const cabinet = valeur('cabinet')
    const email = valeur('email')
    const corps = {
      nom: valeur('nom'),
      email,
      sujet: `Demande d’accès syndic : ${cabinet}`,
      message: [
        `Cabinet : ${cabinet}`,
        `Téléphone : ${valeur('telephone') || 'non indiqué'}`,
        `Immeubles gérés : ${valeur('immeubles') || 'non indiqué'}`,
        `Langue de la page : ${isPt ? 'portugais' : 'français'}`,
      ].join('\n'),
    }
    setEnvoi(true)
    setEchec('')
    let statut = 0
    let partie = false
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      })
      statut = res.status
      // La route répond « ok » une fois l'e-mail accepté ; une autre page à sa place (Wi-Fi public) ne prouve aucun envoi.
      partie = res.ok && (await res.json()).ok === true
    } catch (erreur) {
      console.warn('[syndic/register] envoi de la demande impossible', erreur)
    }
    setEnvoi(false)
    if (partie) setReponseA(email)
    else setEchec(messageEchec(statut))
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-gray-100 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-8">
          <LocaleLink href="/" className="inline-flex items-center gap-2 mb-4">
            <span className="text-2xl font-display font-extrabold text-dark"><span className="text-yellow">VIT</span>FIX</span>
            <span className="text-purple-600 font-bold text-xl ml-1">Pro Syndic</span>
          </LocaleLink>
          <h1 className="text-3xl font-bold text-gray-900">
            {dire('Demander un accès à l’espace syndic', 'Pedir acesso ao espaço de administração de condomínios')}
          </h1>
          <p className="text-gray-600 mt-2">
            {dire(
              'Notre équipe ouvre les accès elle-même. Laissez-nous vos coordonnées : nous vous répondrons.',
              'É a nossa equipa que abre os acessos. Deixe-nos os seus contactos: vamos responder-lhe.',
            )}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-8">
          {reponseA ? (
            <div ref={zoneEnvoyee} tabIndex={-1} className="text-center outline-none">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{dire('Demande envoyée', 'Pedido enviado')}</h2>
              <p className="text-gray-600">
                {dire('Notre équipe vous répondra à cette adresse :', 'A nossa equipa vai responder-lhe para este endereço:')}{' '}
                <strong className="break-words">{reponseA}</strong>
              </p>
            </div>
          ) : (
            <form onSubmit={e => { void envoyer(e) }} className="space-y-4">
              <div>
                <label htmlFor="cabinet" className={ETIQUETTE}>{dire('Nom du cabinet ou de la société', 'Nome da empresa')}</label>
                <input id="cabinet" type="text" autoComplete="organization" required pattern=".*\S.*" maxLength={150} className={CHAMP} />
              </div>
              <div>
                <label htmlFor="nom" className={ETIQUETTE}>{dire('Votre nom', 'O seu nome')}</label>
                <input id="nom" type="text" autoComplete="name" required pattern=".*\S.*" maxLength={200} className={CHAMP} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="email" className={ETIQUETTE}>{dire('E-mail professionnel', 'E-mail profissional')}</label>
                  <input id="email" type="email" autoComplete="email" required className={CHAMP} />
                </div>
                <div>
                  <label htmlFor="telephone" className={ETIQUETTE}>{dire('Téléphone (facultatif)', 'Telefone (facultativo)')}</label>
                  <input id="telephone" type="tel" autoComplete="tel" maxLength={30} className={CHAMP} />
                </div>
              </div>
              <div>
                <label htmlFor="immeubles" className={ETIQUETTE}>
                  {dire('Nombre d’immeubles gérés (facultatif)', 'Número de edifícios geridos (facultativo)')}
                </label>
                <select id="immeubles" className={CHAMP}>
                  <option value="">{dire('Sélectionner', 'Selecionar')}</option>
                  {TRANCHES.map(([de, a]) => (
                    <option key={de} value={`${de} à ${a}`}>{dire(`${de} à ${a} immeubles`, `${de} a ${a} edifícios`)}</option>
                  ))}
                  <option value="plus de 100">{dire('Plus de 100 immeubles', 'Mais de 100 edifícios')}</option>
                </select>
              </div>

              {echec && <div role="alert" className="bg-red-50 text-red-600 p-3 rounded-lg text-sm border border-red-200">{echec}</div>}

              <button
                type="submit"
                disabled={envoi}
                className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3 rounded-lg font-bold transition disabled:opacity-50"
              >
                {envoi ? dire('Envoi en cours…', 'A enviar…') : dire('Envoyer ma demande', 'Enviar o pedido')}
              </button>
              <p className="text-xs text-gray-500">
                {dire('Vos coordonnées servent seulement à vous répondre.', 'Os seus contactos servem apenas para lhe responder.')}{' '}
                <LocaleLink href={isPt ? '/privacidade' : '/confidentialite'} target="_blank" rel="noopener noreferrer" className="text-purple-600 hover:underline">
                  {dire('Politique de confidentialité', 'Política de privacidade')}
                </LocaleLink>
              </p>
            </form>
          )}
        </div>

        <p className="text-center text-gray-500 text-sm mt-6">
          {dire('Déjà un compte ?', 'Já tem conta?')}{' '}
          <LocaleLink href="/syndic/login" className="text-purple-600 hover:underline font-semibold">{dire('Se connecter', 'Iniciar sessão')}</LocaleLink>
        </p>
      </div>
    </div>
  )
}
