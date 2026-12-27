'use client'

import { useId, useMemo, useState, type CSSProperties } from 'react'
import { CalendarDays, Euro, HardHat, NotebookPen, Receipt, Store, UserRound, Wallet } from 'lucide-react'
import type { MoisContas } from '@/components/dashboard/btp/contas/api-contas'
import type { TextesContas } from '@/components/dashboard/btp/contas/textes'
import { useSaisieConta, type OptionNommee, type SaisieDeConta } from '@/hooks/dashboard/useSaisieConta'
import { CATEGORIES_CONTA, dateDuJour, LIBELLES_PAYEUR_CONTA, PAYEURS_CONTA, type CategorieConta, type ContaEcran, type FichierContaEcran } from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ, Interrupteur } from '../commun/Champ'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, apostropheDroite, grouperMilliers, INSECABLE } from '../commun/formats'
import { gardeDuBrouillon, nouvelleFenetre } from './brouillons'
import { creationSure } from './creationSure'
import { JustificatifsDeLaSaisie } from './JustificatifsDeLaSaisie'
import { useRefus, type Refus } from './saisie'
import { motsDesContas, nomDeLaCategorie, TUILES } from './textes'

interface FenetreContaProps {
  /** Compte connecté : à lui la saisie gardée. */
  compte: string
  /** Absente : nouvelle dépense. */
  conta: ContaEcran | null
  /** Dépenses affichées derrière la fenêtre. */
  contas: readonly ContaEcran[]
  mois: MoisContas
  gestion: boolean
  chantiers: readonly OptionNommee[]
  dateParDefaut: string
  pays: Country
  voir: (conta: ContaEcran, fichier: FichierContaEcran) => void
  fermer: () => void
  enregistree: (conta: ContaEcran, nonEnvoyes: readonly File[]) => void
  /** Refus du serveur, déjà dit à l'écran. */
  refusee: (code: string) => void
  fichiersChanges: (id: string, fichiers: FichierContaEcran[]) => void
}

/** Rappel d'une catégorie : le repas et le trajet de chaque jour se règlent dans la fiche de la personne, pas ici. */
const AIDES: Partial<Record<CategorieConta, 'aideRepas' | 'aideTransport'>> = { repas: 'aideRepas', transport: 'aideTransport' }

/** Nouvelle dépense, ou fiche d'une dépense enregistrée : les justificatifs d'abord, comme sur le chantier. */
export function FenetreConta({
  compte, conta, contas, mois, gestion, chantiers, dateParDefaut, pays, voir, fermer, enregistree, refusee, fichiersChanges,
}: Readonly<FenetreContaProps>) {
  const isPt = useLocale() === 'pt'
  const T = motsDesContas(isPt, pays)
  const [fenetre] = useState(() => nouvelleFenetre(compte, conta))
  const garde = useMemo(() => gardeDuBrouillon(compte, conta, dateParDefaut, fenetre), [compte, conta, dateParDefaut, fenetre])
  const saisie = useSaisieConta({
    isPt, pays, conta, gestion, membres: mois.membres ?? [], chantiers, dateParDefaut, garde, creer: creationSure(compte, contas, fenetre.origine),
    onEnregistree: enregistree, onRefus: refusee, onFichiersChanges: fichiersChanges,
  })
  const { refus, verifier } = useRefus(saisie.champs, T, isPt)
  const quitter = async () => {
    // Pendant un envoi, la fenêtre reste ; une photo en cours de réduction finit d'abord : elle serait perdue.
    if (saisie.envoi) return
    if (saisie.enPreparation) await saisie.photosPretes()
    fermer()
  }
  const blocs = { saisie, T, isPt }
  const employe = (
    <Liste
      libelle={T.employe} icone={UserRound} couleur="v" valeur={saisie.champs.membreId} choisir={(membreId) => saisie.changer({ membreId })}
      aucun={T.moiMeme} options={saisie.optionsMembres} disabled={saisie.fige}
    />
  )
  const chantier = (
    <Liste
      libelle={T.chantier} icone={HardHat} couleur="y" valeur={saisie.champs.chantierId} choisir={(chantierId) => saisie.changer({ chantierId })}
      aucun={T.sansChantier} options={saisie.optionsChantiers.map((option) => (option.nom === ABSENT ? { ...option, nom: isPt ? 'Obra eliminada' : 'Chantier supprimé' } : option))}
    />
  )
  const fournisseur = (
    <Champ
      libelle={T.fournisseur} icone={Store} couleur="p" placeholder={T.fournisseurExemple} maxLength={120} autoComplete="off" value={saisie.champs.fournisseur}
      onChange={(e) => saisie.changer({ fournisseur: e.target.value })}
    />
  )
  return (
    <Fenetre
      large gardeAuVoile avecAnnuler icone={Receipt} couleur="y" ecran={T.titre} titre={conta ? T.titreModifier : T.titreNouvelle}
      action={saisie.envoi ? T.enregistrement : T.enregistrer} pret={!saisie.envoi} erreur={refus?.message}
      fermer={() => { void quitter() }} valider={async () => { if (verifier()) await saisie.envoyer() }}
    >
      <JustificatifsDeLaSaisie {...blocs} conta={conta} voir={voir} />
      <ChoixDeLaCategorie {...blocs} />
      <MontantEtDate {...blocs} refus={refus} />
      <ChoixDuPayeur {...blocs} />
      <FactureDeLaSociete saisie={saisie} T={T} nif={mois.nifSociete ?? null} />
      {gestion ? <><div className="duo2">{employe}{chantier}</div>{fournisseur}</> : <div className="duo2">{chantier}{fournisseur}</div>}
      <Champ
        genre="texte" libelle={T.description} icone={NotebookPen} couleur="a" rows={2} maxLength={500} value={saisie.champs.description}
        onChange={(e) => saisie.changer({ description: e.target.value })}
      />
    </Fenetre>
  )
}

interface BlocProps {
  saisie: SaisieDeConta
  T: TextesContas
  isPt: boolean
}

/** La feuille écrit en capitales tout libellé d'une fenêtre ; ici, ce sont des réponses. */
const ETIQUETTE: CSSProperties = { textTransform: 'none', letterSpacing: 0 }

/** Le mot en noir : dans sa teinte, sur fond teinté, il se lirait mal au soleil. L'icône garde la couleur. */
const LISIBLE: CSSProperties = { color: 'var(--ink)' }

/** Dix étiquettes à toucher : elles tiennent d'un coup d'œil sur un téléphone, au lieu d'une liste à faire défiler. */
function ChoixDeLaCategorie({ saisie: { champs, changer }, T, isPt }: Readonly<BlocProps>) {
  const id = useId()
  const aide = AIDES[champs.categorie]
  return (
    <div className="fld" role="radiogroup" aria-labelledby={id} aria-describedby={aide ? `${id}-aide` : undefined}>
      <span className="lbl" id={id}>{T.categorie}</span>
      <div className="chips">
        {CATEGORIES_CONTA.map((categorie) => {
          const { icone: Icone, teinte } = TUILES[categorie]
          return (
            <label key={categorie} className={`chip tom tom-${teinte} hr-lote`} style={ETIQUETTE}>
              <input type="radio" name={id} value={categorie} checked={categorie === champs.categorie} onChange={() => changer({ categorie })} />
              <Icone className="i" aria-hidden="true" /><span><b style={LISIBLE}>{nomDeLaCategorie(categorie, isPt)}</b></span>
            </label>
          )
        })}
      </div>
      {aide && <small className="cap" id={`${id}-aide`}>{T[aide]}</small>}
    </div>
  )
}

const PAYEURS = { societe: { icone: Wallet, teinte: 'g' }, employe: { icone: UserRound, teinte: 'v' } } as const

function ChoixDuPayeur({ saisie: { champs, changer, fige }, T, isPt }: Readonly<BlocProps>) {
  const id = useId()
  return (
    <div className="fld" role="radiogroup" aria-labelledby={id}>
      <span className="lbl" id={id}>{T.payePar}</span>
      <div className="ck-l at-ck">
        {PAYEURS_CONTA.map((payeur) => (
          <label className="ck-c" key={payeur}>
            <input type="radio" name={id} value={payeur} checked={payeur === champs.payePar} disabled={fige} onChange={() => changer({ payePar: payeur })} />
            <Tuile {...PAYEURS[payeur]} /><span><b>{apostropheDroite(LIBELLES_PAYEUR_CONTA[payeur][isPt ? 'pt' : 'fr'])}</b></span>
          </label>
        ))}
      </div>
    </div>
  )
}

function MontantEtDate({ saisie: { champs, changer, fige }, T, refus }: Readonly<BlocProps & { refus: Refus | null }>) {
  return (
    <>
      <div className="duo2">
        {/* Champ de texte : un champ de nombre refuse la virgule sur un téléphone réglé en anglais. */}
        <Champ
          libelle={T.valeur} icone={Euro} couleur="g" inputMode="decimal" autoComplete="off" placeholder="0,00" required disabled={fige}
          enErreur={refus?.champ === 'valeur'} value={champs.valeur} onChange={(e) => changer({ valeur: e.target.value })}
        />
        <Champ
          libelle={T.date} icone={CalendarDays} couleur="b" type="date" max={dateDuJour()} required disabled={fige}
          enErreur={refus?.champ === 'date'} value={champs.date} onChange={(e) => changer({ date: e.target.value })}
        />
      </div>
      {fige && <p className="cap">{T.rembourseFige}</p>}
    </>
  )
}

/** « 501 234 567 » : lu d'un coup d'œil à la caisse. */
const nifLisible = (nif: string): string => (/^\d+$/.test(nif) ? grouperMilliers(nif, INSECABLE) : nif)

/** Si la facture porte le nom ou le NIF de la société : sans lui, la taxe ne se récupère pas. */
function FactureDeLaSociete({ saisie: { champs, changer }, T, nif }: Readonly<Omit<BlocProps, 'isPt'> & { nif: string | null }>) {
  return (
    <div className="fld">
      <Interrupteur
        libelle={T.nifEmpresa} aide={nif ? T.nifAPresenter(nifLisible(nif)) : undefined} checked={champs.nifEmpresa}
        onChange={(e) => changer({ nifEmpresa: e.target.checked })}
      />
      {!champs.nifEmpresa && <small className="cap" role="status">{T.aideSansNif}</small>}
    </div>
  )
}

interface ListeProps {
  libelle: string
  icone: typeof HardHat
  couleur: TeinteTuile
  valeur: string
  choisir: (id: string) => void
  /** Première ligne : ne rien choisir est une réponse. */
  aucun: string
  options: readonly OptionNommee[]
  disabled?: boolean
}

function Liste({ libelle, icone, couleur, valeur, choisir, aucun, options, disabled }: Readonly<ListeProps>) {
  return (
    <Champ genre="liste" libelle={libelle} icone={icone} couleur={couleur} disabled={disabled} value={valeur} onChange={(e) => choisir(e.target.value)}>
      <option value="">{aucun}</option>
      {options.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
    </Champ>
  )
}
