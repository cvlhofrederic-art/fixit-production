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
// Constat amiable dégât des eaux (décision du 07/12/2026, brouillon soumis pour accord) : quand le cabinet l'a activé
// (réglage lu par la page serveur, inactif par défaut), la confirmation d'un signalement sur un logement, de type
// plomberie ou dégât des eaux, propose de préparer un constat (pages en français). L'outil s'ouvre DANS la page (aucune
// adresse nouvelle), n'envoie rien, et garde les réponses sur l'appareil (un constat par QR code) : la page du QR code
// propose de les reprendre ou de les effacer. C'est à l'ouverture de cette page, et seulement là, que les constats
// gardés depuis plus de 30 jours sans modification sont retirés de l'appareil. Le logo du cabinet ne reste affiché
// au-dessus de l'outil que si le cabinet l'a accordé (réglage distinct) ; il n'est jamais dans le document.
// Pendant l'outil, le formulaire du signalement reste monté, masqué (attribut hidden) : une saisie en cours n'est pas
// perdue. Ce conteneur n'existe que sur les pages d'un cabinet qui a activé la proposition : ailleurs, le DOM est
// celui d'avant.

import { useEffect, useState, type ReactNode } from 'react'
import { dateLongue, remplir, textesCopro } from '@/lib/coproprietaire/textes'
import type { CoproprieteQrPublique, LangueSignalementQr } from '@/lib/vitfixsignal/types'
import { TEXTES_SIGNALEMENT_QR, type InformationFormulaireQr, type TextesSignalementQr } from '@/lib/vitfixsignal/textes'
import { Bouton, Carte } from '@/components/coproprietaire-dashboard/ui'
import { EnveloppeApparenceQr } from '@/components/vitfixsignal/apparence'
import FormulaireSignalementQr, { type ConfirmationSignalementQr } from '@/components/vitfixsignal/FormulaireSignalementQr'
import { useAdresseProposeeQr, type AdresseProposeeEtat } from '@/components/vitfixsignal/useAdresseProposeeQr'
import ImageLogoCabinetQr, { BOITE_LOGO_CARTE_QR } from '@/components/vitfixsignal/ImageLogoCabinetQr'
import { ConsigneSecoursUrgenteQr } from '@/components/vitfixsignal/ConsigneSecoursQr'
import type { LogoPageQr } from '@/lib/vitfixsignal/logo'
import { quandSemblableQr } from '@/lib/vitfixsignal/semblables'
import { proposerConstatDde } from '@/lib/vitfixsignal/constat-dde/declenchement'
import type { ConstatDdePageQr } from '@/lib/vitfixsignal/constat-dde/reglage'
import { constatDdeCommence, effacerConstatDde, lireBrouillonConstatDde, purgerConstatDdePerime } from '@/lib/vitfixsignal/constat-dde/stockage'
import { annulerLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'
import {
  AnnulationLienEchoueeQr, ChargeurOutilConstatDdeQr, PropositionConstatDdeQr, RepriseConstatDdeQr,
} from '@/components/vitfixsignal/constat-dde/PropositionConstatDdeQr'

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

/** Bloc masquable autour du formulaire, seulement sur les pages où le constat est proposé ; ailleurs, rien de plus. */
function BlocMasquableQr({ actif, masque, children }: Readonly<{ actif: boolean; masque: boolean; children: ReactNode }>) {
  return actif ? <div hidden={masque}>{children}</div> : <>{children}</>
}

export interface PropsAppSignalementQr {
  jeton: string
  copropriete: CoproprieteQrPublique
  langue: LangueSignalementQr
  /** PR 3, lot 7 : information à la collecte ; absente (copropriété sans cabinet, cabinet sans politique) : rien. */
  information?: InformationFormulaireQr | null
  /** Logo du cabinet de la copropriété ; absent ou null (sans cabinet, sans logo) : page d'avant. */
  logo?: LogoPageQr | null
  /**
   * Proposition du constat amiable dégât des eaux : présente seulement si le cabinet l'a activée (page en français) ;
   * absente ou null : la page est celle d'avant.
   */
  constatDde?: ConstatDdePageQr | null
}

export default function AppSignalementQr({
  jeton, copropriete, langue, information = null, logo = null, constatDde = null,
}: Readonly<PropsAppSignalementQr>) {
  const t = textesCopro(langue)
  const tq = TEXTES_SIGNALEMENT_QR[langue]
  const [confirmation, setConfirmation] = useState<ConfirmationSignalementQr | null>(null)
  // Incrémentée à chaque nouveau signalement : le formulaire est remonté vide.
  const [cle, setCle] = useState(0)
  // Ici et non dans le formulaire : un nouveau signalement ne redemande pas la position.
  const adresse = useAdresseProposeeQr(jeton, copropriete.adresse)
  // Constat dégât des eaux : l'outil est-il ouvert ; un constat est-il resté en cours sur cet appareil.
  const [constatOuvert, setConstatOuvert] = useState(false)
  const [constatEnCours, setConstatEnCours] = useState(false)
  // Preuve du dernier signalement déposé sur cette page (constat Signal'Eau : lien de l'autre partie, devis). Gardée
  // après « Faire un autre signalement » ; l'outil l'enregistre avec le constat dès qu'il s'ouvre.
  const [preuveConstat, setPreuveConstat] = useState<string | null>(null)
  // Échéance du lien de l'autre partie que « Effacer mes réponses » (carte de reprise) n'a pas pu annuler : dite à l'écran.
  const [lienNonAnnule, setLienNonAnnule] = useState<string | null>(null)
  const constatPropose = constatDde !== null && langue === 'fr'
  // À l'ouverture de la page, dans le navigateur : les constats gardés depuis plus de 30 jours sans modification sont
  // retirés (ceux des autres QR codes aussi), même si le cabinet a désactivé la proposition depuis ; s'il reste un
  // constat commencé (origine choisie) pour ce QR code, la page propose de le reprendre — un brouillon qui ne garde que
  // la preuve de signalement n'en est pas un. Aucune autre page du site ne fait cette purge.
  useEffect(() => {
    purgerConstatDdePerime()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture du stockage de l'appareil, absent au rendu serveur
    setConstatEnCours(constatPropose && constatDdeCommence(jeton))
  }, [constatPropose, jeton])

  const enHaut = () => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }
  const recommencer = () => {
    setConfirmation(null)
    setCle((c) => c + 1)
    enHaut()
  }

  // « Effacer mes réponses » depuis la carte de reprise (arbitrage 39) : un lien de l'autre partie en cours est annulé
  // au serveur AVANT l'effacement. Un échec (réseau) n'empêche pas l'effacement ; il est dit, avec l'échéance du lien.
  // La carte ne disparaît que si l'appareil a bien tout effacé ; sinon elle reste et le dit.
  const effacerDepuisLaPage = async (): Promise<boolean> => {
    const lien = lireBrouillonConstatDde(jeton)?.lien ?? null
    const annule = lien === null || await annulerLienConstatQr(lien.id, lien.suivi)
    const complet = effacerConstatDde(jeton)
    if (complet) {
      setConstatEnCours(false)
      setLienNonAnnule(annule || lien === null ? null : lien.expireLe)
    }
    return complet
  }

  const ouvrirConstat = () => {
    setConstatOuvert(true)
    enHaut()
  }
  const outilAffiche = constatOuvert && constatDde !== null
  // Au-dessus de l'outil, le logo ne reste que si le cabinet l'a accordé (réglage distinct, daté).
  const logoAffiche = logo !== null && (!outilAffiche || constatDde.logo)

  return (
    <EnveloppeApparenceQr variante="public" id="vitfixsignal" className="flex min-h-screen flex-col bg-white text-[#333333]">
      {logo && logoAffiche && (
        <div className="border-b border-[#EFEFEF] bg-white px-4 py-3">
          <div className="mx-auto w-full max-w-2xl">
            <ImageLogoCabinetQr logo={logo} boite={BOITE_LOGO_CARTE_QR} className="block max-w-full" />
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 md:py-8">
        <h1 className="sr-only">{copropriete.nom}</h1>
        {outilAffiche && (
          <ChargeurOutilConstatDdeQr
            jeton={jeton}
            cabinetNom={constatDde.cabinetNom}
            cabinetAdresse={constatDde.cabinetAdresse}
            adresseImmeuble={copropriete.adresse}
            logoAffiche={logoAffiche}
            preuve={preuveConstat}
            habillage={{ couleurPrincipale: constatDde.couleurPrincipale, couleurAccent: constatDde.couleurAccent }}
            lienActif={constatDde.lien}
            devisActif={constatDde.devis}
            retour={confirmation ? 'confirmation' : 'signalement'}
            onRetour={() => { setConstatOuvert(false); setConstatEnCours(constatDdeCommence(jeton)); enHaut() }}
            onEfface={() => setConstatEnCours(false)}
          />
        )}
        {confirmation ? !outilAffiche && (
          <>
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
            <div className="mt-5">
              <Bouton variante="secondaire" icone="demandes" onClick={recommencer}>{tq.autreSignalement}</Bouton>
            </div>
          </Carte>
          {constatDde !== null && proposerConstatDde({ langue, lieu: confirmation.lieu ?? '', type: confirmation.type ?? '', active: true }) && (
            <PropositionConstatDdeQr cabinetNom={constatDde.cabinetNom} onPreparer={ouvrirConstat} className="mt-6" />
          )}
          </>
        ) : (
          <BlocMasquableQr actif={constatPropose} masque={outilAffiche}>
            {constatPropose && constatEnCours && (
              <RepriseConstatDdeQr
                className="mb-6"
                onReprendre={ouvrirConstat}
                onEffacer={effacerDepuisLaPage}
                lienEnCours={() => Boolean(lireBrouillonConstatDde(jeton)?.lien)}
              />
            )}
            {lienNonAnnule !== null && <AnnulationLienEchoueeQr echeance={lienNonAnnule} className="mb-6" />}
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
              onEnvoye={(c) => {
                setConfirmation(c)
                if (c.preuve) setPreuveConstat(c.preuve)
                enHaut()
              }}
            />
          </BlocMasquableQr>
        )}
      </main>

      <footer className="px-4 pb-8 text-center text-sm text-[#6B6B6B]">{tq.piedDePage}</footer>
    </EnveloppeApparenceQr>
  )
}
