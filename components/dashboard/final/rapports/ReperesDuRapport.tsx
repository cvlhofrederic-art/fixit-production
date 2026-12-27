'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { ClipboardList, FileText, Flag, Layers, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { libelleDocumentLie, type DocumentALier } from '@/components/dashboard/rapports/document-lie'
import type { MissionRapport, RapportsDuCompte } from '@/hooks/dashboard/useRapports'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { clientDeLaDemande } from '@/lib/btp/accueil'
import { useLocale } from '@/lib/i18n/context'
import type { StatutRapport } from '@/lib/rapports-intervention'
import type { Booking } from '@/lib/types'
import { Champ } from '../commun/Champ'
import { LienEcran, type EntreeEcran } from '../commun/EcranFinal'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import type { BlocProps } from './BlocsDuRapport'
import { enPhrase, STATUTS, statutConnu } from './lignes'

// ── Import rapide ────────────────────────────────────────────────────────────

const enLigne = (...parties: readonly (string | null | undefined | false)[]): string => parties.filter(Boolean).join(' · ')
const enClair = (jour: string | undefined): string | undefined => (jour && dateValide(jour) ? jourMoisAnnee(dateDeCle(jour)) : jour)

function nomDeLIntervention(intervention: Booking): string {
  const { booking_date, booking_time, services, address } = intervention
  const client = clientDeLaDemande({ ...intervention, services: null })
  // « Client » : ce que rend la fonction commune quand elle n'en trouve pas.
  return enLigne(enPhrase(enClair(booking_date), booking_time?.slice(0, 5)), services?.name, client !== 'Client' && client, address)
}

function nomDeLaMission({ titre, type, immeuble, locataire, dateIntervention, date, priorite }: MissionRapport, isPt: boolean): string {
  const mission = isPt ? 'Missão' : 'Mission'
  return enLigne(titre || type || mission, immeuble || locataire, enClair(dateIntervention || date), priorite === 'urgente' && (isPt ? 'urgente' : 'urgent'))
}

const cleDeLaMission = ({ id }: MissionRapport): string => `mission ${id}`

/** Une intervention ou une mission peut remplir la saisie. */
export const importPossible = ({ interventions, missions }: RapportsDuCompte): boolean => interventions.length + missions.length > 0

interface ImportRapideProps extends Pick<BlocProps, 'compte' | 'toucher'> {
  /** Vient d'être demandé par un bouton : le curseur y va. */
  demande?: boolean
}

/** Remplit la saisie depuis une intervention ou une mission. */
export function ImportRapide({ compte, toucher, demande = false }: Readonly<ImportRapideProps>) {
  const isPt = useLocale() === 'pt'
  const { interventions, missions, importEnCours, importerIntervention, importerMission, formulaire: { linkedBookingId } } = compte
  const liste = useRef<HTMLSelectElement>(null)
  useEffect(() => { if (demande) liste.current?.focus() }, [demande])

  const importer = async (choix: string) => {
    toucher()
    const mission = missions.find((m) => cleDeLaMission(m) === choix)
    // Revenir à « Aucune importation » efface le client importé, comme dans l'écran actuel.
    const deMission = Boolean(mission) || (choix === '' && !linkedBookingId)
    const importe = deMission ? importerMission(mission?.id ?? '') : await importerIntervention(choix)
    if (importe) toast.success(isPt ? 'Dados importados' : 'Données importées')
  }
  return (
    <Champ
      genre="liste" libelle={isPt ? 'Importação rápida' : 'Import rapide'} icone={Layers} couleur="v" disabled={importEnCours} ref={liste}
      defaultValue={linkedBookingId ?? ''} onChange={(e) => void importer(e.target.value)}
    >
      <option value="">{isPt ? 'Sem importação' : 'Aucune importation'}</option>
      {interventions.length > 0 && (
        <optgroup label={isPt ? 'Intervenções de clientes' : 'Interventions clients'}>
          {interventions.map((intervention) => <option key={intervention.id} value={intervention.id}>{nomDeLIntervention(intervention)}</option>)}
        </optgroup>
      )}
      {missions.length > 0 && (
        <optgroup label={isPt ? 'Missões de condomínio / gestor' : 'Missions de copropriété / syndic'}>
          {missions.map((mission) => <option key={mission.id} value={cleDeLaMission(mission)}>{nomDeLaMission(mission, isPt)}</option>)}
        </optgroup>
      )}
    </Champ>
  )
}

// ── Modèle, document associé, statut ─────────────────────────────────────────

const MODELES = {
  RAP: { pt: 'Relatório de intervenção (RAP)', fr: "Rapport d'intervention (RAP)" },
  RT: { pt: 'Relatório técnico (RT)', fr: 'Rapport technique (RT)' },
} as const

/** Choix qui ouvre un champ libre, pour un devis ou une facture absents de la liste. */
const AUTRE = 'autre numéro'

const estUnDevis = ({ docType }: DocumentALier): boolean => docType === 'devis'

interface LienDuRapport {
  ecran: 'devis' | 'factures'
  texte: string
}

/** Devis et factures du rapport : celui choisi dans la liste, et ceux liés par l'assistant. */
function liensDuRapport({ formulaire, documentsProposes, documentsParId }: RapportsDuCompte, isPt: boolean): LienDuRapport[] {
  const { refDevisFact, linkedDevisId, linkedDevisRef, linkedFactureId, linkedFactureRef } = formulaire
  const choisi = documentsProposes.find(({ docNumber }) => docNumber === refDevisFact)
  // L'assistant a pu lier le document choisi au-dessus : un seul lien suffit.
  const autre = (id: string | null | undefined) => !choisi || documentsParId.get(id ?? '')?.docNumber !== refDevisFact
  const voirDevis = isPt ? 'Ver o orçamento' : 'Voir le devis'
  const voirFacture = isPt ? 'Ver a fatura' : 'Voir la facture'
  const liens: (LienDuRapport | false | undefined)[] = [
    choisi && (estUnDevis(choisi) ? { ecran: 'devis', texte: voirDevis } : { ecran: 'factures', texte: voirFacture }),
    autre(linkedDevisId) && { ecran: 'devis', texte: libelleDocumentLie(documentsParId, linkedDevisId, linkedDevisRef, 'devis', isPt) },
    autre(linkedFactureId) && { ecran: 'factures', texte: libelleDocumentLie(documentsParId, linkedFactureId, linkedFactureRef, 'facture', isPt) },
  ]
  return liens.filter((lien): lien is LienDuRapport => Boolean(lien && lien.texte))
}

type ReperesProps = Pick<BlocProps, 'compte' | 'lectureSeule' | 'saisir'> & Pick<EntreeEcran, 'droits' | 'aller'>

export function ReperesDuRapport({ compte, lectureSeule, saisir, droits, aller }: Readonly<ReperesProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const { formulaire, relatorioTecnico, documentsProposes } = compte
  const { refDevisFact = '', status = '' } = formulaire
  const [libre, setLibre] = useState(false)
  const numeroLibre = useRef<HTMLInputElement>(null)
  useEffect(() => { if (libre) numeroLibre.current?.focus() }, [libre])

  const associer = (choix: string) => {
    setLibre(choix === AUTRE)
    if (choix !== AUTRE) saisir({ refDevisFact: choix })
  }
  const groupe = (libelle: string, documents: readonly DocumentALier[]) => documents.length > 0 && (
    <optgroup label={libelle}>
      {documents.map(({ id, docNumber, clientName }) => (
        // Le client aide à choisir ; une fois choisi, le document ne montre que son numéro.
        <option key={id ?? docNumber} value={docNumber}>{docNumber === refDevisFact ? docNumber : enLigne(docNumber, clientName)}</option>
      ))}
    </optgroup>
  )
  const horsListe = refDevisFact !== '' && !documentsProposes.some(({ docNumber }) => docNumber === refDevisFact)
  const liens = liensDuRapport(compte, isPt)
  return (
    <div className="cb-g3">
      <Champ
        genre="liste" libelle={isPt ? 'Modelo' : 'Modèle'} icone={ClipboardList} couleur="a" disabled
        title={isPt ? 'O modelo é o da sua empresa: não se escolhe aqui.' : 'Le modèle est celui de votre société : il ne se choisit pas ici.'}
      >
        <option>{MODELES[relatorioTecnico ? 'RT' : 'RAP'][langue]}</option>
      </Champ>
      <Champ
        genre="liste" libelle={isPt ? 'Associar a um orçamento / fatura' : 'Associer à un devis / une facture'} icone={FileText} couleur="b" disabled={lectureSeule}
        value={libre ? AUTRE : refDevisFact} onChange={(e) => associer(e.target.value)}
        aide={liens.length > 0 && liens.map(({ ecran, texte }, rang) => (
          <Fragment key={`${ecran} ${texte}`}>
            {rang > 0 && ' · '}{droits.ouvre(ecran) ? <LienEcran className="link" vers={ecran} aller={aller}>{texte}</LienEcran> : texte}
          </Fragment>
        ))}
      >
        <option value="">{isPt ? 'Nenhum' : 'Aucun'}</option>
        {horsListe && !libre && <option>{refDevisFact}</option>}
        {groupe(isPt ? 'Orçamentos' : 'Devis', documentsProposes.filter(estUnDevis))}
        {groupe(isPt ? 'Faturas' : 'Factures', documentsProposes.filter((document) => !estUnDevis(document)))}
        <option value={AUTRE}>{isPt ? 'Outro número…' : 'Autre numéro…'}</option>
      </Champ>
      <Champ
        genre="liste" libelle={isPt ? 'Estado' : 'Statut'} icone={Flag} couleur="b" disabled={lectureSeule}
        value={status} onChange={(e) => saisir({ status: e.target.value as StatutRapport })}
      >
        {!statutConnu(status) && <option value={status}>{status || ABSENT}</option>}
        {Object.entries(STATUTS).map(([cle, nom]) => <option key={cle} value={cle}>{nom[langue]}</option>)}
      </Champ>
      {libre && (
        <Champ
          libelle={isPt ? 'Número do orçamento ou da fatura' : 'Numéro du devis ou de la facture'} icone={Pencil} couleur="b" autoComplete="off" ref={numeroLibre}
          value={refDevisFact} onChange={(e) => saisir({ refDevisFact: e.target.value })}
        />
      )}
    </div>
  )
}
