'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardList, Download, ImagePlus, Layers } from 'lucide-react'
import { toast } from 'sonner'
import type { RapportsDuCompte } from '@/hooks/dashboard/useRapports'
import { lireDateLocale } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import { estEnBase, type RapportIntervention } from '@/lib/rapports-intervention'
import type { EntreeEcran } from '../commun/EcranFinal'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, INSECABLE, jourMoisAnnee, POINT } from '../commun/formats'
import { BlocClient, BlocIntervention, BlocTextes, type BlocProps } from './BlocsDuRapport'
import { enPhrase } from './lignes'
import { PhotosDuRapport } from './PhotosDuRapport'
import { ImportRapide, importPossible, ReperesDuRapport } from './ReperesDuRapport'
import { useSaisieDuRapport, type ChampObligatoire } from './useSaisieDuRapport'

interface FenetreRapportProps extends Pick<EntreeEcran, 'droits' | 'aller'> {
  compte: RapportsDuCompte
  lectureSeule: boolean
  /** La saisie retrouve ce qui n'avait pas été enregistré. */
  reprise: boolean
  telecharger: (rapport: RapportIntervention) => Promise<void>
  /** Ferme la fenêtre ; vrai : garde la saisie pour la prochaine ouverture. */
  fermer: (aGarder: boolean) => void
}

/** Ce qu'il manque pour enregistrer. */
const MANQUES: Readonly<Record<ChampObligatoire, Readonly<Record<'pt' | 'fr', string>>>> = {
  clientName: { pt: 'Indique o nome do cliente.', fr: 'Indiquez le nom du client.' },
  interventionDate: { pt: 'Indique a data da intervenção.', fr: "Indiquez la date de l'intervention." },
  motif: { pt: 'Descreva o motivo.', fr: 'Décrivez le motif.' },
}

/** Fenêtre d'un rapport, neuf ou de la liste ; à consulter seulement pour un compte qui lit. */
export default function FenetreRapport({ compte, lectureSeule, reprise, telecharger, fermer, droits, aller }: Readonly<FenetreRapportProps>) {
  const isPt = useLocale() === 'pt'
  const { formulaire, idModifie, pdfEnCours } = compte
  const { rapportNumber, sentAt } = formulaire
  const { manquant, modifiee, envoiEnCours, toucher, saisir, enregistrer } = useSaisieDuRapport(compte, reprise)
  const [galerie, setGalerie] = useState(false)
  const [importe, setImporte] = useState(false)
  const corps = useRef<HTMLDivElement>(null)

  // « Télécharger PDF » contrôle aussi la saisie, sans envoyer la fenêtre : le curseur se place ici pour les deux boutons.
  useEffect(() => {
    if (manquant) corps.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [manquant])

  const valider = async () => {
    const enregistre = await enregistrer()
    // Un échec est déjà annoncé : la fenêtre reste ouverte pour un nouvel essai.
    if (!enregistre?.reussi) return
    const { id, rapportNumber: numero } = enregistre.rapport
    // Un rapport d'avant l'enregistrement en ligne, ou dont l'envoi a échoué, n'est que sur cet appareil : le dire.
    const ici = !estEnBase(id)
    toast.success(isPt
      ? enPhrase('Relatório', numero, 'guardado', ici && 'neste dispositivo')
      : enPhrase('Rapport', numero, 'enregistré', ici && 'sur cet appareil'))
    // Ce qui s'est écrit pendant l'envoi reste à enregistrer.
    if (!modifiee.current) fermer(false)
  }
  /** PDF du rapport tel qu'il vient d'être enregistré, même si sa copie en ligne a échoué : l'appareil le garde. */
  const telechargerPdf = async () => {
    if (pdfEnCours) return
    const rapport = lectureSeule ? formulaire as RapportIntervention : (await enregistrer())?.rapport
    if (rapport) await telecharger(rapport)
  }
  const montrerLaGalerie = () => {
    // Une lecture qui n'a rien rendu à l'ouverture se retente ici.
    if (!galerie && compte.photos.length === 0) void compte.chargerPhotos()
    setGalerie(!galerie)
  }
  // Comme « Enregistrer », « Télécharger PDF » se finit avant de fermer : un rapport neuf change d'identifiant à la réponse,
  // et une saisie gardée sous l'ancien ne se retrouverait plus.
  const refermer = () => {
    if (!envoiEnCours.current) fermer(modifiee.current)
  }
  // Quitter l'écran perdrait la saisie.
  const quitter = (ecran: string) => {
    if (modifiee.current) toast.info(isPt ? 'Guarde o relatório antes de sair deste ecrã.' : 'Enregistrez le rapport avant de quitter cet écran.')
    else aller(ecran)
  }

  const bloc: BlocProps = { compte, lectureSeule, manquant: manquant?.champ, saisir, toucher }
  const nouveau = isPt ? 'Novo relatório' : 'Nouveau rapport'
  const action = isPt ? 'Guardar' : 'Enregistrer'
  const importRapide = isPt ? 'Importação rápida' : 'Import rapide'
  const aImporter = !lectureSeule && importPossible(compte)
  return (
    <Fenetre
      ecran={isPt ? 'Relatórios de obra' : 'Rapports de chantier'} icone={ClipboardList} couleur="a" large
      titre={idModifie ? <>{isPt ? 'Relatório' : 'Rapport'}{rapportNumber && <> <span className="nb">{rapportNumber}</span></>}</> : nouveau}
      action={lectureSeule ? undefined : action} erreur={manquant && MANQUES[manquant.champ][isPt ? 'pt' : 'fr']}
      fermer={refermer} valider={valider}
    >
      <div className="dlg-fields rl-f" ref={corps}>
        {aImporter && (importe || !idModifie) && <ImportRapide compte={compte} toucher={toucher} demande={importe} />}
        <ReperesDuRapport compte={compte} lectureSeule={lectureSeule} saisir={saisir} droits={droits} aller={quitter} />
        <p className="cap rl-num">
          {isPt ? 'Numeração automática:' : `Numérotation automatique${INSECABLE}:`} <b>{rapportNumber || ABSENT}</b>
          {sentAt && `${POINT}${isPt ? 'enviado em' : 'envoyé le'} ${jourMoisAnnee(lireDateLocale(sentAt))}`}
        </p>
        <BlocClient {...bloc} />
        <BlocIntervention {...bloc} />
        <BlocTextes {...bloc} />
        <PhotosDuRapport compte={compte} lectureSeule={lectureSeule} toucher={toucher} galerie={galerie} />
        <div className="rl-bt">
          <div className="rl-a">
            <button type="button" className="btn" aria-busy={pdfEnCours !== null} onClick={() => void telechargerPdf()}>
              <Download className="i" aria-hidden="true" />{isPt ? 'Descarregar PDF' : 'Télécharger PDF'}
            </button>
            {!lectureSeule && (
              <button type="button" className="btn" aria-expanded={galerie} onClick={montrerLaGalerie}>
                <ImagePlus className="i" aria-hidden="true" />{isPt ? 'Adicionar fotos' : 'Ajouter des photos'}
              </button>
            )}
            {/* Un rapport neuf a ce champ en haut de la fenêtre. */}
            {aImporter && idModifie && (
              <button type="button" className="btn" aria-expanded={importe} onClick={() => setImporte(!importe)}>
                <Layers className="i" aria-hidden="true" />{importRapide}
              </button>
            )}
          </div>
        </div>
      </div>
    </Fenetre>
  )
}
