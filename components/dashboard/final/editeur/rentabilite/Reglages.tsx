import { useRef, useState } from 'react'
import { CalendarDays, ChevronDown, Clock, Euro, Percent, RefreshCw, Settings, Users, type LucideIcon } from 'lucide-react'
import { COUT_HORAIRE_PAR_DEFAUT, type AnalyseRentabilite, type Membre } from '@/hooks/dashboard/useAnalyseRentabilite'
import { Avatar } from '../../commun/Avatar'
import { Champ } from '../../commun/Champ'
import { COUPER } from '../../commun/classes'
import { Categorie, Role, Tuile, type RoleEquipe, type TeinteTuile } from '../../commun/Etiquettes'
import { euros } from '../../commun/formats'
import { nomDuRole } from '../../commun/roles'
import { Note } from '../../equipes/Note'
import { CHAMPS, dire, direLeManque, nomDuStatut, taux, type ChampDeLAnalyse, type Mots, type Refus, type SaisieDeLAnalyse, type valeursLues, type ValeurLue } from './textes'

interface ReglagesProps {
  analyse: AnalyseRentabilite
  lues: ReturnType<typeof valeursLues>
  saisie: SaisieDeLAnalyse
  changer: (champ: ChampDeLAnalyse, texte: string) => void
  refus: Refus | null
  /** Une personne cochée ou décochée : le refus affiché n'est plus d'actualité. */
  corriger: () => void
  isPt: boolean
}

/** Ce que l'utilisateur choisit avant l'analyse : les personnes, la durée, et les valeurs de la société s'il veut les changer. */
export function Reglages(props: Readonly<ReglagesProps>) {
  const { analyse, isPt } = props
  return (
    <>
      <Personnes {...props} />
      <div className="duo2">
        <Nombre champ="jours" icone={CalendarDays} couleur="b" obligatoire {...props} />
        <Nombre champ="heures" icone={Clock} couleur="b" obligatoire {...props} />
      </div>
      {!analyse.enLecture && <ValeursDeLaSociete analyse={analyse} lues={props.lues} isPt={isPt} />}
      <Ajuster {...props} />
    </>
  )
}

type NombreProps = Pick<ReglagesProps, 'saisie' | 'changer' | 'refus' | 'isPt'> & { champ: ChampDeLAnalyse; icone: LucideIcon; couleur: TeinteTuile; obligatoire?: boolean; exemple?: string }

function Nombre({ champ, icone, couleur, obligatoire = false, exemple, saisie, changer, refus, isPt }: Readonly<NombreProps>) {
  const { nom, min, max, pas } = CHAMPS[champ]
  return (
    <Champ
      libelle={dire(nom, isPt)} icone={icone} couleur={couleur} required={obligatoire} enErreur={refus?.champs.includes(champ)} placeholder={exemple}
      type="number" min={min} max={max} step={pas} inputMode="decimal" autoComplete="off" value={saisie[champ]} onChange={(e) => changer(champ, e.target.value)}
    />
  )
}

// ── Personnes ──────────────────────────────────────────────────────────────

const EQUIPE = {
  titre: { fr: 'Personnes sur le chantier', pt: 'Pessoas na obra' },
  chargement: { fr: "Chargement de l'équipe et des charges…", pt: 'A carregar a equipa e os custos…' },
  relecture: { fr: 'Chargement…', pt: 'A carregar…' },
  reessayer: { fr: 'Réessayer', pt: 'Tentar novamente' },
  vide: { fr: "Votre équipe est vide : l'analyse compte une personne. Indiquez son coût horaire dans « Ajuster les valeurs ».", pt: 'A equipa da empresa está vazia: a análise conta uma pessoa. Indique o custo por hora dela em «Ajustar os valores».' },
  // Aucune personne à cocher : la route compte une personne, au coût saisi.
  'non lue': { fr: "L'équipe n'a pas été lue : sans elle, l'analyse compte une personne, au coût horaire que vous saisissez.", pt: 'A equipa não foi lida: sem ela, a análise conta uma pessoa, com o custo por hora que indicar.' },
  ferme: { fr: "Vous n'avez pas accès à l'équipe : l'analyse compte une personne, au coût horaire que vous saisissez.", pt: 'Sem acesso à equipa: a análise conta uma pessoa, com o custo por hora que indicar.' },
} as const satisfies Record<string, Mots>

const nomDe = ({ prenom, nom }: Membre, isPt: boolean): string => [prenom, nom].filter(Boolean).join(' ') || (isPt ? 'Sem nome' : 'Sans nom')

function Personnes({ analyse, refus, corriger, isPt }: Readonly<Pick<ReglagesProps, 'analyse' | 'refus' | 'corriger' | 'isPt'>>) {
  const { membres, selectedMembreIds, toggleMembre, enLecture, etats } = analyse
  const titre = dire(EQUIPE.titre, isPt)
  const enTete = <span className="lbl jn-h"><Tuile icone={Users} teinte="v" />{titre}</span>
  if (enLecture && membres.length === 0) return <div className="fld">{enTete}<p className="cap" role="status">{dire(EQUIPE.chargement, isPt)}</p></div>
  if (membres.length === 0) {
    const pourquoi = etats.membres === 'non lue' || etats.membres === 'ferme' ? etats.membres : 'vide'
    return <div className="fld">{enTete}<p className="cap">{dire(EQUIPE[pourquoi], isPt)}</p></div>
  }
  const sansCout = membres.filter(({ id, cout_horaire }) => selectedMembreIds.has(id) && !cout_horaire).length
  return (
    <>
      <div className="fld">
        {enTete}
        <p className="cap">
          {isPt ? `${selectedMembreIds.size} de ${membres.length} marcadas` : `${selectedMembreIds.size} sur ${membres.length} cochées`}
          {etats.membres === 'incomplète' && ` · ${direLeManque(etats.membres, isPt)}`}
        </p>
        <div className="ck-l" role="group" aria-label={titre}>
          {membres.map((membre) => (
            <Personne
              key={membre.id} membre={membre} cochee={selectedMembreIds.has(membre.id)} enErreur={refus?.champs.includes('personnes')} isPt={isPt}
              cocher={() => { toggleMembre(membre.id); corriger() }}
            />
          ))}
        </div>
      </div>
      {sansCout > 0 && (
        <Note alerte>
          {isPt
            ? `Sem custo por hora na ficha: ${sansCout}. Cada uma destas pessoas conta a ${euros(COUT_HORAIRE_PAR_DEFAUT)}/h.`
            : `Sans coût horaire dans leur fiche : ${sansCout}. Chacune de ces personnes compte à ${euros(COUT_HORAIRE_PAR_DEFAUT)}/h.`}
        </Note>
      )}
    </>
  )
}

/** Un métier est un texte libre, dans une étiquette d'une seule ligne : trop long pour sa carte, il se termine par « … » et se lit au survol. */
const METIER = { maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis' } as const

function Personne({ membre, cochee, enErreur, cocher, isPt }: Readonly<{ membre: Membre; cochee: boolean; enErreur?: boolean; cocher: () => void; isPt: boolean }>) {
  const nom = nomDe(membre, isPt)
  const type = (membre.type_compte || 'ouvrier') as RoleEquipe
  // Un ouvrier se reconnaît à sa spécialité, les autres à leur fonction, comme dans Équipes.
  const metier = (type === 'ouvrier' && (membre.role_perso || membre.poste)) || nomDuRole(type, isPt)
  const cout = membre.cout_horaire ? `${euros(membre.cout_horaire)}/h` : dire({ fr: 'coût non saisi', pt: 'custo por preencher' }, isPt)
  return (
    <label className="ck-c jn-pe">
      <Avatar nom={nom} className="mg-av" />
      <input type="checkbox" checked={cochee} aria-invalid={enErreur || undefined} onChange={cocher} />
      <span style={COUPER}>
        <b>{nom}</b>
        <small><Role type={type}><span style={METIER} title={metier}>{metier}</span></Role><span>{cout}</span></small>
      </span>
    </label>
  )
}

// ── Valeurs de la société ──────────────────────────────────────────────────

const ORIGINES = {
  cout: { nom: { fr: 'Coût horaire, hors charges', pt: 'Custo por hora, sem encargos' }, personnes: { fr: 'moyenne des personnes cochées', pt: 'média das pessoas marcadas' }, société: { fr: 'vos réglages', pt: 'definições da empresa' }, défaut: { fr: 'valeur par défaut du logiciel', pt: 'valor predefinido do software' } },
  taux: { nom: { fr: 'Charges patronales', pt: 'Encargos patronais' }, personnes: { fr: '', pt: '' }, société: { fr: 'vos réglages', pt: 'definições da empresa' }, défaut: { fr: 'taux habituel de ce statut', pt: 'taxa habitual desta forma jurídica' } },
} as const

/** D'où viennent les valeurs retenues quand rien n'est tapé. */
function ValeursDeLaSociete({ analyse, lues, isPt }: Readonly<Pick<ReglagesProps, 'analyse' | 'lues' | 'isPt'>>) {
  const bloc = useRef<HTMLDivElement>(null)
  const nom = isPt ? 'Valores da empresa' : 'Valeurs de votre société'
  const ligne = (champ: 'cout' | 'taux', ecrire: (valeur: number) => string) => {
    const lue = lues[champ]
    const { nom: libelle, ...origines } = ORIGINES[champ]
    if ('manque' in lue) return { nom: dire(libelle, isPt), valeur: direLeManque(lue.manque, isPt) }
    return { nom: `${dire(libelle, isPt)} (${dire(origines[lue.origine], isPt)})`, valeur: ecrire(lue.valeur) }
  }
  const lignes = [
    { nom: isPt ? 'Forma jurídica' : 'Statut juridique', valeur: nomDuStatut(analyse.statutJuridique, isPt) },
    ligne('cout', (valeur) => `${euros(valeur)}/h`),
    ligne('taux', taux),
    { nom: isPt ? 'Custos fixos do mês' : 'Charges fixes du mois', valeur: chargesFixes(lues.fixes, isPt) },
  ]
  const nonLue = Object.values(analyse.etats).includes('non lue')
  return (
    <div className="fld" role="group" aria-label={nom} tabIndex={-1} ref={bloc}>
      <span className="lbl jn-h"><Tuile icone={Euro} teinte="g" />{nom}</span>
      <div className="cb-dec-l">
        {lignes.map(({ nom: libelle, valeur }) => valeur && <div key={libelle}><span>{libelle}</span><b>{valeur}</b></div>)}
      </div>
      {nonLue && (
        <div className="cb-acoes">
          {/* Le bouton disparaît une fois tout lu : le focus reste sur le bloc, dans la fenêtre. */}
          <button type="button" className="btn btn-sm" onClick={() => { bloc.current?.focus(); analyse.relire() }}>
            <RefreshCw className="i" aria-hidden="true" />{analyse.enRelecture ? dire(EQUIPE.relecture, isPt) : dire(EQUIPE.reessayer, isPt)}
          </button>
        </div>
      )}
    </div>
  )
}

function chargesFixes(lue: ValeurLue, isPt: boolean): string {
  if ('manque' in lue) return direLeManque(lue.manque, isPt)
  if (lue.valeur === 0) return isPt ? 'nenhum registado' : 'aucune enregistrée'
  return euros(lue.valeur)
}

/** Valeurs à changer pour cette analyse seulement, repliées ; la valeur lue sert d'exemple. */
function Ajuster({ lues, ...props }: Readonly<ReglagesProps>) {
  const { saisie, refus, isPt } = props
  const [deplie, setDeplie] = useState(false)
  // Un champ refusé ne reste pas caché : la fenêtre y mène le curseur.
  const [vu, setVu] = useState(refus)
  if (vu !== refus) {
    setVu(refus)
    if (refus?.champs.some((champ) => champ === 'cout' || champ === 'taux' || champ === 'fixes')) setDeplie(true)
  }
  const changees = (['cout', 'taux', 'fixes'] as const).filter((champ) => saisie[champ] !== '').length
  const exemple = (lue: ValeurLue): string => ('valeur' in lue ? String(Math.round(lue.valeur * 100) / 100).replaceAll('.', ',') : '')
  return (
    <details className="es-adv" open={deplie} onToggle={(e) => setDeplie(e.currentTarget.open)} onInvalidCapture={() => setDeplie(true)}>
      {/* tabIndex : sans lui, la garde du focus des fenêtres ne compte pas ce titre parmi les commandes, et Tab sauterait les champs et « Analyser ». */}
      <summary tabIndex={0}>
        <Tuile icone={Settings} teinte={changees > 0 ? 'a' : 'm'} />
        <span>{isPt ? 'Ajustar os valores' : 'Ajuster les valeurs'}</span>
        <Categorie teinte={changees > 0 ? 'amber' : 'grey'}>{changees > 0 ? `${changees}/3` : dire({ fr: 'facultatif', pt: 'opcional' }, isPt)}</Categorie>
        <ChevronDown className="i chv" aria-hidden="true" />
      </summary>
      <div className="es-advb">
        <div className="cb-g3">
          <Nombre champ="cout" icone={Euro} couleur="g" exemple={exemple(lues.cout)} {...props} />
          <Nombre champ="taux" icone={Percent} couleur="y" exemple={exemple(lues.taux)} {...props} />
          <Nombre champ="fixes" icone={Euro} couleur="g" exemple={exemple(lues.fixes)} {...props} />
        </div>
      </div>
    </details>
  )
}
