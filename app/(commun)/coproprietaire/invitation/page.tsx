'use client'

// ── Un résident invité par son syndic ouvre son espace ───────────────────────
//
// Lien personnel reçu par e-mail (lib/coproprietaire/invitation.ts). Adresse sans compte, ou au compte jamais confirmé : le
// résident choisit son mot de passe. Adresse qui a déjà un compte : il tape celui de ce compte, que l'invitation ne change
// pas. La session rendue par le serveur est posée ici, et il entre aussitôt. Champs sans attribut « name » : un mot de passe
// n'entre pas dans l'adresse.

import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import LocaleLink from '@/components/common/LocaleLink'
import { Bouton, Carte, Champ, CLASSES_SAISIE, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { langueCopro, textesCopro } from '@/lib/coproprietaire/textes'
import { defautsMotDePasseNeuf } from '@/lib/equipe/mot-de-passe-invitation'
import { useLocale } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'
import { ERREURS, MESSAGES, TEXTES, type CleErreur, type CleMessage, type Invitation } from './textes'

type Vue =
  | { etape: 'attente'; texte: string }
  | { etape: 'formulaire'; invitation: Invitation }
  | { etape: 'message'; cle: CleMessage }

const API = '/api/coproprietaire/invitation'
/** Refus du serveur qui remplacent le formulaire ; les autres s'affichent dessous. */
const REFUS: readonly unknown[] = ['invalide', 'expiree', 'deja_utilisee', 'autre_espace'] satisfies CleMessage[]
const estRefus = (code: unknown): code is CleMessage => REFUS.includes(code)

export default function InvitationResident() {
  const locale = useLocale()
  const langue = langueCopro(locale)
  const jeton = useSearchParams()?.get('token') ?? ''
  const [vue, setVue] = useState<Vue>({ etape: 'attente', texte: TEXTES.verification[langue] })
  const [erreurs, setErreurs] = useState<CleErreur[]>([])
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    const lire = async () => {
      let suite: Vue = { etape: 'message', cle: 'reseau' }
      try {
        const res = await fetch(`${API}?token=${encodeURIComponent(jeton)}`)
        const corps = await res.json()
        if (res.ok) suite = { etape: 'formulaire', invitation: corps }
        else if (estRefus(corps.error)) suite = { etape: 'message', cle: corps.error }
      } catch (err) {
        console.warn('[coproprietaire/invitation] invitation illisible', err)
      }
      setVue(suite)
    }
    void lire()
  }, [jeton])

  /** Session posée, puis entrée dans l'espace ; sans session, le résident se connecte avec son mot de passe. */
  const entrer = async (session: { access_token: string; refresh_token: string } | null) => {
    if (!session || (await supabase.auth.setSession(session)).error) {
      setVue({ etape: 'message', cle: 'ouvert' })
      return
    }
    setVue({ etape: 'attente', texte: TEXTES.ouverture[langue] })
    // Chargement complet : le serveur doit lire la session qui vient d'être posée. Le lien, désormais utilisé, quitte
    // l'historique : « Retour » n'y ramène pas.
    window.location.replace(`/${langue}/coproprietaire/dashboard/`)
  }

  const envoyer = async (e: FormEvent<HTMLFormElement>, invitation: Invitation) => {
    e.preventDefault()
    const { compteExistant } = invitation
    const champs = e.currentTarget.elements
    const valeur = (id: string) => (champs.namedItem(id) as HTMLInputElement).value
    const motDePasse = valeur('mot-de-passe')
    const fautes: CleErreur[] = compteExistant ? [] : defautsMotDePasseNeuf(motDePasse)
    if (!compteExistant && valeur('confirmation') !== motDePasse) fautes.push('differents')
    setErreurs(fautes)
    if (fautes.length > 0) return

    setEnvoi(true)
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: jeton, password: motDePasse }),
      })
      const corps = await res.json()
      if (res.ok) await entrer(corps.session)
      else if (estRefus(corps.error)) setVue({ etape: 'message', cle: corps.error })
      else if (res.status === 429) setErreurs(['trop'])
      else {
        // Compte ouvert depuis l'affichage du formulaire (autre onglet, essai précédent) : c'est son mot de passe qu'il faut.
        if (corps.error === 'mot_de_passe_incorrect') setVue({ etape: 'formulaire', invitation: { ...invitation, compteExistant: true } })
        setErreurs([corps.error in ERREURS ? corps.error : 'erreur'])
      }
    } catch (err) {
      console.warn('[coproprietaire/invitation] envoi interrompu', err)
      setErreurs(['reseau'])
    } finally {
      setEnvoi(false)
    }
  }

  const lienOubli = (
    <a href={`/${langue}/auth/reset-password/`} className="inline-flex min-h-[44px] items-center text-base text-[#0D1B2E] underline underline-offset-4">
      {TEXTES.oublie[langue]}
    </a>
  )

  return (
    <div className="min-h-screen bg-[#F7F4EE] px-4 py-8 md:py-12">
      <div className="mx-auto max-w-xl space-y-5">
        <LocaleLink href="/" className="inline-block font-display text-2xl font-extrabold text-dark">
          <span className="text-yellow">VIT</span>FIX
        </LocaleLink>
        <div>
          <h1 className="text-2xl font-bold text-[#0D1B2E] md:text-3xl">{TEXTES.titre[langue]}</h1>
          {vue.etape === 'formulaire' && <p className="mt-2 text-base text-[#4A5E78]">{TEXTES.intro[langue](vue.invitation)}</p>}
        </div>

        {vue.etape === 'attente' && <p role="status" className="text-base text-[#4A5E78]">{vue.texte}</p>}

        {vue.etape === 'message' && (
          <div role="status">
            <Carte ton={vue.cle === 'ouvert' || vue.cle === 'deja_utilisee' ? 'vert' : 'ambre'} titre={MESSAGES[vue.cle].titre[langue]}>
              <p className="text-base text-[#1F2D3D]">{MESSAGES[vue.cle].texte[langue]}</p>
              {vue.cle === 'reseau' && (
                <Bouton className="mt-5" variante="principal" icone="actualiser" onClick={() => window.location.reload()}>{TEXTES.reessayer[langue]}</Bouton>
              )}
              {(vue.cle === 'ouvert' || vue.cle === 'deja_utilisee') && (
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <Bouton variante="principal" icone="utilisateur" href={`/${langue}/auth/login/`}>{TEXTES.seConnecter[langue]}</Bouton>
                  {lienOubli}
                </div>
              )}
            </Carte>
          </div>
        )}

        {vue.etape === 'formulaire' && (
          <Carte>
            <form onSubmit={e => { void envoyer(e, vue.invitation) }} className="space-y-5">
              {vue.invitation.compteExistant ? (
                <>
                  <p className="text-base text-[#1F2D3D]">{TEXTES.compteExistant[langue](vue.invitation.email)}</p>
                  <Champ id="mot-de-passe" etiquette={TEXTES.motDePasseDuCompte[langue]}>
                    <input id="mot-de-passe" type="password" autoComplete="current-password" required maxLength={200} className={CLASSES_SAISIE} />
                  </Champ>
                </>
              ) : (
                <>
                  <p className="text-base text-[#1F2D3D]">{TEXTES.compteNeuf[langue](vue.invitation.email)}</p>
                  <Champ id="mot-de-passe" etiquette={TEXTES.motDePasse[langue]} aide={TEXTES.motDePasseAide[langue]}>
                    <input id="mot-de-passe" type="password" autoComplete="new-password" required maxLength={200} aria-describedby="mot-de-passe-aide" className={CLASSES_SAISIE} />
                  </Champ>
                  <Champ id="confirmation" etiquette={TEXTES.confirmation[langue]}>
                    <input id="confirmation" type="password" autoComplete="new-password" required maxLength={200} className={CLASSES_SAISIE} />
                  </Champ>
                </>
              )}

              {erreurs.length > 0 && <Encadre ton="erreur">{erreurs.map(cle => <p key={cle}>{ERREURS[cle][langue]}</p>)}</Encadre>}

              <Bouton type="submit" variante="principal" pleineLargeur disabled={envoi}>{(envoi ? TEXTES.envoi : TEXTES.ouvrir)[langue]}</Bouton>
              {vue.invitation.compteExistant && <div>{lienOubli}<p className="text-sm text-[#4A5E78]">{TEXTES.oublieSuite[langue]}</p></div>}
              <p className="text-sm text-[#4A5E78]">
                <LocaleLink href={langue === 'pt' ? '/privacidade' : '/confidentialite'} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                  {textesCopro(locale).portail.confidentialite}
                </LocaleLink>
              </p>
            </form>
          </Carte>
        )}
      </div>
    </div>
  )
}
