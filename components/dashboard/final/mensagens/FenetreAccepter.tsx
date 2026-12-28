import { useState } from 'react'
import { AlertTriangle, CalendarDays, CalendarPlus, ClipboardList, Clock, Info, Timer } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourEnBref } from '../agenda/lignes'
import { Champ } from '../commun/Champ'
import { couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { INSECABLE } from '../commun/formats'
import { chevauchement, heureA, touteLaJournee, type Occupation } from './creneaux'
import { estPassee } from './dates'
import { jourNonTravaille, type Ordre } from './ordre'
import { creneauEnMots, DUREE_DE_DEPART, DUREES, type Duree } from './textes'
import type { Creneaux } from './useCreneaux'

interface FenetreAccepterProps {
  ordre: Ordre
  creneaux: Creneaux
  /** Heure déjà choisie dans la fiche, ou première heure libre ; vide sans heure à proposer. */
  heureChoisie: string
  /** Ouverte pour saisir une heure qui n'est pas proposée. */
  autreHeure: boolean
  /** Rend ce qu'il faut dire si rien n'est enregistré. */
  accepter: (ordre: Ordre, heure: string, duree: Duree) => Promise<string | undefined>
  fermer: () => void
  isPt: boolean
}

const AUTRE = 'autre'
/** Heure posée d'avance dans l'agenda quand l'ordre arrive. */
const HEURE_DE_DEPART = '09:00'

function rendezVousDejaNote(pris: Occupation, isPt: boolean): string {
  if (touteLaJournee(pris)) return isPt ? 'Já existe uma marcação para o dia inteiro na agenda.' : "Un rendez-vous occupe déjà toute la journée dans l'agenda."
  const [debut, fin] = [heureA(pris.debut), heureA(pris.fin)]
  return isPt ? `Já existe uma marcação na agenda das ${debut} às ${fin}.` : `Un rendez-vous est déjà noté dans l'agenda de ${debut} à ${fin}.`
}

/** Ce que l'agenda ou le calendrier dit de ce jour ; rien n'interdit d'accepter quand même. */
function avertissements(ordre: Ordre, { occupations, absent }: Creneaux, heure: string, { minutes }: Duree, isPt: boolean): string[] {
  const dits: string[] = []
  if (ordre.date && estPassee(ordre.date, new Date())) dits.push(isPt ? 'A data pretendida já passou. Combine outra data na conversa, se for preciso.' : "La date souhaitée est passée. Convenez d'une autre date dans la conversation si besoin.")
  const ferme = jourNonTravaille(ordre, isPt)
  if (ferme) dits.push(isPt ? `O dia pretendido não é dia útil: ${ferme}.` : `Le jour demandé n'est pas travaillé${INSECABLE}: ${ferme}.`)
  if (absent) dits.push(isPt ? 'A agenda indica uma ausência nesse dia.' : "L'agenda indique une absence ce jour-là.")
  const pris = occupations && heure ? chevauchement(occupations, heure, minutes) : undefined
  if (pris) dits.push(rendezVousDejaNote(pris, isPt))
  return dits
}

/** Accepter un ordre : à quelle heure, pour combien de temps. Le jour est celui que demande le donneur d'ordre. */
export function FenetreAccepter({ ordre, creneaux, heureChoisie, autreHeure, accepter, fermer, isPt }: Readonly<FenetreAccepterProps>) {
  const { icone, teinte } = ordre.metier
  const [choisie, setChoisie] = useState(autreHeure ? AUTRE : undefined)
  const [saisie, setSaisie] = useState(HEURE_DE_DEPART)
  const [idDuree, setIdDuree] = useState(DUREE_DE_DEPART.id)
  const [erreur, setErreur] = useState<string>()
  const { enLecture } = creneaux
  const choix = choisie ?? (heureChoisie || AUTRE)
  // L'agenda relu pendant la saisie ne retire pas l'heure cochée.
  const heures = choix === AUTRE || creneaux.heures.includes(choix) ? creneaux.heures : [...creneaux.heures, choix].sort((a, b) => a.localeCompare(b))
  // Rien à saisir ni à confirmer tant que l'agenda n'a pas dit quelles heures sont libres.
  const attend = enLecture && choisie === undefined
  const autre = choix === AUTRE && !attend
  const heure = choix === AUTRE ? saisie : choix
  const duree = DUREES.find(({ id }) => id === idDuree) ?? DUREE_DE_DEPART
  const jour = ordre.date ? jourEnBref(dateDeCle(ordre.date), isPt) : ''

  const valider = async () => {
    if (!heure) return setErreur(isPt ? 'Indique a hora de chegada.' : "Indiquez l'heure d'arrivée.")
    setErreur(await accepter(ordre, heure, duree))
  }
  return (
    <Fenetre
      ecran={isPt ? 'Mensagens' : 'Messages'} titre={isPt ? 'Aceitar a ordem de serviço' : "Accepter l'ordre de service"} icone={ClipboardList} couleur="y"
      action={isPt ? 'Confirmar e bloquear agenda' : "Confirmer et bloquer l'agenda"} avecAnnuler pret={!attend} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="jn-cx">
        <Tuile icone={icone} teinte={teinte} grande />
        <span className="c2"><b style={couperUnMotLong(ordre.titre)}>{ordre.titre}</b><small style={couperUnMotLong(ordre.adresse)}>{ordre.adresse}</small></span>
        {jour && <span className="jn-d am"><CalendarDays className="i" aria-hidden="true" />{jour}</span>}
      </div>
      <h4 className="fc-h"><Tuile icone={CalendarDays} teinte="v" /><span>{isPt ? 'Quando?' : `Quand${INSECABLE}?`}</span></h4>
      <div className="dlg-fields">
        {heures.length > 0 && <HeuresLibres jour={jour} heures={heures} choix={choix} choisir={setChoisie} isPt={isPt} />}
        {enLecture && <p className="cap" role="status">{isPt ? 'A consultar a agenda…' : "Lecture de l'agenda…"}</p>}
        {autre && (
          <Champ
            type="time" required icone={Clock} couleur="b" libelle={isPt ? 'Hora de chegada' : "Heure d'arrivée"}
            enErreur={erreur !== undefined && !saisie} value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
          />
        )}
        <Champ genre="liste" icone={Timer} couleur="b" libelle={isPt ? 'Duração estimada' : 'Durée estimée'} value={idDuree} onChange={(e) => setIdDuree(e.target.value)}>
          {DUREES.map(({ id, pt, fr }) => <option key={id} value={id}>{isPt ? pt : fr}</option>)}
        </Champ>
        {heure && !attend && <p className="cap" role="status">{isPt ? 'Tempo reservado:' : `Créneau bloqué${INSECABLE}:`} <b>{creneauEnMots(heure, duree, isPt)}</b></p>}
        {avertissements(ordre, creneaux, heure, duree, isPt).map((phrase) => <p key={phrase} className="jn-nt"><AlertTriangle className="i" aria-hidden="true" /><span>{phrase}</span></p>)}
        {creneaux.occupations === null && !enLecture && (
          <p className="jn-nt"><Info className="i" aria-hidden="true" /><span>{isPt ? 'A agenda da empresa não foi consultada: confirme que a hora está livre.' : "L'agenda de la société n'a pas été consulté : vérifiez que l'heure est libre."}</span></p>
        )}
      </div>
    </Fenetre>
  )
}

interface HeuresLibresProps {
  jour: string
  heures: readonly string[]
  choix: string
  choisir: (choix: string) => void
  isPt: boolean
}

function HeuresLibres({ jour, heures, choix, choisir, isPt }: Readonly<HeuresLibresProps>) {
  return (
    <div className="os-vg" role="radiogroup" aria-label={isPt ? 'Hora de chegada' : "Heure d'arrivée"}>
      {heures.map((libre) => (
        <label key={libre} className="os-vl">
          <input type="radio" name="os-v" checked={choix === libre} onChange={() => choisir(libre)} />
          <b>{jour}</b><span>{libre}</span><small>{isPt ? 'dia pedido' : 'jour demandé'}</small>
        </label>
      ))}
      <label className="os-vl">
        <input type="radio" name="os-v" checked={choix === AUTRE} onChange={() => choisir(AUTRE)} />
        <b>{isPt ? 'Outra hora' : 'Autre heure'}</b><span><CalendarPlus className="i" aria-hidden="true" /></span><small>{isPt ? 'à escolha' : 'à choisir'}</small>
      </label>
    </div>
  )
}
