'use client'

import { useMemo, useState } from 'react'
import { ClipboardList, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useRapports, type LectureRapports } from '@/hooks/dashboard/useRapports'
import { useTranslation } from '@/lib/i18n/context'
import { lienCourrielRapport, type RapportIntervention } from '@/lib/rapports-intervention'
import type { Booking, SavedDocument, Service } from '@/lib/types'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import FenetreRapport from './FenetreRapport'
import IndicateursDesRapports from './IndicateursDesRapports'
import { chantierDesRapports, enPhrase, lignesDesRapports } from './lignes'
import ListeDesRapports from './ListeDesRapports'
import SupprimerRapport from './SupprimerRapport'
import { useFenetreDuRapport } from './useSaisieDuRapport'

interface RapportsFinalProps extends EntreeEcran {
  /** Demandes et rendez-vous de la page : interventions à importer, clients connus. */
  bookings: Booking[]
  /** Prestations : motifs proposés. */
  services: Service[]
  /** Devis et factures de la page : ceux qu'un rapport nomme. */
  documents: SavedDocument[]
}

/** Pourquoi la liste n'est peut-être pas entière. */
function avertissementDe(lecture: LectureRapports, isPt: boolean): string | undefined {
  if (lecture === 'faite') return undefined
  if (lecture !== 'incomplète') return isPt ? 'Relatórios online não carregados' : 'Rapports en ligne non chargés'
  return isPt ? 'Lista incompleta: os relatórios mais antigos não são apresentados' : 'Liste incomplète : les rapports les plus anciens ne sont pas affichés'
}

/** Écran Rapports de chantier du design final : ce qui a été fait chez chaque client, et ce qu'il reste à lui envoyer. */
export default function RapportsFinal({ artisan, droits, rubrique, aller, bookings, services, documents }: Readonly<RapportsFinalProps>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const compte = useRapports({
    artisan, bookings, services, orgRole: 'pro_societe', documents, echecsTraduits: true, relireAvantEcriture: true,
    surStockagePlein: () => toast.error(isPt
      ? 'O armazenamento deste navegador está cheio: esta alteração não ficou guardada aqui. Liberte espaço e tente novamente.'
      : "Le stockage de ce navigateur est plein : ce changement n'y est pas gardé. Libérez de la place, puis réessayez."),
  })
  const { obras, numeros } = useObras({ artisan, droits })
  const patienceEpuisee = usePatienceEpuisee()
  const { reprise, ouvrir, fermer } = useFenetreDuRapport(compte)
  const [aSupprimer, setASupprimer] = useState<RapportIntervention>()

  const { rapports, lecture, pdfEnCours } = compte
  const lignes = useMemo(() => lignesDesRapports(rapports, chantierDesRapports(documents, obras), numeros, isPt), [rapports, documents, obras, numeros, isPt])

  // Le bouton garde le focus pendant la création du PDF : un second appui est ignoré, plutôt que le bouton grisé.
  const telecharger = async (rapport: RapportIntervention) => {
    if (pdfEnCours) return
    if (await compte.telechargerPdf(rapport)) toast.success(enPhrase('PDF', rapport.rapportNumber, isPt ? 'gerado' : 'généré'))
    else toast.error(t('proDash.gestionnaire.contrats.erreurPdf'))
  }
  const nomDe = ({ rapportNumber }: RapportIntervention) => rapportNumber || (isPt ? 'Relatório' : 'Rapport')
  const marquerEnvoye = async (rapport: RapportIntervention) => {
    if (await compte.marquerEnvoye(rapport.id)) toast.success(`${nomDe(rapport)} ${isPt ? 'marcado como enviado' : 'marqué comme envoyé'}`)
  }
  const preparerCourriel = async (rapport: RapportIntervention) => {
    // Un rapport de l'assistant n'a pas de numéro, et son client pas toujours d'adresse : rien ne doit s'écrire « undefined ».
    const complet = { ...rapport, clientEmail: rapport.clientEmail || '', rapportNumber: rapport.rapportNumber || '' }
    window.open(lienCourrielRapport(complet, { isPt, isBtp: true, relatorioTecnico: compte.relatorioTecnico, dateFmtLocale: isPt ? 'pt-PT' : 'fr-FR' }))
    if (!await compte.marquerEnvoye(rapport.id)) return
    toast.success(isPt ? `E-mail preparado e ${nomDe(rapport)} marcado como enviado` : `E-mail préparé et ${nomDe(rapport)} marqué comme envoyé`)
  }

  const modifiable = droits.modifie('rapports')
  const enAttente = lecture === 'en cours' && !patienceEpuisee
  const pret = rapports.length > 0 || !enAttente
  const avertissement = enAttente ? undefined : avertissementDe(lecture, isPt)
  const aucun = rapports.length === 0 && lecture === 'faite'
  const premierRapport = isPt ? 'Crie o seu primeiro relatório de obra' : 'Créez votre premier rapport de chantier'
  // Le numéro d'un rapport neuf suit ceux déjà lus : avec ceux de l'appareil seuls, il reprendrait celui d'un collègue.
  const creer = (texte: string) => modifiable && (
    <button type="button" className="btn btn-y" disabled={enAttente} onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{texte}</button>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Relatórios de obra' : 'Rapports de chantier'}
        sousTitre={isPt ? 'Relatórios e diário de obra, com fotos e exportação em PDF' : 'Rapports et journal de chantier, avec photos et export PDF'}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={creer(isPt ? 'Novo relatório' : 'Nouveau rapport')}
      />
      {!pret && <EnLecture />}
      {aucun && (
        <EtatVide carte icone={ClipboardList} titre={isPt ? 'Sem relatórios' : 'Aucun rapport'} phrase={modifiable ? premierRapport : undefined}>
          {creer(isPt ? 'Criar relatório' : 'Créer un rapport')}
        </EtatVide>
      )}
      {pret && !aucun && (
        <>
          <IndicateursDesRapports lignes={lignes} partiels={avertissement !== undefined} />
          <ListeDesRapports
            lignes={lignes} avertissement={avertissement} pdfEnCours={pdfEnCours} telecharger={(r) => void telecharger(r)} ouvrir={ouvrir}
            ecriture={modifiable ? { supprimer: setASupprimer, marquerEnvoye: (r) => void marquerEnvoye(r), preparerCourriel: (r) => void preparerCourriel(r) } : undefined}
          />
        </>
      )}
      {compte.formulaireOuvert && (
        <FenetreRapport compte={compte} lectureSeule={!modifiable} reprise={reprise} telecharger={telecharger} fermer={fermer} droits={droits} aller={aller} />
      )}
      {aSupprimer && <SupprimerRapport rapport={aSupprimer} supprimer={compte.supprimer} fermer={() => setASupprimer(undefined)} />}
    </EcranFinal>
  )
}
