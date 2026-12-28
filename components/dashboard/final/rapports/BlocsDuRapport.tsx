'use client'

import { useRef, type ChangeEvent } from 'react'
import { CalendarDays, Clock, Eye, HardHat, Lightbulb, Mail, MapPin, Package, Pencil, Phone, User, Wrench } from 'lucide-react'
import type { ListeRapport, RapportsDuCompte, SaisieRapport } from '@/hooks/dashboard/useRapports'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import { useLocale } from '@/lib/i18n/context'
import { dureeIntervention } from '@/lib/rapports-intervention'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { INSECABLE } from '../commun/formats'
import type { ChampObligatoire } from './useSaisieDuRapport'

/** Ce que la fenêtre donne à chacun de ses blocs. */
export interface BlocProps {
  compte: RapportsDuCompte
  /** Compte qui lit seulement : les champs se consultent. */
  lectureSeule: boolean
  /** Champ obligatoire laissé vide. */
  manquant?: ChampObligatoire
  /** Change la saisie. */
  saisir: RapportsDuCompte['saisir']
  /** Le hook vient de changer la saisie lui-même : elle est à enregistrer. */
  toucher: () => void
}

/** Champs de la saisie qui s'écrivent tels quels. */
type ChampEcrit = {
  [C in keyof SaisieRapport]-?: SaisieRapport[C] extends string | undefined ? C : never
}[Exclude<keyof SaisieRapport, 'status' | 'sentStatus'>]

type Ecriture = ChangeEvent<HTMLInputElement | HTMLTextAreaElement>

/** Relie un champ de la fenêtre à la saisie. */
const liaisons = ({ compte: { formulaire }, lectureSeule, manquant, saisir }: BlocProps) => (champ: ChampEcrit) => ({
  value: formulaire[champ] ?? '', readOnly: lectureSeule, enErreur: manquant === champ, onChange: (e: Ecriture) => saisir({ [champ]: e.target.value }),
})

/** Client du rapport. Un nom choisi dans la liste apporte ses coordonnées. */
export function BlocClient(bloc: Readonly<BlocProps>) {
  const isPt = useLocale() === 'pt'
  const { compte, toucher } = bloc
  const { clientsConnus, suggestionsClient, formulaire: { clientName = '' } } = compte
  const nom = useRef<HTMLInputElement>(null)
  const lier = liaisons(bloc)

  const nommer = ({ target: { value }, nativeEvent }: ChangeEvent<HTMLInputElement>) => {
    toucher()
    // Le même nom tapé en entier n'efface pas les coordonnées déjà écrites : seul un choix dans la liste les remplit.
    const { inputType } = nativeEvent as InputEvent
    const choisi = (!inputType || inputType === 'insertReplacementText') && clientsConnus.find(({ name }) => name === value)
    if (choisi) compte.choisirClient(choisi)
    else compte.saisirClient(value)
  }
  // La liste du navigateur montre déjà les noms qui contiennent ce qui s'écrit ; dessous, seulement les noms approchants.
  const dansLaListe = clientsConnus.some(({ name }) => normalizeForSearch(name).includes(normalizeForSearch(clientName)))
  return (
    <section className="rl-blk">
      <h3 className="jn-h"><Tuile icone={User} teinte="v" />{isPt ? 'Cliente' : 'Client'}</h3>
      <div className="duo2">
        <Champ
          libelle={isPt ? 'Nome / Denominação social' : 'Nom / Raison sociale'} icone={User} couleur="v" type="text" autoComplete="off" required ref={nom}
          {...lier('clientName')} onChange={nommer} onBlur={quitterPour(compte.fermerSuggestionsClient)}
        >
          {clientsConnus.map(({ name }) => <option key={name} value={name} />)}
        </Champ>
        <Champ libelle={isPt ? 'Telefone' : 'Téléphone'} icone={Phone} couleur="t" type="tel" {...lier('clientPhone')} />
        <Champ libelle={isPt ? 'Email' : 'E-mail'} icone={Mail} couleur="t" type="email" {...lier('clientEmail')} />
        <Champ libelle={isPt ? 'Morada' : 'Adresse'} icone={MapPin} couleur="p" type="text" {...lier('clientAddress')} />
      </div>
      {!dansLaListe && (
        <Propositions
          libelle={isPt ? 'Clientes com um nome parecido' : 'Clients au nom proche'} proposees={suggestionsClient} fermer={compte.fermerSuggestionsClient}
          choisir={(client) => {
            toucher()
            compte.choisirClient(client)
            nom.current?.focus()
          }}
        />
      )}
    </section>
  )
}

/** Date, heures, lieu et motif de l'intervention. Les prestations de la société sont proposées sous le motif. */
export function BlocIntervention(bloc: Readonly<BlocProps>) {
  const isPt = useLocale() === 'pt'
  const { compte, toucher } = bloc
  const { suggestionsMotif, formulaire: { startTime = '', endTime = '' } } = compte
  const motif = useRef<HTMLTextAreaElement>(null)
  const lier = liaisons(bloc)
  const duree = dureeIntervention(startTime, endTime)
  return (
    <section className="rl-blk">
      <h3 className="jn-h"><Tuile icone={Wrench} teinte="a" />{isPt ? 'Detalhes da intervenção' : "Détails de l'intervention"}</h3>
      <div className="cb-g3">
        <Champ libelle={isPt ? 'Data' : 'Date'} icone={CalendarDays} couleur="b" type="date" required {...lier('interventionDate')} />
        <Champ libelle={isPt ? 'Hora de início' : 'Heure de début'} icone={Clock} couleur="b" type="time" {...lier('startTime')} />
        <Champ
          libelle={isPt ? 'Hora de fim' : 'Heure de fin'} icone={Clock} couleur="b" type="time" {...lier('endTime')}
          aide={duree && (isPt ? `Duração: ${duree}` : `Durée${INSECABLE}: ${duree}`)}
        />
      </div>
      <Champ
        libelle={isPt ? 'Morada da obra' : 'Adresse du chantier'} icone={MapPin} couleur="p" type="text"
        placeholder={isPt ? 'Morada da obra…' : 'Adresse du chantier…'} {...lier('siteAddress')}
      />
      <Champ
        genre="texte" libelle={isPt ? 'Motivo / Descrição do problema' : 'Motif / description du problème'} icone={Pencil} couleur="a" rows={2} required ref={motif}
        {...lier('motif')} onBlur={quitterPour(compte.fermerSuggestionsMotif)}
        onChange={(e) => {
          toucher()
          compte.saisirMotif(e.target.value)
        }}
      />
      <Propositions
        libelle={isPt ? 'Serviços propostos' : 'Prestations proposées'} proposees={suggestionsMotif} fermer={compte.fermerSuggestionsMotif}
        choisir={(prestation) => {
          toucher()
          compte.choisirMotif(prestation)
          motif.current?.focus()
        }}
      />
    </section>
  )
}

/** Travaux, matériaux et remarques. */
export function BlocTextes(bloc: Readonly<BlocProps>) {
  const isPt = useLocale() === 'pt'
  const { compte: { formulaire }, lectureSeule, saisir } = bloc
  const lier = liaisons(bloc)
  // Le rapport garde une liste : une ligne de texte, un élément.
  const lierLignes = (liste: ListeRapport) => ({
    value: formulaire[liste]?.join('\n') ?? '', readOnly: lectureSeule, onChange: (e: Ecriture) => saisir({ [liste]: e.target.value.split('\n') }),
  })
  return (
    <>
      <Champ genre="texte" libelle={isPt ? 'Trabalhos realizados' : 'Travaux réalisés'} icone={HardHat} couleur="y" rows={4} {...lierLignes('travaux')} />
      <Champ genre="texte" libelle={isPt ? 'Materiais utilizados' : 'Matériaux utilisés'} icone={Package} couleur="a" rows={3} {...lierLignes('materiaux')} />
      <div className="duo2">
        <Champ genre="texte" libelle={isPt ? 'Observações' : 'Observations'} icone={Eye} couleur="b" rows={3} {...lier('observations')} />
        <Champ genre="texte" libelle={isPt ? 'Recomendações' : 'Recommandations'} icone={Lightbulb} couleur="y" rows={3} {...lier('recommendations')} />
      </div>
    </>
  )
}

// ── Propositions sous un champ ───────────────────────────────────────────────

/** Les propositions partent quand le focus quitte leur champ, sauf vers elles. */
const quitterPour = (fermer: () => void) => ({ relatedTarget }: { relatedTarget: EventTarget | null }) => {
  if (!(relatedTarget instanceof Element && relatedTarget.closest('.chips'))) fermer()
}

interface PropositionsProps<P> {
  libelle: string
  proposees: readonly P[]
  choisir: (proposee: P) => void
  fermer: () => void
}

/** Noms connus proches de ce qui s'écrit au-dessus ; un appui prend le nom. */
function Propositions<P extends { name: string }>({ libelle, proposees, choisir, fermer }: Readonly<PropositionsProps<P>>) {
  // Deux prestations peuvent porter le même nom : il ne se propose qu'une fois.
  const parNom = new Map(proposees.map((proposee) => [proposee.name, proposee]))
  if (parNom.size === 0) return null
  return (
    <div className="chips" role="group" aria-label={libelle} onBlur={quitterPour(fermer)}>
      {[...parNom].map(([nom, proposee]) => (
        // Sans preventDefault, l'appui retirerait le focus au champ et la proposition partirait avant le clic.
        <button key={nom} type="button" className="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => choisir(proposee)}>{nom}</button>
      ))}
    </div>
  )
}
