'use client'

import { useId, useState } from 'react'
import { CalendarDays, CalendarPlus, Pipette, Trash2 } from 'lucide-react'
import { COULEURS_AGENDA, LIMITES_AGENDA, type AgendaEcran } from '@/lib/btp/agenda-regles'
import { Champ } from '../commun/Champ'
import { CASE_ANCREE, LIBELLE_ANCRE } from '../commun/classes'
import { Confirmation } from '../commun/Confirmation'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { memeNom } from './lignes'

/** Couleurs proposées, dites aux lecteurs d'écran. */
const NOMS_DES_COULEURS: Readonly<Record<string, { pt: string; fr: string }>> = {
  '#2563EB': { pt: 'Azul', fr: 'Bleu' }, '#16A34A': { pt: 'Verde', fr: 'Vert' }, '#9333EA': { pt: 'Violeta', fr: 'Violet' }, '#EA580C': { pt: 'Laranja', fr: 'Orange' },
  '#DB2777': { pt: 'Rosa', fr: 'Rose' }, '#0891B2': { pt: 'Turquesa', fr: 'Turquoise' }, '#CA8A04': { pt: 'Ocre', fr: 'Ocre' }, '#475569': { pt: 'Cinzento', fr: 'Gris' },
}

export interface SaisieAgenda { nom: string; couleur: string }

interface FenetreAgendaProps {
  agendas: readonly AgendaEcran[]
  /** Modifier un des agendas ; sinon en créer un. */
  modification: boolean
  /** Rend le message du refus. */
  enregistrer: (agenda: AgendaEcran | undefined, saisie: SaisieAgenda) => Promise<string | undefined>
  retirer: (agenda: AgendaEcran) => Promise<string | undefined>
  fermer: () => void
  isPt: boolean
}

/** Agenda neuf : la première couleur que les autres n'ont pas prise. */
const agendaNeuf = (agendas: readonly AgendaEcran[]): SaisieAgenda =>
  ({ nom: '', couleur: COULEURS_AGENDA.find((couleur) => !agendas.some((un) => un.couleur === couleur)) ?? COULEURS_AGENDA[agendas.length % COULEURS_AGENDA.length] })

/** Nom et couleur d'un agenda : un nouveau, ou l'un de ceux de la société, qu'on peut aussi retirer. */
export default function FenetreAgenda({ agendas, modification, enregistrer, retirer, fermer, isPt }: Readonly<FenetreAgendaProps>) {
  const [choisi, setChoisi] = useState(modification ? agendas[0] : undefined)
  const [saisie, setSaisie] = useState<SaisieAgenda>(() => (choisi ? { nom: choisi.nom, couleur: choisi.couleur } : agendaNeuf(agendas)))
  const [refuse, setRefuse] = useState(false)
  const [refusDuServeur, setRefusDuServeur] = useState<string>()
  const { nom, couleur } = saisie
  const faute = refuse ? aCorriger(nom, agendas.filter(({ id }) => id !== choisi?.id), isPt) : undefined

  const choisir = (id: string) => {
    const agenda = agendas.find((un) => un.id === id)
    if (!agenda) return
    setChoisi(agenda)
    setSaisie({ nom: agenda.nom, couleur: agenda.couleur })
    setRefuse(false)
    setRefusDuServeur(undefined)
  }
  const valider = async () => {
    setRefusDuServeur(undefined)
    setRefuse(true)
    if (aCorriger(nom, agendas.filter(({ id }) => id !== choisi?.id), isPt)) return
    setRefusDuServeur(await enregistrer(choisi, { nom: nom.trim(), couleur }))
  }
  const [creer, enregistrerEnMots] = isPt ? ['Criar a agenda', 'Guardar'] : ["Créer l'agenda", 'Enregistrer']
  const [nouvelle, aModifier] = isPt ? ['Nova agenda', 'Editar uma agenda'] : ['Nouvel agenda', 'Modifier un agenda']
  return (
    <Fenetre
      icone={CalendarPlus} couleur="b" ecran="Agenda" titre={choisi ? aModifier : nouvelle} action={choisi ? enregistrerEnMots : creer} avecAnnuler
      erreur={faute ?? refusDuServeur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        {choisi && agendas.length > 1 && (
          <Champ genre="liste" libelle="Agenda" icone={CalendarDays} couleur="b" value={choisi.id} onChange={(e) => choisir(e.target.value)}>
            {agendas.map(({ id, nom: actuel }) => <option key={id} value={id}>{actuel}</option>)}
          </Champ>
        )}
        <Champ
          libelle={isPt ? 'Nome da agenda' : "Nom de l'agenda"} icone={CalendarDays} couleur="b" required maxLength={LIMITES_AGENDA.nom} autoComplete="off" placeholder={isPt ? 'Ex.: Equipa B' : 'Ex. : Équipe B'}
          value={nom} enErreur={!!faute} onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })}
        />
        <ChoixDeCouleur couleur={couleur} choisir={(une) => setSaisie({ ...saisie, couleur: une })} isPt={isPt} />
        {choisi && <Retirer key={choisi.id} agenda={choisi} retirer={async (agenda) => { setRefusDuServeur(await retirer(agenda)) }} isPt={isPt} />}
      </div>
    </Fenetre>
  )
}

function aCorriger(nom: string, autres: readonly AgendaEcran[], isPt: boolean): string | undefined {
  if (!nom.trim()) return isPt ? 'Indique o nome da agenda.' : "Indiquez le nom de l'agenda."
  if (autres.some((un) => memeNom(un.nom, nom))) return isPt ? 'Já existe uma agenda com este nome.' : 'Un agenda porte déjà ce nom.'
  return undefined
}

function ChoixDeCouleur({ couleur, choisir, isPt }: Readonly<{ couleur: string; choisir: (couleur: string) => void; isPt: boolean }>) {
  const id = useId()
  // Une couleur choisie ailleurs reste proposée.
  const couleurs = [...new Set<string>([...COULEURS_AGENDA, couleur])]
  return (
    <div className="fld">
      <span className="lbl jn-h" id={id}><Tuile icone={Pipette} teinte="p" />{isPt ? 'Cor' : 'Couleur'}</span>
      <div className="ag-cores" role="radiogroup" aria-labelledby={id}>
        {couleurs.map((une) => (
          <label key={une} style={LIBELLE_ANCRE}>
            <input
              type="radio" name={id} value={une} checked={une === couleur} aria-label={NOMS_DES_COULEURS[une]?.[isPt ? 'pt' : 'fr'] ?? une}
              onChange={() => choisir(une)} style={CASE_ANCREE}
            />
            <i style={{ background: une }} />
          </label>
        ))}
      </div>
    </div>
  )
}

function Retirer({ agenda, retirer, isPt }: Readonly<{ agenda: AgendaEcran; retirer: (agenda: AgendaEcran) => Promise<void>; isPt: boolean }>) {
  const [demande, setDemande] = useState(false)
  const verbe = isPt ? 'Retirar' : 'Retirer'
  if (!demande) {
    return <div className="ag-db"><button type="button" className="btn btn-sm del" onClick={() => setDemande(true)}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Retirar a agenda' : "Retirer l'agenda"}</button></div>
  }
  return (
    <Confirmation
      question={isPt ? `Retirar a agenda ${agenda.nom}? As suas marcações deixam de ser mostradas.` : `Retirer l'agenda ${agenda.nom} ? Ses rendez-vous ne seront plus affichés.`}
      action={verbe} confirmer={() => retirer(agenda)} annuler={() => setDemande(false)}
    />
  )
}
