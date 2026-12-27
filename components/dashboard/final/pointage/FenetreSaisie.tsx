'use client'

import { useState } from 'react'
import { CalendarDays, Clock, FileText, HardHat, Layers, User } from 'lucide-react'
import { toast } from 'sonner'
import { nomDuMembre, type SaisieDuPointage, type SaisiePointage } from '@/components/dashboard/btp/pointage/useSaisiePointage'
import { postesProposes } from '@/lib/btp/pointages-historique'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { nomCourt } from '../commun/formats'
import { nomDuRole } from '../commun/roles'
import { heuresEcrites, nomDeLEcran } from './lignes'

interface FenetreSaisieProps {
  formulaire: SaisiePointage
  numeros: ReadonlyMap<string, string>
}

type Defaut = 'personne' | 'date' | 'pause' | 'horaires' | 'refus'

const MESSAGES: Readonly<Record<Defaut, Readonly<{ pt: string; fr: string }>>> = {
  personne: { pt: 'Selecione um colaborador.', fr: 'Choisissez un collaborateur.' },
  date: { pt: 'Indique a data do registo.', fr: 'Indiquez la date du pointage.' },
  pause: { pt: 'A pausa é um número inteiro de minutos, 0 ou mais.', fr: 'La pause est un nombre entier de minutes, 0 ou plus.' },
  horaires: { pt: 'A saída tem de ser posterior à chegada, descontada a pausa.', fr: "Le départ doit être postérieur à l'arrivée, pause déduite." },
  refus: { pt: 'O registo não foi guardado.', fr: "Le pointage n'a pas été enregistré." },
}

/**
 * Ce qui manque à la saisie. Sans personne, les heures n'iraient à personne ; sans date, le serveur mettrait celle du jour ;
 * une pause négative ajouterait des heures ; un départ vide ou avant l'arrivée en enregistrerait zéro, que la paie
 * compterait tel quel.
 */
function defautDe({ employe, date, pauseMinutes }: SaisieDuPointage, heures: number): Defaut | undefined {
  if (!employe.trim()) return 'personne'
  if (!date) return 'date'
  if (!Number.isInteger(pauseMinutes) || pauseMinutes < 0) return 'pause'
  return heures > 0 ? undefined : 'horaires'
}

/** Un pointage saisi à la main par le gérant. Fermée sans enregistrer, la fenêtre rouverte rend la saisie. */
export default function FenetreSaisie({ formulaire, numeros }: Readonly<FenetreSaisieProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<Defaut>()
  const { saisie, heures, changer, fermer } = formulaire
  const comptees = heures > 0 && saisie.pauseMinutes >= 0
  const valider = async () => {
    const defaut = defautDe(saisie, heures)
    if (defaut) {
      setErreur(defaut)
      return
    }
    if (await formulaire.enregistrer()) toast.success(`${isPt ? 'Horas registadas:' : 'Heures enregistrées :'} ${saisie.employe}, ${heuresEcrites(heures)}`)
    else setErreur('refus')
  }
  return (
    <Fenetre
      icone={Clock} couleur="a" ecran={nomDeLEcran(isPt)} titre={isPt ? 'Registar manualmente' : 'Pointer manuellement'} action={isPt ? 'Registar' : 'Enregistrer'}
      erreur={erreur && MESSAGES[erreur][isPt ? 'pt' : 'fr']} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields" onChange={() => setErreur(undefined)}>
        <div className="duo2">
          <ChampPersonne formulaire={formulaire} changer={changer} enErreur={erreur === 'personne'} isPt={isPt} />
          <ChampFonction poste={saisie.poste} changer={changer} isPt={isPt} />
        </div>
        <div className="duo2">
          <ChampLieu formulaire={formulaire} changer={changer} numeros={numeros} isPt={isPt} />
          <Champ
            libelle={isPt ? 'Data' : 'Date'} icone={CalendarDays} couleur="b" type="date" required enErreur={erreur === 'date'} value={saisie.date}
            onChange={(e) => changer({ date: e.target.value })}
          />
        </div>
        <div className="cb-g3">
          <Champ
            libelle={isPt ? 'Chegada' : 'Arrivée'} icone={Clock} couleur="b" type="time" required enErreur={erreur === 'horaires' && !saisie.heureArrivee}
            value={saisie.heureArrivee} onChange={(e) => changer({ heureArrivee: e.target.value })}
          />
          <Champ
            libelle={isPt ? 'Saída' : 'Départ'} icone={Clock} couleur="b" type="time" required enErreur={erreur === 'horaires' && saisie.heureArrivee !== ''} value={saisie.heureDepart}
            onChange={(e) => changer({ heureDepart: e.target.value })}
          />
          <Champ
            libelle={isPt ? 'Pausa (min)' : 'Pause (min)'} icone={Clock} couleur="b" type="number" min={0} step={1} enErreur={erreur === 'pause'} value={saisie.pauseMinutes}
            onChange={(e) => changer({ pauseMinutes: Number(e.target.value) })}
          />
        </div>
        <Champ genre="texte" rows={2} libelle={isPt ? 'Notas' : 'Notes'} icone={FileText} couleur="a" value={saisie.notes} onChange={(e) => changer({ notes: e.target.value })} />
        <p className="cap" role="status">{isPt ? 'Horas:' : 'Heures :'} <b>{comptees ? heuresEcrites(heures) : '—'}</b></p>
      </div>
    </Fenetre>
  )
}

interface PartieProps {
  formulaire: SaisiePointage
  changer: (changements: Partial<SaisieDuPointage>) => void
  isPt: boolean
}

const choisir = (isPt: boolean) => <option value="">{isPt ? 'Selecionar' : 'Sélectionner'}</option>

/** La personne, parmi celles d'Équipes ; sans aucune fiche, son nom. */
function ChampPersonne({ formulaire: { saisie, membres, choisirMembre }, changer, enErreur, isPt }: Readonly<PartieProps & { enErreur: boolean }>) {
  const repere = { libelle: isPt ? 'Colaborador' : 'Collaborateur', icone: User, couleur: 'v', required: true, enErreur } as const
  if (membres.length === 0) return <Champ {...repere} value={saisie.employe} onChange={(e) => changer({ employe: e.target.value, membreId: '' })} />
  return (
    <Champ {...repere} genre="liste" value={saisie.membreId} onChange={(e) => choisirMembre(e.target.value)}>
      {choisir(isPt)}
      {membres.map((membre) => <option key={membre.id} value={membre.id}>{nomDuMembre(membre)}</option>)}
    </Champ>
  )
}

/** Choisir une personne remplit sa fonction par son type de compte, qui n'est pas dans la liste : il s'y ajoute. */
function ChampFonction({ poste, changer, isPt }: Readonly<Omit<PartieProps, 'formulaire'> & { poste: string }>) {
  const postes = postesProposes(isPt)
  const connue = poste === '' || postes.some(([valeur]) => valeur === poste)
  return (
    <Champ genre="liste" libelle={isPt ? 'Função' : 'Fonction'} icone={Layers} couleur="v" value={poste} onChange={(e) => changer({ poste: e.target.value })}>
      {choisir(isPt)}
      {!connue && <option value={poste}>{nomDuRole(poste, isPt)}</option>}
      {postes.map(([valeur, libelle]) => <option key={valeur} value={valeur}>{libelle}</option>)}
    </Champ>
  )
}

/** Le chantier, parmi ceux en cours ; s'il n'y en a aucun, son nom. */
function ChampLieu({ formulaire: { saisie, chantiers, choisirChantier }, changer, numeros, isPt }: Readonly<PartieProps & Pick<FenetreSaisieProps, 'numeros'>>) {
  const repere = { libelle: isPt ? 'Obra' : 'Chantier', icone: HardHat, couleur: 'y' } as const
  if (chantiers.length === 0) return <Champ {...repere} value={saisie.chantier} onChange={(e) => changer({ chantier: e.target.value, chantierId: '' })} />
  const choix = chantiers.map(({ id, titre }) => ({ id, nom: numeros.has(id) ? `${numeros.get(id)} · ${nomCourt(titre)}` : titre }))
    .sort((a, b) => a.nom.localeCompare(b.nom, undefined, { numeric: true }))
  return (
    <Champ {...repere} genre="liste" value={saisie.chantierId} onChange={(e) => choisirChantier(e.target.value)}>
      {choisir(isPt)}
      {choix.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
    </Champ>
  )
}
