'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, HandCoins, Plus, Receipt, Table2 } from 'lucide-react'
import { toast } from 'sonner'
import { ouvrirFichier, telechargerCsv, telechargementsDisponibles } from '@/components/dashboard/btp/contas/api-contas'
import { messageContas, type TextesContas } from '@/components/dashboard/btp/contas/textes'
import { useContas, type SuiviDesContas } from '@/hooks/dashboard/useContas'
import { dateDuJour, dateParDefautConta, moisDe, moisVoisin, type ContaEcran, type FichierContaEcran } from '@/lib/btp/contas'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils } from '../commun/BarreOutils'
import { COUPER } from '../commun/classes'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { Fenetre } from '../commun/Fenetre'
import { moisEtAnnee } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import { Suppression } from '../commun/Suppression'
import { useEnvois } from '../commun/useEnvois'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { garderLesJustificatifs } from './brouillons'
import { noterCellesVues } from './creationSure'
import { FenetreConta } from './FenetreConta'
import { chercher, choixPossibles, lignesDe } from './filtres'
import { DepensesParMois, RepartitionDuMois } from './GraphiquesContas'
import { IndicateursContas } from './IndicateursContas'
import { ListeDesContas, type GestesDeConta } from './ListeDesContas'
import { OutilsDesContas } from './OutilsDesContas'
import { depensesEnMots, motsDesContas } from './textes'

/** Fenêtre ouverte, une à la fois. `conta` absente : nouvelle dépense. */
type Ouverte = { genre: 'fiche'; conta: ContaEcran | null } | { genre: 'retrait' | 'sansJustificatif'; conta: ContaEcran }

/** Écran Notes de frais du design final : les dépenses de l'équipe, mois par mois, avec leurs justificatifs. */
export default function ContasFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const T = motsDesContas(isPt, pays)
  const societe = artisan.user_id ?? artisan.id
  // À qui sont les saisies gardées : chez un salarié invité, `user_id` est le compte de sa société.
  const compte = estSousCompteSociete(artisan) ? artisan.id : societe
  const suivi = useContas({ userId: artisan.id, authUserId: societe, pays, isPt })
  const { mois, donnees, erreur, contas, relireLesTotaux } = suivi
  // Avant la réponse du serveur, le droit du compte : le titre et les colonnes ne changent pas sous les yeux.
  const gestion = donnees ? suivi.gestion : droits.modifie('contas')
  const [ouverte, setOuverte] = useState<Ouverte | null>(null)
  const [frappe, setFrappe] = useState('')
  const { enCours, envoyer } = useEnvois()
  const patienceEpuisee = usePatienceEpuisee()
  const pret = useUneFoisVrai(patienceEpuisee || donnees !== null || erreur !== null)
  // Sans fenêtre par-dessus, la liste se lit : une dépense dont la réponse s'était perdue y est peut-être.
  useEffect(() => { if (donnees && !ouverte && noterCellesVues(compte, mois, contas)) relireLesTotaux() }, [compte, mois, donnees, contas, ouverte, relireLesTotaux])

  const changerMois = (nouveau: string) => {
    setFrappe('')
    suivi.changerMois(nouveau)
  }
  const fermer = () => setOuverte(null)
  const modifier = (conta: ContaEcran) => setOuverte({ genre: 'fiche', conta })
  const voir = (conta: ContaEcran, fichier: FichierContaEcran) => void envoyer(fichier.id, async () => {
    const reponse = await ouvrirFichier(conta.id, fichier.id)
    if (!reponse.ok) toast.error(messageContas(reponse.code, isPt))
  })
  const rembourser = async (conta: ContaEcran, rembourse: boolean) => (await envoyer(conta.id, () => suivi.rembourser(conta, rembourse))) === true
  const gestes: GestesDeConta = {
    enCours, modifier, voir,
    // Pas pendant que son remboursement part : la question porterait sur une dépense qui change.
    supprimer: (conta) => { if (!enCours.has(conta.id)) setOuverte({ genre: 'retrait', conta }) },
    rembourser: (conta, rembourse) => {
      if (rembourse && conta.fichiers.length === 0) setOuverte({ genre: 'sansJustificatif', conta })
      else void rembourser(conta, rembourse)
    },
  }
  const enregistree = (conta: ContaEcran, nonEnvoyes: readonly File[]) => {
    if (moisDe(conta.date) !== mois) setFrappe('')
    suivi.enregistree(conta)
    if (nonEnvoyes.length === 0) { fermer(); return }
    // La dépense existe, des justificatifs ont été refusés : sa fiche s'ouvre avec eux, prêts à repartir. Déjà ouverte, elle les tient.
    if (!ouverte?.conta) garderLesJustificatifs(compte, conta, nonEnvoyes)
    modifier(conta)
  }

  const annee = Number(mois.slice(0, 4))
  const rang = Number(mois.slice(5)) - 1
  const moisCourant = moisDe(dateDuJour())
  const nonActive = erreur === 'migration_requise'
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={T.titre} sousTitre={gestion ? T.sousTitreGestion : T.sousTitreEmploye} rubrique={rubrique} aller={aller}
        actions={!nonActive && (
          <>
            {gestion && contas.length > 0 && telechargementsDisponibles() && <Exports suivi={suivi} pays={pays} T={T} isPt={isPt} />}
            <button type="button" className="btn btn-y" disabled={!donnees} style={!donnees && erreur !== null ? ETEINT : undefined} onClick={() => setOuverte({ genre: 'fiche', conta: null })}>
              <Plus className="i" aria-hidden="true" />{T.nouvelle}
            </button>
          </>
        )}
      />
      {nonActive ? <div className="card"><p className="vazio" role="status">{T.indisponible}</p></div> : (
        <>
          <ChoixDuMois mois={mois} moisCourant={moisCourant} changer={changerMois} T={T} isPt={isPt} />
          <IndicateursContas
            contas={contasOuManque(suivi)} annee={annee} mois={rang} totaux={suivi.annee.nonLue ? null : suivi.annee.totaux} gestion={gestion} pays={pays} modifier={modifier}
          />
          {anneeMontree(suivi) && (
            <DepensesParMois
              annee={annee} mois={rang} dernier={mois.slice(0, 4) === moisCourant.slice(0, 4) ? Number(moisCourant.slice(5)) - 1 : 11}
              totaux={suivi.annee.totaux} nonLue={suivi.annee.nonLue} relire={() => { void suivi.annee.relire() }}
              ouvrirMois={(choisi) => changerMois(`${annee}-${String(choisi + 1).padStart(2, '0')}`)}
            />
          )}
          <DepensesDuMois suivi={suivi} gestion={gestion} pays={pays} gestes={gestes} frappe={frappe} setFrappe={setFrappe} />
        </>
      )}
      <FenetreOuverte ouverte={ouverte} contas={contas} fermer={fermer} T={T} supprimer={suivi.supprimer} rembourser={rembourser}>
        {(conta) => donnees && (
          <FenetreConta
            key={conta?.id ?? 'nouvelle'} compte={compte} conta={conta} contas={contas} mois={donnees} gestion={gestion} chantiers={suivi.chantiers}
            dateParDefaut={dateParDefautConta(mois)} pays={pays} voir={voir} fermer={fermer} enregistree={enregistree}
            refusee={(code) => { if (suivi.relireSiChangee(code)) fermer() }} fichiersChanges={suivi.fichiersChanges}
          />
        )}
      </FenetreOuverte>
    </EcranFinal>
  )
}

/** Dépenses du mois ; à la place, pourquoi ses totaux seraient faux, ou `null` pendant la lecture. */
function contasOuManque({ donnees, erreur, contas }: SuiviDesContas): readonly ContaEcran[] | Manque | null {
  if (erreur !== null) return erreur === 'acces_refuse' ? 'ferme' : 'non lue'
  if (!donnees) return null
  return donnees.plafondAtteint ? 'incomplète' : contas
}

/** Une année entière sans dépense n'a pas de graphique. */
const anneeMontree = ({ annee: { totaux, nonLue } }: SuiviDesContas): boolean => nonLue || !totaux || totaux.some((total) => total > 0)

interface ChoixDuMoisProps {
  mois: string
  moisCourant: string
  changer: (mois: string) => void
  T: TextesContas
  isPt: boolean
}

/** Un bouton éteint se voit, comme les actions éteintes d'un tableau : la feuille lui laisse sa couleur et la main du pointeur. */
const ETEINT = { opacity: 0.4, cursor: 'default' }

/** Les deux flèches de l'Agenda : aucun mois à venir, une dépense ne se date pas d'avance. */
function ChoixDuMois({ mois, moisCourant, changer, T, isPt }: Readonly<ChoixDuMoisProps>) {
  const nom = moisEtAnnee(new Date(Number(mois.slice(0, 4)), Number(mois.slice(5)) - 1, 1), isPt)
  return (
    <BarreOutils>
      <h2 className="card-t strong" aria-live="polite">{nom}</h2>
      <div className="cal-nav">
        <button type="button" className="icon-btn sm" aria-label={T.moisPrecedent} title={T.moisPrecedent} onClick={() => changer(moisVoisin(mois, -1))}><ChevronLeft className="i" aria-hidden="true" /></button>
        <button type="button" className="icon-btn sm" aria-label={T.moisSuivant} title={T.moisSuivant} disabled={mois >= moisCourant} style={mois >= moisCourant ? ETEINT : undefined} onClick={() => changer(moisVoisin(mois, 1))}><ChevronRight className="i" aria-hidden="true" /></button>
      </div>
    </BarreOutils>
  )
}

/** Le tableau du mois pour le comptable, seul ou avec tous ses justificatifs. */
function Exports({ suivi: { contas, mois, archiver, progression }, pays, T, isPt }: Readonly<{ suivi: SuiviDesContas; pays: Country; T: TextesContas; isPt: boolean }>) {
  return (
    <>
      <button type="button" className="btn" onClick={() => telechargerCsv(contas, mois, isPt, pays)}><Table2 className="i" aria-hidden="true" />{T.exportCsv}</button>
      <button type="button" className="btn" disabled={progression !== null} aria-busy={progression !== null} onClick={() => { void archiver() }}>
        <Download className="i" aria-hidden="true" />{progression ? T.telechargementEnCours(progression.faits, progression.total) : T.telechargerMois}
      </button>
    </>
  )
}

interface DepensesDuMoisProps {
  suivi: SuiviDesContas
  gestion: boolean
  pays: Country
  gestes: GestesDeConta
  frappe: string
  setFrappe: (frappe: string) => void
}

/** Répartition et liste du mois affiché. */
function DepensesDuMois({ suivi, gestion, pays, gestes, frappe, setFrappe }: Readonly<DepensesDuMoisProps>) {
  const isPt = useLocale() === 'pt'
  const T = motsDesContas(isPt, pays)
  const { contas, donnees, erreur, setFiltres, mois } = suivi
  const filtres = choixPossibles(suivi.filtres, contas)
  if (erreur !== null) return <MoisNonLu erreur={erreur} relire={suivi.relire} T={T} isPt={isPt} />
  if (!donnees) return <div className="mt"><EnLecture /></div>
  if (contas.length === 0) return <div className="mt"><MoisVide gestion={gestion} T={T} isPt={isPt} /></div>
  const trouvees = chercher(contas, frappe, isPt)
  const lignes = lignesDe(trouvees, filtres)
  return (
    <>
      {donnees.plafondAtteint
        ? <div className="card mt"><p className="vazio" role="status">{phraseDuManque('incomplète', isPt)}{isPt ? ': ' : ' : '}{T.plafond}</p></div>
        : <RepartitionDuMois resume={suivi.resume} gestion={gestion} />}
      <article className="card tcard mt" aria-label={depensesEnMots(lignes.length, isPt)}>
        <OutilsDesContas trouvees={trouvees} contas={contas} frappe={frappe} setFrappe={setFrappe} filtres={filtres} setFiltres={setFiltres} gestion={gestion} pays={pays} />
        <ListeDesContas lignes={lignes} contas={donnees.plafondAtteint ? [] : contas} gestion={gestion} pays={pays} gestes={gestes} filtre={JSON.stringify([mois, frappe, filtres])} vide={T.videFiltre} />
      </article>
    </>
  )
}

function MoisNonLu({ erreur, relire, T, isPt }: Readonly<{ erreur: string; relire: () => Promise<void>; T: TextesContas; isPt: boolean }>) {
  return (
    <div className="card mt">
      <p className="vazio" role="alert">{messageContas(erreur, isPt)}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={() => { void relire() }}>{T.reessayer}</button></div>
    </div>
  )
}

function MoisVide({ gestion, T, isPt }: Readonly<{ gestion: boolean; T: TextesContas; isPt: boolean }>) {
  const equipe = isPt ? 'As despesas da equipa aparecem aqui, com as fotografias dos talões e das faturas.' : "Les dépenses de l'équipe apparaissent ici, avec les photos des tickets et des factures."
  const siennes = isPt ? 'Toque em « Nova conta » e fotografe o talão.' : 'Touchez « Nouvelle dépense » et photographiez le ticket.'
  return <EtatVide carte icone={Receipt} titre={T.vide} phrase={gestion ? equipe : siennes} />
}

interface FenetreOuverteProps {
  ouverte: Ouverte | null
  contas: readonly ContaEcran[]
  fermer: () => void
  T: TextesContas
  supprimer: (conta: ContaEcran) => Promise<boolean>
  rembourser: (conta: ContaEcran, rembourse: boolean) => Promise<boolean>
  children: (conta: ContaEcran | null) => ReactNode
}

/** La fenêtre suit la dépense telle qu'elle est maintenant ; une question sur une dépense disparue se referme. */
function FenetreOuverte({ ouverte, contas, fermer, T, supprimer, rembourser, children }: Readonly<FenetreOuverteProps>) {
  if (!ouverte) return null
  const actuelle = contas.find(({ id }) => id === ouverte.conta?.id)
  if (ouverte.genre === 'fiche') return children(actuelle ?? ouverte.conta)
  if (!actuelle) return null
  if (ouverte.genre === 'retrait') {
    return <Suppression ecran={T.titre} titre={T.supprimer} action={T.supprimer} supprimer={() => supprimer(actuelle)} fermer={fermer} avecAnnuler>{T.confirmerSuppression}</Suppression>
  }
  return (
    <Fenetre
      avecAnnuler icone={HandCoins} couleur="a" ecran={T.titre} titre={T.marquerRembourse} action={T.rembourserQuandMeme} fermer={fermer}
      valider={async () => { if (await rembourser(actuelle, true)) fermer() }}
    >
      <p className="dlg-p" style={COUPER}>{T.confirmerRemboursementSansJustificatif}</p>
    </Fenetre>
  )
}
