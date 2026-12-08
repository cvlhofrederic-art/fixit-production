'use client'

// ── Application publique « Vitfix Signal » ───────────────────────────────────
//
// Ce que voit la personne qui a scanné le QR code d'une copropriété : le nom de la copropriété, le
// formulaire (coordonnées obligatoires puis le parcours du portail copropriétaire), et la confirmation
// avec le numéro du signalement. Pas de compte, pas de suivi : l'administrateur recontacte le déclarant
// au téléphone ou à l'e-mail laissés. Pensée pour un téléphone (une colonne, cibles de 44 px).
// Copropriété sans adresse (demande du 06/11/2026) : une carte « Copropriété » explique en une phrase à
// quoi sert la position, puis montre l'adresse proposée d'après elle (copropriété « à moitié identifiée ») ; refus
// ou échec n'empêchent rien. Adresse connue : elle est affichée et aucune position n'est demandée.
// PR 3, lot 7 : l'information à la collecte (politique du cabinet), lue par la page serveur, est passée au formulaire.
// Logo du cabinet (demande du 13/11/2026, brouillon soumis pour accord) : lu par la page serveur, posé dans un
// bandeau BLANC en tête de page (un logo sombre y reste lisible ; il n'y a plus d'en-tête noir depuis le 07/12/2026),
// aligné sur la colonne de la page ;
// sans logo, la page est celle d'avant.
// R70 du dossier téléphonie (14/11/2026, brouillon : textes du référent métier, présentation Frédéric, portugais H4) : la confirmation
// d'un signalement envoyé comme urgent répète la consigne renforcée d'appel aux secours (ConsigneSecoursQr.tsx).
// Bâtiments saisis par le cabinet (demande du 17/11/2026) : lus par la page serveur avec la copropriété, passés
// au formulaire (liste à choix du champ « Bâtiment ») ; sans bâtiment, le formulaire est celui d'avant.
// Décision du 07/12/2026 : plus de bandeau noir « Vitfix Signal » + nom de la copropriété en tête de page (le nom y était
// répété trois fois). La carte « Copropriété » est toujours affichée : nom, puis l'adresse connue, ou la position
// demandée quand la copropriété n'a pas d'adresse. Le nom de la copropriété reste le titre de niveau 1 de la page, pour
// les lecteurs d'écran seulement, et la confirmation le rappelle. La confirmation d'un signalement rattaché à un signalement déjà fait rappelle le jour et
// l'heure de celui-ci et dit que le nouveau est quand même pris en compte (demande du même jour).

import { useState } from 'react'
import { dateLongue, remplir, textesCopro } from '@/lib/coproprietaire/textes'
import type { CoproprieteQrPublique, LangueSignalementQr } from '@/lib/vitfixsignal/types'
import { TEXTES_SIGNALEMENT_QR, type InformationFormulaireQr, type TextesSignalementQr } from '@/lib/vitfixsignal/textes'
import { Bouton, Carte, Encadre } from '@/components/coproprietaire-dashboard/ui'
import {
  ADRESSE_CONSTAT_DDE, ADRESSE_DECLARATION_SINISTRE, CLE_PREREMPLISSAGE_CONSTAT_DDE, LIEN_APPLI_CONSTAT_DDE, TEXTES_CONSTAT_DDE,
  TEXTES_DECLARATION_SINISTRE, preremplissageConstatDde,
} from '@/lib/vitfixsignal/constat-dde'
import { EnveloppeApparenceQr } from '@/components/vitfixsignal/apparence'
import FormulaireSignalementQr, { type ConfirmationSignalementQr } from '@/components/vitfixsignal/FormulaireSignalementQr'
import { useAdresseProposeeQr, type AdresseProposeeEtat } from '@/components/vitfixsignal/useAdresseProposeeQr'
import ImageLogoCabinetQr, { BOITE_LOGO_CARTE_QR } from '@/components/vitfixsignal/ImageLogoCabinetQr'
import { ConsigneSecoursUrgenteQr } from '@/components/vitfixsignal/ConsigneSecoursQr'
import type { LogoPageQr } from '@/lib/vitfixsignal/logo'
import { quandSemblableQr } from '@/lib/vitfixsignal/semblables'

/** Message de la carte « Copropriété » selon l'état de la géolocalisation ; '' pendant la demande au navigateur. */
function messageAdresse(a: AdresseProposeeEtat, tq: TextesSignalementQr): string {
  switch (a.etat) {
    case 'recherche':
      return tq.adresseRecherche
    case 'proposee':
      return remplir(tq.adresseProposee, { adresse: a.adresse })
    case 'refusee':
      return tq.positionRefusee
    case 'echec':
      return tq.adresseIntrouvable
    default:
      return ''
  }
}

export interface PropsAppSignalementQr {
  jeton: string
  copropriete: CoproprieteQrPublique
  langue: LangueSignalementQr
  /** PR 3, lot 7 : information à la collecte ; absente (copropriété sans cabinet, cabinet sans politique) : rien. */
  information?: InformationFormulaireQr | null
  /** Logo du cabinet de la copropriété ; absent ou null (sans cabinet, sans logo) : page d'avant. */
  logo?: LogoPageQr | null
}

export default function AppSignalementQr({ jeton, copropriete, langue, information = null, logo = null }: Readonly<PropsAppSignalementQr>) {
  const t = textesCopro(langue)
  const tq = TEXTES_SIGNALEMENT_QR[langue]
  const [confirmation, setConfirmation] = useState<ConfirmationSignalementQr | null>(null)
  // Incrémentée à chaque nouveau signalement : le formulaire est remonté vide.
  const [cle, setCle] = useState(0)
  // Ici et non dans le formulaire : un nouveau signalement ne redemande pas la position.
  const adresse = useAdresseProposeeQr(jeton, copropriete.adresse)

  const enHaut = () => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }
  // Constat amiable (dégât des eaux) ou déclaration de sinistre proposés : la page (même origine) reprend le signalement.
  const ouvrirConstat = () => {
    if (!confirmation?.sinistre) return
    try {
      const donnees = preremplissageConstatDde({
        proposition: confirmation.sinistre,
        adresse: adresse.etat === 'proposee' ? adresse.adresse : copropriete.adresse,
        dateIso: confirmation.date, prenom: confirmation.prenom ?? '', nom: confirmation.nom ?? '',
        telephone: confirmation.telephone, numero: confirmation.numero, email: confirmation.email,
        batiment: confirmation.batiment, etage: confirmation.etage, numLot: confirmation.numLot,
        description: confirmation.description, logo,
      })
      window.localStorage.setItem(CLE_PREREMPLISSAGE_CONSTAT_DDE, JSON.stringify(donnees))
    } catch (e) {
      // Stockage local refusé (navigation privée…) : le constat s'ouvre vide, rien d'autre ne change.
      console.warn('[vitfixsignal] préremplissage du constat impossible', e)
    }
  }
  const recommencer = () => {
    setConfirmation(null)
    setCle((c) => c + 1)
    enHaut()
  }

  return (
    <EnveloppeApparenceQr variante="public" id="vitfixsignal" className="flex min-h-screen flex-col bg-white text-[#333333]">
      {logo && (
        <div className="border-b border-[#EFEFEF] bg-white px-4 py-3">
          <div className="mx-auto w-full max-w-2xl">
            <ImageLogoCabinetQr logo={logo} boite={BOITE_LOGO_CARTE_QR} className="block max-w-full" />
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 md:py-8">
        <h1 className="sr-only">{copropriete.nom}</h1>
        {confirmation ? (
          <Carte ton="vert" titre={remplir(tq.confirmationTitre, { date: dateLongue(confirmation.date, langue) })}>
            <div className="space-y-2">
              <p className="text-base text-[#333333]">{remplir(tq.confirmationCopropriete, { nom: copropriete.nom })}</p>
              <p className="text-base font-semibold text-[#0D0D0D]">{remplir(tq.confirmationNumero, { numero: confirmation.numero })}</p>
              <p className="text-base text-[#333333]">
                {remplir(tq.confirmationSuite, { telephone: confirmation.telephone, email: confirmation.email })}
              </p>
              {confirmation.dejaSignale && (
                <p className="text-base text-[#333333]">
                  {remplir(tq.confirmationDejaSignale, {
                    quand: quandSemblableQr(confirmation.dejaSignale, langue, tq), numero: confirmation.dejaSignale.numero,
                  })}
                </p>
              )}
            </div>
            {confirmation.priorite === 'urgente' && <ConsigneSecoursUrgenteQr tq={tq} className="mt-4" />}
            {confirmation.sinistre?.document === 'constat-dde' && langue === 'fr' && (
              <Encadre ton="info" className="mt-4">
                <p className="font-semibold text-[#0D0D0D]">{TEXTES_CONSTAT_DDE.titre}</p>
                <p className="mt-1 text-[#333333]">{TEXTES_CONSTAT_DDE.texte}</p>
                <a href={ADRESSE_CONSTAT_DDE} target="_blank" rel="noopener" onClick={ouvrirConstat}
                  className="mt-3 inline-block font-semibold text-[#0D0D0D] underline underline-offset-4">
                  {TEXTES_CONSTAT_DDE.bouton}
                </a>
                {LIEN_APPLI_CONSTAT_DDE && (
                  <p className="mt-3 text-[#333333]">
                    <a href={LIEN_APPLI_CONSTAT_DDE} target="_blank" rel="noopener noreferrer"
                      className="font-semibold text-[#0D0D0D] underline underline-offset-4">
                      {TEXTES_CONSTAT_DDE.appli}
                    </a>
                    <span className="block text-sm">{TEXTES_CONSTAT_DDE.appliNote}</span>
                  </p>
                )}
              </Encadre>
            )}
            {confirmation.sinistre?.document === 'declaration' && langue === 'fr' && (
              <Encadre ton="info" className="mt-4">
                <p className="font-semibold text-[#0D0D0D]">{TEXTES_DECLARATION_SINISTRE.titre}</p>
                <p className="mt-1 text-[#333333]">{TEXTES_DECLARATION_SINISTRE.texte}</p>
                <a href={ADRESSE_DECLARATION_SINISTRE} target="_blank" rel="noopener" onClick={ouvrirConstat}
                  className="mt-3 inline-block font-semibold text-[#0D0D0D] underline underline-offset-4">
                  {TEXTES_DECLARATION_SINISTRE.bouton}
                </a>
              </Encadre>
            )}
            <div className="mt-5">
              <Bouton variante="secondaire" icone="demandes" onClick={recommencer}>{tq.autreSignalement}</Bouton>
            </div>
          </Carte>
        ) : (
          <>
            <h2 className="font-[family-name:var(--font-montserrat)] font-black tracking-[-0.03em] text-xl text-[#0D0D0D] md:text-2xl">{tq.titre}</h2>
            <p className="mb-5 mt-2 text-base">{remplir(tq.accroche, { copropriete: copropriete.nom })}</p>
            <Carte titre={tq.copropriete} className="mb-6">
              <p className="text-base font-semibold text-[#0D0D0D]">{copropriete.nom}</p>
              {adresse.etat === 'inutile' ? (
                <p className="mt-1 text-base text-[#333333]">{copropriete.adresse}</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-[#555555]">{tq.geolocalisationExplication}</p>
                  <p aria-live="polite" className="mt-2 text-base text-[#333333]">{messageAdresse(adresse, tq)}</p>
                </>
              )}
            </Carte>
            <FormulaireSignalementQr
              key={cle}
              jeton={jeton}
              langue={langue}
              t={t}
              tq={tq}
              adresseProposee={adresse.etat === 'proposee' ? adresse.adresse : ''}
              information={information}
              batiments={copropriete.batiments}
              onEnvoye={(c) => { setConfirmation(c); enHaut() }}
            />
          </>
        )}
      </main>

      <footer className="px-4 pb-8 text-center text-sm text-[#6B6B6B]">{tq.piedDePage}</footer>
    </EnveloppeApparenceQr>
  )
}
