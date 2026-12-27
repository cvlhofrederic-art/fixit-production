'use client'

import { useState } from 'react'
import { FolderLock, Lightbulb } from 'lucide-react'
import { toast } from 'sonner'
import { useSegurosAccueil } from '@/components/dashboard/btp/seguros/useSegurosAccueil'
import { useADesDocuments, useConformite } from '@/hooks/dashboard/useConformite'
import { demanderLiensFrais } from '@/hooks/useLiensFrais'
import { dateDeCle } from '@/lib/agenda/dates'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { cleDesDocuments } from '@/lib/conformite'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { EcranFinal, EnTeteEcran, LienEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { INSECABLE, jourMoisAnnee } from '../commun/formats'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'
import { Suppression } from '../commun/Suppression'
import { deposer, useSuivis } from './depots'
import EnvoiDuDossier from './EnvoiDuDossier'
import FenetreDocument from './FenetreDocument'
import FenetreValidite, { dateLue } from './FenetreValidite'
import IndicateursConformite from './IndicateursConformite'
import LigneDuDocument, { suiviDuFichier, verificationDuFichier, type Gestes } from './LigneDuDocument'
import { lignesDe, validiteEnMots, type LigneDocument } from './lignes'

/** Écran Conformité du design final : les documents réglementaires de la société, leur validité et le dossier à envoyer. */
export default function ConformidadeFinal(entree: Readonly<EntreeEcran>) {
  const { artisan, droits, rubrique, aller } = entree
  const isPt = useLocale() === 'pt'
  const invite = estSousCompteSociete(artisan)
  const aLesSiens = useADesDocuments(artisan)
  // Le dernier fichier retiré, la liste reste ouverte pour cette visite : de quoi en déposer un autre.
  const [enAvait, setEnAvait] = useState(aLesSiens)
  if (aLesSiens && !enAvait) setEnAvait(true)
  const montree = !invite || enAvait
  return (
    <EcranFinal>
      <EnTeteEcran
        titre={isPt ? 'Conformidade regulamentar' : 'Conformité réglementaire'} sousTitre={isPt ? 'Documentos da empresa' : "Documents de l'entreprise"}
        rubrique={rubrique} aller={aller} lectureSeule={montree && !droits.modifie('wallet')}
      />
      {/* Les documents de la société sont gardés sous la fiche du gérant : un invité ne lit que ceux qu'il a déposés ; sans eux, tout lui serait dit « manquant ». */}
      {montree ? <Documents {...entree} /> : (
        <EtatVide
          carte icone={FolderLock} titre={isPt ? 'Estes documentos estão na conta do gerente' : 'Ces documents sont dans le compte du gérant'}
          phrase={isPt ? 'Só ele os pode consultar, carregar e enviar.' : 'Lui seul peut les consulter, les déposer et les envoyer.'}
        />
      )}
      {invite && montree && (
        <p className="cap mt">
          {isPt
            ? 'Esta lista é a da sua conta. Os documentos do gerente ficam na respetiva conta.'
            : 'Cette liste est celle de votre compte. Les documents du gérant restent dans le sien.'}
        </p>
      )}
    </EcranFinal>
  )
}

function Documents({ artisan, droits, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const conformite = useConformite({ artisan, orgRole: 'pro_societe', pays: paysDeLaSociete(artisan, isPt), relire: true })
  const { docs, WALLET_DOCS: demandes, portugais, fallback, legalForm, lienDocument } = conformite
  const seguros = useSegurosAccueil(droits.ouvre('seguros'))
  const suivi = useSuivis(artisan.id)
  const lignes = lignesDe({ demandes, deposes: docs, legalForm, portugais, seguros, isPt, maintenant: new Date() })
  const adresses = lignes.flatMap(({ fichier }) => (fichier ? [fichier.url] : []))
  const verificationDe = (ligne: LigneDocument) => verificationDuFichier(suivi(ligne.id), ligne, isPt)

  const { ouverte, ouvrir, fermer } = useFenetres(lignes)
  /** Une écriture que le navigateur refuse est dite, et rien ne change. */
  const ecrire = (geste: () => void, fait: string): boolean => {
    const ecrit = ecrireOuRien([cleDesDocuments(artisan)], geste)
    if (ecrit) toast.success(fait)
    else toast.error(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
    return ecrit
  }
  const envoyer = async (id: string, fichier: File) => {
    const depot = await deposer({ ficheId: artisan.id, id, fichier, isPt })
    if (!depot) return
    toast.success(isPt ? 'Documento carregado' : 'Document déposé')
    // La date lue est proposée, jamais enregistrée sans un geste ; des statuts n'en ont pas besoin.
    const sansDuree = lignes.find((ligne) => ligne.id === id)?.sansDuree
    if (!sansDuree || dateLue(depot) || depot.ancienneDate) ouvrir('date', id)
  }
  const gestes: Gestes | undefined = droits.modifie('wallet') ? {
    deposer: (id, fichier) => { void envoyer(id, fichier) }, retirer: (id) => ouvrir('retrait', id), dater: (id) => ouvrir('date', id),
  } : undefined

  const preparerLeDossier = async (): Promise<string | undefined> => {
    try {
      const frais = await demanderLiensFrais(adresses)
      const refus = lienMort(lignes, frais, isPt)
      if (refus) return refus
      const expires = new Map(lignes.filter(({ etat }) => etat === 'expire').map((ligne) => [ligne.id, ` (${validiteEnMots(ligne, isPt).toLowerCase()})`]))
      ouvrirLaMessagerie(conformite.adresseDuDossier({
        lien: (valeur) => frais[valeur ?? ''] ?? lienDocument(valeur), note: (id) => expires.get(id),
        fin: isPt ? 'Estes links abrem durante 7 dias.' : "Ces liens s'ouvrent pendant 7 jours.",
      }))
      return undefined
    } catch (erreur) {
      console.warn('[conformité] liens du dossier indisponibles :', erreur)
      return SANS_LIENS[isPt ? 'pt' : 'fr']
    }
  }

  const france = isPt ? 'França' : 'France'
  return (
    <>
      <IndicateursConformite lignes={lignes} verifies={lignes.filter((ligne) => verificationDe(ligne)?.verdict === 'verifie').length} />
      {fallback && <MetierInconnu aller={aller} profil={droits.ouvre('settings')} />}
      <Carte titre={`${isPt ? 'Documentos' : 'Documents'} · ${portugais ? 'Portugal' : france}`} fort className="tcard">
        <div className="cf-list">
          {lignes.map((ligne) => <LigneDuDocument key={ligne.id} ligne={ligne} suivi={suivi(ligne.id)} voir={(id) => ouvrir('voir', id)} gestes={gestes} />)}
        </div>
      </Carte>
      <EnvoiDuDossier nombre={adresses.length} adresse={conformite.sendEmail} setAdresse={conformite.setSendEmail} preparer={preparerLeDossier} lectureSeule={!gestes} />
      {ouverte?.genre === 'voir' && (
        <FenetreDocument ligne={ouverte.ligne} lien={lienDocument(ouverte.ligne.fichier?.url)} verification={verificationDe(ouverte.ligne)} fermer={fermer} />
      )}
      {ouverte?.genre === 'date' && (
        <FenetreValidite
          key={ouverte.ligne.id} ligne={ouverte.ligne} suivi={suiviDuFichier(suivi(ouverte.ligne.id), ouverte.ligne)} fermer={fermer}
          enregistrer={(date) => ecrire(() => { void conformite.dater(ouverte.ligne.id, date) }, dateDite(date, isPt))}
        />
      )}
      {ouverte?.genre === 'retrait' && (
        <Retrait
          ligne={ouverte.ligne} fermer={fermer}
          retirer={() => ecrire(() => { void conformite.retirer(ouverte.ligne.id) }, isPt ? 'Documento retirado da lista' : 'Document retiré de la liste')}
        />
      )}
    </>
  )
}

type Genre = 'voir' | 'date' | 'retrait'

/** Fenêtres à montrer, l'une après l'autre : deux dépôts finis en même temps demandent chacun leur date. */
function useFenetres(lignes: readonly LigneDocument[]) {
  const [demandees, setDemandees] = useState<ReadonlyArray<{ genre: Genre; id: string }>>([])
  // Un document retiré depuis un autre onglet n'a plus rien à montrer.
  const [ouverte] = demandees.flatMap(({ genre, id }) => {
    const ligne = lignes.find((une) => une.id === id)
    return ligne && (genre === 'date' || ligne.fichier) ? [{ genre, ligne }] : []
  })
  // Déjà ouverte ou déjà demandée : la même fenêtre ne revient pas une seconde fois après « Annuler ».
  const ouvrir = (genre: Genre, id: string) => setDemandees((avant) => (
    avant.some((une) => une.genre === genre && une.id === id) ? avant : [...avant, { genre, id }]))
  const fermer = () => setDemandees((avant) => {
    const rang = avant.findIndex(({ genre, id }) => genre === ouverte?.genre && id === ouverte.ligne.id)
    return avant.slice(rang + 1)
  })
  return { ouverte, ouvrir, fermer }
}

function dateDite(date: string, isPt: boolean): string {
  if (!date) return isPt ? 'Data de validade retirada' : 'Date de validité retirée'
  return `${isPt ? 'Validade registada:' : 'Validité enregistrée :'} ${jourMoisAnnee(dateDeCle(date))}`
}

const SANS_LIENS = {
  pt: 'Não foi possível preparar os links dos documentos. Tente novamente.',
  fr: "Les liens des documents n'ont pas pu être préparés. Réessayez.",
} as const

/** Pourquoi l'e-mail ne peut pas partir : un lien signé au dépôt ne s'ouvre plus après 7 jours, et le serveur n'en a pas rendu d'autre. */
function lienMort(lignes: readonly LigneDocument[], frais: Readonly<Record<string, string>>, isPt: boolean): string | undefined {
  const signes = lignes.filter(({ fichier }) => fichier?.url.includes('/object/sign/'))
  const morts = signes.filter(({ fichier }) => !frais[fichier?.url ?? ''])
  if (morts.length === 0) return undefined
  if (morts.length === signes.length) return SANS_LIENS[isPt ? 'pt' : 'fr']
  const [{ nom }] = morts
  return isPt
    ? `O link de «${nom}» já não abre: carregue de novo este documento, ou retire-o da lista.`
    : `Le lien de ${guillemets(nom)} ne s'ouvre plus : déposez de nouveau ce document, ou retirez-le de la liste.`
}

/** Un lien, pas `window.open` : la demande des liens frais a fini après le clic, le navigateur y verrait une fenêtre imposée. */
function ouvrirLaMessagerie(adresse: string): void {
  const lien = document.createElement('a')
  lien.href = adresse
  lien.click()
}

/** Une société française sans métier reconnu ne voit que les documents communs à toutes. */
function MetierInconnu({ aller, profil }: Readonly<{ aller: EntreeEcran['aller']; profil: boolean }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="interno">
      <Lightbulb className="i" aria-hidden="true" />
      <span>
        {isPt ? 'Complete o seu perfil para ver os documentos necessários para a sua profissão.' : 'Complétez votre profil pour voir les documents requis pour votre métier.'}
        {profil && <> <LienEcran className="link" vers="settings" aller={aller}>{isPt ? 'O meu perfil' : 'Mon profil'}</LienEcran></>}
      </span>
    </div>
  )
}

const guillemets = (mot: string) => `«${INSECABLE}${mot}${INSECABLE}»`

/** Le fichier déposé reste gardé par le serveur : la fenêtre ne promet pas de l'effacer. */
function Retrait({ ligne: { id, nom, fichier, horsListe }, retirer, fermer }: Readonly<{ ligne: LigneDocument; retirer: () => boolean; fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  const nomDuFichier = fichier?.nom || (isPt ? 'o ficheiro' : 'le fichier')
  const supprimer = () => {
    const retire = retirer()
    // Le bouton de la ligne part avec le document : le clavier passe à celui qui en dépose un autre, ou à la ligne d'avant.
    const reste = horsListe ? '.cf-r:last-child' : `[data-document="${CSS.escape(id)}"]`
    if (retire) requestAnimationFrame(() => document.querySelector<HTMLElement>(`${reste} .cf-a button`)?.focus({ preventScroll: true }))
    return Promise.resolve(retire)
  }
  const passe = isPt ? ' O documento passa a «Em falta».' : ` Le document passe à ${guillemets('Manquant')}.`
  const suite = horsListe ? '' : passe
  return (
    <Suppression
      ecran={isPt ? 'Conformidade' : 'Conformité'} titre={isPt ? 'Retirar da lista' : 'Retirer de la liste'} action={isPt ? 'Retirar' : 'Retirer'} avecAnnuler
      supprimer={supprimer} fermer={fermer}
    >
      {isPt
        ? `Retirar «${nomDuFichier}» de «${nom}»?${suite} O ficheiro continua guardado no servidor.`
        : `Retirer ${guillemets(nomDuFichier)} de ${guillemets(nom)}${INSECABLE}?${suite} Le fichier reste gardé sur le serveur.`}
    </Suppression>
  )
}
