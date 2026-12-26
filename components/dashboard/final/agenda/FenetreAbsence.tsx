'use client'

import { useState } from 'react'
import { CalendarDays, CalendarPlus, FileText, Pencil } from 'lucide-react'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { INSECABLE } from '../commun/formats'
import { joursDAbsence } from './bulles'
import { datePlausible, demain, dire, MOTIFS, motifSur } from './lignes'
import type { SaisieAbsence } from './useDonneesAgenda'

interface FenetreAbsenceProps {
  saisie: SaisieAbsence
  saisir: (saisie: SaisieAbsence) => void
  /** Ferme la fenêtre après une réussite ; dit lui-même un échec, et la laisse ouverte. */
  creer: () => Promise<void>
  fermer: () => void
  isPt: boolean
}

/** Saisie proposée à l'ouverture : la page part d'un motif hors de la liste et de dates vides. */
export function absenceProposee(saisie: SaisieAbsence, aujourdhui: string): SaisieAbsence {
  const debut = saisie.start_date || demain(aujourdhui)
  const motif = motifSur(saisie.reason)
  return { ...saisie, start_date: debut, end_date: saisie.end_date || debut, reason: MOTIFS.some(({ valeur }) => valeur === motif) ? motif : 'Conge' }
}

type Faute = { champ: 'start_date' | 'end_date'; pt: string; fr: string }

function aCorriger({ start_date: debut, end_date: fin }: SaisieAbsence): Faute | undefined {
  if (!datePlausible(debut)) return { champ: 'start_date', pt: 'Indique o primeiro dia.', fr: 'Indiquez le premier jour.' }
  if (!datePlausible(fin)) return { champ: 'end_date', pt: 'Indique o último dia.', fr: 'Indiquez le dernier jour.' }
  if (fin >= debut) return undefined
  return { champ: 'end_date', pt: 'A data «Até» tem de ser igual ou posterior a «De».', fr: `La date «${INSECABLE}Jusqu'au${INSECABLE}» doit être égale ou postérieure à la date «${INSECABLE}De${INSECABLE}».` }
}

/** Bloque des jours : l'agenda les montre, et les clients ne peuvent plus y réserver. */
export default function FenetreAbsence({ saisie, saisir, creer, fermer, isPt }: Readonly<FenetreAbsenceProps>) {
  const [refuse, setRefuse] = useState(false)
  const faute = refuse ? aCorriger(saisie) : undefined
  const { reason, start_date: debut, end_date: fin, label } = saisie
  const valider = async () => {
    setRefuse(true)
    if (!aCorriger(saisie)) await creer()
  }
  return (
    <Fenetre
      icone={CalendarPlus} couleur="b" ecran="Agenda" titre={isPt ? 'Adicionar ausência' : 'Ajouter une absence'} action={isPt ? 'Bloquear estas datas' : 'Bloquer ces dates'}
      erreur={faute && dire(faute, isPt)} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Champ genre="liste" libelle={isPt ? 'Motivo' : 'Motif'} icone={Pencil} couleur="a" value={reason} onChange={(e) => saisir({ ...saisie, reason: e.target.value })}>
          {MOTIFS.map((motif) => <option key={motif.valeur} value={motif.valeur}>{dire(motif, isPt)}</option>)}
        </Champ>
        <div className="duo2">
          <Champ
            libelle="De" icone={CalendarDays} couleur="b" type="date" required value={debut} enErreur={faute?.champ === 'start_date'}
            // Un premier jour repoussé après le dernier emmène celui-ci avec lui.
            onChange={(e) => saisir({ ...saisie, start_date: e.target.value, end_date: fin < e.target.value ? e.target.value : fin })}
          />
          <Champ
            libelle={isPt ? 'Até' : "Jusqu'au"} icone={CalendarDays} couleur="b" type="date" required min={debut} value={fin} enErreur={faute?.champ === 'end_date'}
            aide={datePlausible(debut) && datePlausible(fin) && fin > debut && joursDAbsence(debut, fin, isPt)}
            onChange={(e) => saisir({ ...saisie, end_date: e.target.value })}
          />
        </div>
        <Champ genre="texte" rows={2} libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" value={label} onChange={(e) => saisir({ ...saisie, label: e.target.value })} />
      </div>
    </Fenetre>
  )
}
