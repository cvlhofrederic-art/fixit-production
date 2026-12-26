'use client'

import { useState } from 'react'
import { Calendar, ReceiptText } from 'lucide-react'
import { usePaiementFacture, type PaiementSaisi } from '@/hooks/dashboard/usePaiementFacture'
import { dateDeCle } from '@/lib/agenda/dates'
import type { Facture, FactureSuivie } from '@/lib/btp/factures'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { acomptesDeLaFacture, clePaiement, estPayee } from '@/lib/documents/paiement-facture'
import { useTranslation } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { classes, couperUnMotLong } from '../commun/classes'
import { Fenetre } from '../commun/Fenetre'
import { apostropheDroite, euros, jourMois } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { GENRES, nomDe, rangDeLAcompte, taxesComprises } from './libelles'
import { montantTtc } from './ListeDesFactures'

interface FenetrePaiementProps {
  facture: FactureSuivie
  /** Toutes les factures de la société : les acomptes de celle-ci en font partie. */
  factures: Facture[]
  /** Rend vrai si tout est enregistré ; sinon la raison est déjà affichée. */
  enregistrer: (paiements: PaiementSaisi<Facture>[]) => Promise<boolean>
  fermer: () => void
}

/**
 * « Payée » : quels acomptes, ou la facture entière, et quel jour. Sur une facture déjà payée ou un acompte, « Date du
 * paiement » : le jour seul. Les règles sont celles de l'écran actuel (usePaiementFacture).
 */
export function FenetrePaiement({ facture: { doc, client, etat }, factures, enregistrer, fermer }: Readonly<FenetrePaiementProps>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const aujourdhui = dateDuJourLocale()
  const acomptes = acomptesDeLaFacture(doc, factures)
  const saisie = usePaiementFacture({ facture: doc, acomptes, aujourdHui: aujourdhui, enregistrerPaiements: enregistrer })
  const [essaye, setEssaye] = useState(false)
  const refus = refusDe(saisie, acomptes, isPt)

  const valider = async () => {
    setEssaye(refus !== undefined)
    if (refus !== undefined) return
    // Rien de changé : rien à envoyer.
    if (saisie.paiements === null || await enregistrer(saisie.paiements)) fermer()
  }

  const dejaPayee = etat === 'payee'
  const parAcomptes = !saisie.dateSeule && acomptes.length > 0
  const montant = taxesComprises(euros(montantTtc(doc)), isPt)
  const titre = dejaPayee ? mots(isPt, 'Date du paiement', 'Data do pagamento') : mots(isPt, 'Payée', 'Paga')
  return (
    <Fenetre
      icone={ReceiptText} couleur="g" ecran={mots(isPt, 'Factures', 'Faturas')} titre={<>{titre} · <span className="nb">{doc.docNumber}</span></>}
      action={mots(isPt, 'Enregistrer', 'Guardar')} avecAnnuler erreur={essaye ? refus : undefined} fermer={fermer} valider={valider}
    >
      {!dejaPayee && (
        <div className="jn-cx">
          <Avatar nom={client} className="mg-av" />
          <span className="c2"><b style={couperUnMotLong(client)}>{client}</b></span>
          <span className="jn-v">{parAcomptes ? `${mots(isPt, 'facture de', 'fatura de')} ${montant}` : montant}</span>
        </div>
      )}
      {parAcomptes && (
        <Onglets
          classe="fp-tabs" libelle={t('proDash.factures.paiement.question')} actif={saisie.onglet} onChoisir={(onglet) => { setEssaye(false); saisie.setOnglet(onglet) }}
          choix={[{ id: 'acomptes', libelle: mots(isPt, 'Acomptes', 'Adiantamentos') }, { id: 'finale', libelle: mots(isPt, 'Facture finale', 'Fatura final') }]}
        />
      )}
      {saisie.ecranFinal
        ? <JourDuPaiement saisie={saisie} numero={doc.docNumber} aujourdhui={aujourdhui} finale={parAcomptes} dejaPayee={dejaPayee} enErreur={essaye && refus !== undefined} />
        : <AcomptesPayes saisie={saisie} acomptes={acomptes} numero={doc.docNumber} aujourdhui={aujourdhui} signaler={essaye} />}
    </Fenetre>
  )
}

const mots = (isPt: boolean, fr: string, pt: string): string => (isPt ? pt : fr)

type Saisie = ReturnType<typeof usePaiementFacture<Facture>>

/** Acompte coché sans jour, ou avec un jour impossible ; celui d'un acompte déjà payé peut être effacé, il garde alors le sien. */
const jourRefuse = (acompte: Facture, { jours, valide }: Saisie): boolean => {
  const jour = jours[clePaiement(acompte)]
  return jour !== undefined && !(jour === '' && estPayee(acompte)) && !valide(jour)
}

/** Ce qui empêche d'enregistrer, dit au clic : le bouton n'est pas grisé. */
function refusDe(saisie: Saisie, acomptes: readonly Facture[], isPt: boolean): string | undefined {
  if (saisie.ecranFinal) {
    return saisie.valide(saisie.jourFinal) ? undefined
      : mots(isPt, 'Indiquez une date de paiement qui ne soit pas dans le futur.', 'Indique uma data de pagamento que não seja futura.')
  }
  const refuse = acomptes.find((acompte) => jourRefuse(acompte, saisie))
  if (refuse) {
    return isPt ? `Indique uma data de pagamento válida para ${refuse.docNumber} (nunca futura).`
      : `Indiquez une date de paiement valide pour ${refuse.docNumber} (jamais dans le futur).`
  }
  return saisie.paiements === null ? mots(isPt, 'Cochez au moins un acompte payé.', 'Marque pelo menos um adiantamento pago.') : undefined
}

interface JourDuPaiementProps {
  saisie: Saisie
  numero: string
  aujourdhui: string
  /** La facture a des acomptes : l'autre onglet les montre. */
  finale: boolean
  dejaPayee: boolean
  enErreur: boolean
}

function JourDuPaiement({ saisie, numero, aujourdhui, finale, dejaPayee, enErreur }: Readonly<JourDuPaiementProps>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const aides = [
    finale && (isPt ? `Só a data: a fatura ${numero} passa a «Paga».` : `Seulement la date : la facture ${numero} passe à « Payée ».`),
    dejaPayee && mots(isPt, "La date ne peut pas être postérieure à aujourd'hui.", 'A data não pode ser posterior a hoje.'),
    // Jour inconnu, ou celui du dernier acompte : le logiciel dit d'où il vient.
    (saisie.aide === 'aideDateInconnue' || saisie.aide === 'aideDateSolde') && apostropheDroite(t(`proDash.factures.paiement.${saisie.aide}`)),
  ].filter((aide): aide is string => typeof aide === 'string')
  const contenu = (
    <>
      <Champ
        libelle={finale ? mots(isPt, 'Facture finale payée le', 'Fatura final paga em') : mots(isPt, 'Payée le', 'Paga em')} icone={Calendar} couleur="b" type="date"
        required max={aujourdhui} value={saisie.jourFinal} enErreur={enErreur} onChange={(e) => saisie.setJourFinal(e.target.value)}
      />
      {aides.map((aide) => <p className="cap" key={aide}>{aide}</p>)}
    </>
  )
  // Sous des onglets, le contenu de l'onglet est un seul bloc.
  return finale ? <div>{contenu}</div> : contenu
}

/** Texte d'une case à cocher : ce qu'elle choisit, et une précision dessous. */
const Choix = ({ nom, detail }: Readonly<{ nom: string; detail: string }>) => <span><b>{nom}</b><small>{detail}</small></span>

/** Contour qu'un navigateur donne à un champ sans style : la maquette s'en sert, le logiciel l'enlève à tous les champs. */
const CONTOUR_DU_NAVIGATEUR = { border: '2px inset #767676', paddingBlock: 1 } as const

interface AcomptesPayesProps {
  saisie: Saisie
  acomptes: readonly Facture[]
  numero: string
  aujourdhui: string
  signaler: boolean
}

/** Un acompte par ligne, coché s'il est payé, avec son jour. Payé, il ne se décoche plus : seul son jour se corrige. */
function AcomptesPayes({ saisie, acomptes, numero, aujourdhui, signaler }: Readonly<AcomptesPayesProps>) {
  const isPt = useTranslation().locale === 'pt'
  const { jours, setJours, jourSolde, solder, setSolder } = saisie
  const basculer = (cle: string) => setJours((avant) => {
    const { [cle]: jour, ...autres } = avant
    return jour === undefined ? { ...avant, [cle]: aujourdhui } : autres
  })
  return (
    <div>
      <div className="fp-ls">
        {acomptes.map((acompte) => {
          const cle = clePaiement(acompte)
          const jour = jours[cle]
          const rang = [nomDe(GENRES.acompte, isPt), rangDeLAcompte(acompte, isPt)].filter(Boolean).join(' ')
          return (
            <div className={classes('fp-l', jour !== undefined && 'on')} key={cle}>
              <label className="ck-c">
                <input type="checkbox" checked={jour !== undefined} disabled={estPayee(acompte)} onChange={() => basculer(cle)} />
                <Choix nom={acompte.docNumber} detail={`${rang} · ${taxesComprises(euros(montantTtc(acompte)), isPt)}`} />
              </label>
              <input
                type="date" max={aujourdhui} value={jour ?? ''} hidden={jour === undefined} style={CONTOUR_DU_NAVIGATEUR} aria-invalid={(signaler && jourRefuse(acompte, saisie)) || undefined}
                aria-label={`${isPt ? 'Data do pagamento de' : 'Date du paiement de'} ${acompte.docNumber}`}
                onChange={(e) => { const nouveau = e.target.value; setJours((avant) => ({ ...avant, [cle]: nouveau })) }}
              />
            </div>
          )
        })}
      </div>
      {jourSolde !== null && (
        <label className="ck-c fp-tb">
          <input type="checkbox" checked={solder} onChange={(e) => setSolder(e.target.checked)} />
          <Choix
            nom={`${mots(isPt, 'La marquer aussi payée, le jour du dernier acompte', 'Marcá-la paga também, no dia do último adiantamento')} (${jourMois(dateDeCle(jourSolde))})`}
            detail={isPt ? `A fatura ${numero} passa a «Paga».` : `La facture ${numero} passe à « Payée ».`}
          />
        </label>
      )}
    </div>
  )
}
