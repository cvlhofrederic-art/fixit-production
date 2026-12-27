'use client'

// ── Signaler un problème à son syndic, sans compte ───────────────────────────
//
// Adresse que le syndic donne aux résidents (écran Extranet de son tableau de bord) : ?cabinet=… le désigne, et la demande ne
// part que vers lui, pour un immeuble qu'il gère. Sans cette partie de l'adresse, la page le dit et n'affiche aucun formulaire.
// L'envoi n'est annoncé qu'une fois la demande enregistrée (jusqu'au 23/12/2026, la page annonçait un envoi qui ne quittait
// pas le navigateur). Aucun jeton n'est joint : la demande porte le nom et l'immeuble saisis, jamais ceux d'une session ouverte.

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'next/navigation'
import LocaleLink from '@/components/common/LocaleLink'
import { Bouton, Carte, Champ, CLASSES_SAISIE, Encadre } from '@/components/coproprietaire-dashboard/ui'
import {
  DESCRIPTION_MIN_SIGNALEMENT, MESSAGES_ERREUR_SIGNALEMENT, construireSignalement, emailSignalement, envoyerSignalementCopro,
  type CodeErreurSignalement,
} from '@/lib/copro-signalement'
import {
  TYPES_PROBLEME, ZONES_COMMUNES, dateLongue, langueCopro, remplir, textesCopro, type TextesCopro,
} from '@/lib/coproprietaire/textes'
import { useLocale } from '@/lib/i18n/context'
import { telephoneValide } from '@/lib/vitfixsignal/formulaire'

const IDENTIFIANT = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const LOGEMENT = 'logement'

/** L'un des deux suffit, mais ce qui est saisi doit permettre au syndic de répondre. */
function fautesDeContact(telephone: string, email: string, p: TextesCopro['portail']): { telephone?: string; email?: string } {
  if (!telephone && !email) return { telephone: p.contactManquant }
  return {
    telephone: telephone && !telephoneValide(telephone) ? p.telephoneInvalide : undefined,
    email: email && !emailSignalement(email) ? p.emailInvalide : undefined,
  }
}

function Formulaire({ cabinet }: Readonly<{ cabinet: string }>) {
  const locale = useLocale()
  const langue = langueCopro(locale)
  const t = textesCopro(locale)
  const p = t.portail
  const [fautes, setFautes] = useState<{ telephone?: string; email?: string }>({})
  const [echec, setEchec] = useState<CodeErreurSignalement | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [recu, setRecu] = useState<{ numero: string; date: string } | null>(null)
  const zoneRecu = useRef<HTMLDivElement>(null)
  const premierChamp = useRef<HTMLInputElement>(null)

  useEffect(() => { if (recu) zoneRecu.current?.focus() }, [recu])

  // Le bouton cliqué disparaît avec la confirmation : le clavier et le lecteur d'écran repartent du premier champ.
  const autreDemande = () => {
    flushSync(() => setRecu(null))
    premierChamp.current?.focus()
  }

  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (envoi) return
    // Lu dans les champs, sans copie dans l'état : un texte remis par le navigateur (« Précédent ») n'y entrerait pas.
    // Aucun attribut « name », sauf sur le cabinet : envoyée avant que la page soit prête, la saisie passerait dans l'adresse.
    const champs = e.currentTarget.elements
    const champ = (id: string) => champs.namedItem(id) as HTMLInputElement
    const valeur = (id: string) => champ(id).value.trim()
    const telephone = valeur('telephone')
    const email = valeur('email')
    const lieu = valeur('lieu')
    const [batiment, etage, numLot] = [valeur('batiment'), valeur('etage'), valeur('lot')]

    const nouvelles = fautesDeContact(telephone, email, p)
    setFautes(nouvelles)
    setEchec(null)
    if (nouvelles.telephone || nouvelles.email) {
      champ(nouvelles.telephone ? 'telephone' : 'email').focus()
      return
    }

    setEnvoi(true)
    const resultat = await envoyerSignalementCopro({
      ...construireSignalement({
        profile: { prenom: '', nom: valeur('nom'), email, telephone, immeuble: valeur('immeuble'), batiment, etage, numLot },
        type: valeur('type'),
        description: valeur('description'),
        priorite: valeur('urgence') === 'urgente' ? 'urgente' : 'normale',
        partieCommune: lieu !== LOGEMENT,
        // Parties communes : le syndic et le prestataire ne lisent que la zone, le bâtiment et l'étage y sont donc écrits ;
        // pas la porte du demandeur, que les autres résidents y liraient aussi une fois l'intervention lancée.
        zone: [lieu, batiment && `${p.batiment} ${batiment}`, etage && `${p.etage} ${etage}`].filter(Boolean).join(', '),
      }),
      demandeurRole: undefined,
      cabinetId: cabinet,
    }, null)
    setEnvoi(false)
    // Sans numéro, rien ne prouve l'enregistrement (page d'un Wi-Fi public à la place de la réponse, par exemple).
    if (resultat.ok && resultat.id) setRecu({ numero: resultat.id.slice(0, 8).toUpperCase(), date: new Date().toISOString() })
    else setEchec(resultat.ok ? 'serveur' : resultat.code)
  }

  if (recu) {
    return (
      <div ref={zoneRecu} tabIndex={-1} className="outline-none">
        <Carte ton="vert" titre={remplir(t.demandes.confirmationTitre, { date: dateLongue(recu.date, langue) })}>
          <p className="text-base font-semibold text-[#0D1B2E]">{remplir(t.demandes.confirmationNumero, { numero: recu.numero })}</p>
          <p className="mt-2 text-base text-[#1F2D3D]">{p.suite}</p>
          <Bouton className="mt-5" onClick={autreDemande}>{t.demandes.autreDemande}</Bouton>
        </Carte>
      </div>
    )
  }

  return (
    <Carte>
      <form onSubmit={e => { void envoyer(e) }} className="space-y-5">
        <input type="hidden" name="cabinet" value={cabinet} />
        <Champ id="nom" etiquette={p.nom}>
          <input ref={premierChamp} id="nom" type="text" autoComplete="name" required minLength={2} maxLength={200} className={CLASSES_SAISIE} />
        </Champ>
        <Champ id="immeuble" etiquette={p.immeuble} aide={p.immeubleAide}>
          <input id="immeuble" type="text" required maxLength={500} aria-describedby="immeuble-aide" className={CLASSES_SAISIE} />
        </Champ>
        <div className="grid gap-5 sm:grid-cols-2">
          <Champ id="telephone" etiquette={p.telephone} aide={p.contactAide} erreur={fautes.telephone}>
            <input
              id="telephone" type="tel" autoComplete="tel" maxLength={30} className={CLASSES_SAISIE}
              aria-describedby="telephone-aide" aria-invalid={Boolean(fautes.telephone)}
            />
          </Champ>
          <Champ id="email" etiquette={p.email} erreur={fautes.email}>
            <input
              id="email" type="email" autoComplete="email" maxLength={200} className={CLASSES_SAISIE}
              aria-describedby={fautes.email ? 'email-aide' : undefined} aria-invalid={Boolean(fautes.email)}
            />
          </Champ>
        </div>
        <Champ id="lieu" etiquette={t.demandes.ouProbleme}>
          <select id="lieu" required className={CLASSES_SAISIE}>
            <option value="">{t.demandes.choisirType}</option>
            <option value={LOGEMENT}>{t.demandes.monLogement}</option>
            <optgroup label={t.demandes.partiesCommunes}>
              {ZONES_COMMUNES[langue].map(z => <option key={z} value={z}>{z}</option>)}
              <option value={langue === 'pt' ? 'Outra' : 'Autre'}>{t.demandes.autreZone}</option>
            </optgroup>
          </select>
        </Champ>
        <div className="grid gap-5 sm:grid-cols-3">
          <Champ id="batiment" etiquette={p.batiment}>
            <input id="batiment" type="text" maxLength={100} placeholder={p.facultatif} className={CLASSES_SAISIE} />
          </Champ>
          <Champ id="etage" etiquette={p.etage}>
            <input id="etage" type="text" maxLength={20} placeholder={p.facultatif} className={CLASSES_SAISIE} />
          </Champ>
          <Champ id="lot" etiquette={p.lot}>
            <input id="lot" type="text" maxLength={20} placeholder={p.facultatif} className={CLASSES_SAISIE} />
          </Champ>
        </div>
        <Champ id="type" etiquette={t.demandes.typeProbleme}>
          <select id="type" required className={CLASSES_SAISIE}>
            <option value="">{t.demandes.choisirType}</option>
            {TYPES_PROBLEME[langue].map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </Champ>
        <Champ id="description" etiquette={t.demandes.decrivez} aide={t.demandes.descriptionMinimum}>
          <textarea
            id="description" rows={4} required minLength={DESCRIPTION_MIN_SIGNALEMENT} maxLength={5000}
            placeholder={t.demandes.decrivezPlaceholder} aria-describedby="description-aide" className={`${CLASSES_SAISIE} resize-y`}
          />
        </Champ>
        <Champ id="urgence" etiquette={t.demandes.urgent}>
          <select id="urgence" required className={CLASSES_SAISIE}>
            <option value="">{t.demandes.choisirType}</option>
            <option value="normale">{t.demandes.urgenceNon}</option>
            <option value="urgente">{t.demandes.urgenceUrgent}</option>
          </select>
        </Champ>

        {echec && (
          <Encadre ton="erreur">{echec === 'invalide' ? p.saisieInvalide : t.demandes[MESSAGES_ERREUR_SIGNALEMENT[echec]]}</Encadre>
        )}

        <Bouton type="submit" variante="principal" icone="envoyer" pleineLargeur disabled={envoi}>
          {envoi ? t.demandes.envoiEnCours : t.demandes.envoyerAuSyndic}
        </Bouton>
        <p className="text-sm text-[#4A5E78]">
          {p.donnees}{' '}
          <LocaleLink href={langue === 'pt' ? '/privacidade' : '/confidentialite'} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            {p.confidentialite}
          </LocaleLink>
        </p>
      </form>
    </Carte>
  )
}

export default function PortailSansCompte() {
  const p = textesCopro(useLocale()).portail
  const cabinet = useSearchParams()?.get('cabinet') ?? ''
  const complete = IDENTIFIANT.test(cabinet)

  return (
    <div className="min-h-screen bg-[#F7F4EE] px-4 py-8 md:py-12">
      <div className="mx-auto max-w-xl space-y-5">
        <LocaleLink href="/" className="inline-block font-display text-2xl font-extrabold text-dark">
          <span className="text-yellow">VIT</span>FIX
        </LocaleLink>
        <div>
          <h1 className="text-2xl font-bold text-[#0D1B2E] md:text-3xl">{p.titre}</h1>
          <p className="mt-2 text-base text-[#4A5E78]">{complete ? p.intro : p.adresseIncomplete}</p>
        </div>
        <Encadre ton="avertissement" role="none">{p.secours}</Encadre>
        {complete && <Formulaire cabinet={cabinet} />}
      </div>
    </div>
  )
}
