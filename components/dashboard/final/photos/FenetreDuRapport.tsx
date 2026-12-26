'use client'

import { useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { toast } from 'sonner'
import type { IssueLien, RapportsDesPhotos } from '@/hooks/dashboard/useRapportsDesPhotos'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import type { RapportDesPhotos } from '@/lib/photos-chantier'
import { Fenetre } from '../commun/Fenetre'
import { jourMoisAnnee } from '../commun/formats'
import { ChoixUnique, type Option } from './ChoixUnique'
import { numeroDuRapport, type LignePhoto } from './lignes'
import { nomDeLEcran } from './messages'

interface FenetreDuRapportProps extends Pick<RapportsDesPhotos, 'rapports' | 'relier'> {
  ligne: LignePhoto
  /** Pourquoi la liste des rapports n'est pas entière ; vide si elle l'est. */
  manque?: string
  fermer: () => void
}

/** Choix du rapport d'une photo. */
export default function FenetreDuRapport({ ligne, rapports, manque, relier, fermer }: Readonly<FenetreDuRapportProps>) {
  const isPt = useLocale() === 'pt'
  const actuel = ligne.rapport?.id ?? ''
  const [choisi, setChoisi] = useState(actuel)
  const [erreur, setErreur] = useState<string>()

  const valider = async () => {
    if (choisi === actuel) { fermer(); return }
    setErreur(undefined)
    const issue = await relier(ligne.id, choisi || null)
    const refus = refusDuLien(issue, isPt)
    if (refus) { setErreur(refus); return }
    if (issue === 'gardé ici') toast.error(PAS_EN_LIGNE[isPt ? 'pt' : 'fr'], { id: 'btp-ecriture-rapports' })
    else toast.success(confirmation(rapports.find(({ id }) => id === choisi), isPt))
    fermer()
  }
  const aucunRapport = isPt ? 'Nenhum relatório criado.' : 'Aucun rapport créé.'
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Associar a um relatório' : 'Associer à un rapport'} icone={ClipboardList} couleur="a" large
      action={isPt ? 'Associar' : 'Associer'} erreur={erreur} fermer={fermer} valider={valider}
    >
      <ChoixUnique
        nom={isPt ? 'Relatório da foto' : 'Rapport de la photo'} aucun={isPt ? 'Nenhum relatório' : 'Aucun rapport'}
        recherche={RECHERCHE[isPt ? 'pt' : 'fr']} options={optionsDes(rapports, isPt)} choisi={choisi} onChoisir={setChoisi}
      />
      {(manque || rapports.length === 0) && <p className="cap">{manque ?? aucunRapport}</p>}
    </Fenetre>
  )
}

const RECHERCHE = {
  pt: { libelle: 'Pesquisar um relatório', invite: 'Motivo, número, cliente, data…' },
  fr: { libelle: 'Rechercher un rapport', invite: 'Motif, numéro, client, date…' },
}

/** Rapports à choisir, le plus récent d'abord ; un rapport de l'assistant peut n'avoir ni numéro, ni client, ni date. */
function optionsDes(rapports: readonly RapportDesPhotos[], isPt: boolean): Option[] {
  const jourDe = ({ interventionDate }: RapportDesPhotos) => String(interventionDate ?? '').slice(0, 10)
  return [...rapports].sort((a, b) => jourDe(b).localeCompare(jourDe(a))).map((rapport) => {
    const numero = numeroDuRapport(rapport, isPt)
    const jour = dateValide(jourDe(rapport)) && jourMoisAnnee(dateDeCle(jourDe(rapport)))
    // Ce dont parle le rapport en gras, comme dans l'écran Rapports ; son numéro et le reste dessous.
    const titre = rapport.motif || rapport.clientName || numero
    const detail = [numero, rapport.clientName, jour].filter((mot) => mot && mot !== titre).join(' · ')
    return { id: rapport.id, nom: titre, detail, icone: ClipboardList, teinte: 'a' }
  })
}

const PAS_EN_LIGNE = {
  pt: 'Alteração guardada neste dispositivo: não foi possível atualizar a cópia online do relatório.',
  fr: "Modification gardée sur cet appareil : la copie en ligne du rapport n'a pas pu être mise à jour.",
}

/** Pourquoi rien n'a été enregistré ; vide si le lien l'est, au moins sur l'appareil. */
function refusDuLien(issue: IssueLien, isPt: boolean): string | undefined {
  if (issue === 'absent') {
    return isPt
      ? 'Nada foi guardado: este relatório ainda não está neste dispositivo. Abra uma vez o ecrã Relatórios de obra e volte aqui.'
      : "Rien n'est enregistré : ce rapport n'est pas encore sur cet appareil. Ouvrez une fois l'écran Rapports de chantier, puis revenez ici."
  }
  if (issue !== 'impossible') return undefined
  return isPt ? 'Nada foi guardado: o armazenamento deste navegador está cheio ou bloqueado.' : "Rien n'est enregistré : le stockage de ce navigateur est plein ou bloqué."
}

function confirmation(rapport: RapportDesPhotos | undefined, isPt: boolean): string {
  if (!rapport) return isPt ? 'Foto sem relatório' : 'Photo sans rapport'
  return `${isPt ? 'Foto associada ao relatório' : 'Photo associée au rapport'} ${rapport.rapportNumber || rapport.clientName || ''}`.trim()
}
