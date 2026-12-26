'use client'

import { useState } from 'react'
import { Bell, CalendarDays, CalendarPlus, Clock, FileText, Flag, HardHat, Layers, MapPin, Pencil, Phone, Timer, User } from 'lucide-react'
import type { EvenementAEnvoyer } from '@/lib/btp/agenda-client'
import { instantRappel, LIMITES_AGENDA, OPTIONS_RAPPEL, STATUTS_EVENEMENT, TYPES_EVENEMENT, type StatutEvenement } from '@/lib/btp/agenda-regles'
import type { Artisan } from '@/lib/types'
import { Champ } from '../commun/Champ'
import { ClientsProposes } from '../commun/ClientsProposes'
import { Fenetre } from '../commun/Fenetre'
import { nomCourt } from '../commun/formats'
import { dire, dureeEnMots, rappelEnMots, TYPES } from './lignes'
import type { DonneesAgenda } from './useDonneesAgenda'
import { aCorriger, aEnvoyer, DUREES, useSaisieRendezVous, type ChampARevoir, type Duree, type SaisieRendezVous } from './useSaisieRendezVous'

interface FenetreRendezVousProps {
  depart: SaisieRendezVous
  /** Rendez-vous déjà enregistré ; sinon, création. */
  modification: boolean
  artisan: Artisan
  donnees: DonneesAgenda
  /** Rend le message du refus ; la fenêtre reste alors ouverte avec sa saisie. */
  enregistrer: (evenement: EvenementAEnvoyer) => Promise<string | undefined>
  /** Reçoit la saisie en cours : elle revient à la prochaine ouverture. */
  fermer: (saisie: SaisieRendezVous) => void
}

const STATUTS: Readonly<Record<StatutEvenement, { pt: string; fr: string }>> = {
  prevu: { pt: 'Previsto', fr: 'Prévu' }, fait: { pt: 'Feito', fr: 'Fait' }, annule: { pt: 'Anulado', fr: 'Annulé' },
}

/** Créer ou modifier un rendez-vous de la société. */
export default function FenetreRendezVous({ depart, modification, artisan, donnees, enregistrer, fermer }: Readonly<FenetreRendezVousProps>) {
  const { isPt, agendas, masques } = donnees
  const formulaire = useSaisieRendezVous(depart, modification)
  const { saisie, saisir, choisirType, choisirDuree } = formulaire
  const [refuse, setRefuse] = useState(false)
  const [refusDuServeur, setRefusDuServeur] = useState<string>()
  // Les fautes ne se disent qu'après un premier essai, puis suivent la correction.
  const faute = refuse ? aCorriger(saisie, isPt) : undefined
  const enErreur = (champ: ChampARevoir) => faute?.champ === champ
  const { type, agendaId, titre, qui, telephone, adresse, notes } = saisie
  const appel = type === 'rdv_telephone'

  const valider = async () => {
    setRefusDuServeur(undefined)
    setRefuse(true)
    if (aCorriger(saisie, isPt)) return
    setRefusDuServeur(await enregistrer(aEnvoyer(saisie)))
  }
  const [creer, modifier] = isPt ? ['Criar a marcação', 'Guardar'] : ['Créer le rendez-vous', 'Enregistrer']
  const [nouveau, aModifier] = isPt ? ['Nova marcação', 'Editar a marcação'] : ['Nouveau rendez-vous', 'Modifier le rendez-vous']
  return (
    <Fenetre
      icone={CalendarPlus} couleur="b" ecran="Agenda" titre={modification ? aModifier : nouveau} action={modification ? modifier : creer}
      erreur={faute?.message ?? refusDuServeur} fermer={() => fermer(saisie)} valider={valider}
    >
      <div className="dlg-fields">
        <div className="duo2">
          <Champ
            genre="liste" libelle="Agenda" icone={CalendarDays} couleur="b" value={agendaId ?? ''} onChange={(e) => saisir({ agendaId: e.target.value || null })}
            aide={agendaId && masques.has(agendaId) && (isPt ? 'Agenda oculta neste aparelho: a marcação não aparece nem dá lembrete aqui.' : 'Agenda masqué sur cet appareil : le rendez-vous ne se montrera pas et ne sonnera pas ici.')}
          >
            {agendas.length === 0 && <option value="">{isPt ? 'Agenda da empresa' : 'Agenda de la société'}</option>}
            {agendas.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
          </Champ>
          <Champ genre="liste" libelle={isPt ? 'Tipo' : 'Type'} icone={Layers} couleur="v" value={type} onChange={(e) => choisirType(e.target.value as SaisieRendezVous['type'])}>
            {TYPES_EVENEMENT.map((un) => <option key={un} value={un}>{dire(TYPES[un], isPt)}</option>)}
          </Champ>
        </div>
        <Champ
          libelle={isPt ? 'Assunto' : 'Objet'} icone={Pencil} couleur="a" required maxLength={LIMITES_AGENDA.titre} autoComplete="off" value={titre} enErreur={enErreur('titre')}
          onChange={(e) => saisir({ titre: e.target.value })}
        >
          <ObjetsProposes donnees={donnees} />
        </Champ>
        <Champ
          libelle={isPt ? 'Cliente ou interlocutor' : 'Client ou interlocuteur'} icone={User} couleur="v" maxLength={LIMITES_AGENDA.interlocuteur} autoComplete="off"
          placeholder={isPt ? 'Nome do cliente ou da pessoa' : 'Nom du client ou de la personne'} value={qui} onChange={(e) => saisir({ qui: e.target.value })}
        >
          <ClientsProposes artisan={artisan} />
        </Champ>
        <Moment saisie={saisie} saisir={saisir} choisirDuree={choisirDuree} enErreur={enErreur} isPt={isPt} />
        <div className="duo2">
          <Champ
            libelle={numeroEnMots(appel, isPt)} icone={Phone} couleur="t" type="tel" autoComplete="off" maxLength={LIMITES_AGENDA.telephone} value={telephone}
            onChange={(e) => saisir({ telephone: e.target.value })}
          />
          {!appel && (
            <Champ
              libelle={isPt ? 'Morada' : 'Adresse'} icone={MapPin} couleur="p" autoComplete="off" maxLength={LIMITES_AGENDA.adresse} value={adresse}
              onChange={(e) => saisir({ adresse: e.target.value })}
            />
          )}
        </div>
        <Suivi formulaire={formulaire} donnees={donnees} />
        <Champ genre="texte" rows={2} libelle={isPt ? 'Notas' : 'Notes'} icone={FileText} couleur="a" maxLength={LIMITES_AGENDA.notes} value={notes} onChange={(e) => saisir({ notes: e.target.value })} />
      </div>
    </Fenetre>
  )
}

function numeroEnMots(appel: boolean, isPt: boolean): string {
  if (appel) return isPt ? 'Número a ligar' : 'Numéro à appeler'
  return isPt ? 'Telefone' : 'Téléphone'
}

/** Objets déjà écrits dans l'agenda : une seule façon de nommer la même chose. */
function ObjetsProposes({ donnees: { evenements, isPt } }: Readonly<{ donnees: Pick<DonneesAgenda, 'evenements' | 'isPt'> }>) {
  const titres = [...new Set(evenements.map(({ titre }) => titre.trim()).filter(Boolean))]
  return titres.sort((a, b) => a.localeCompare(b, isPt ? 'pt' : 'fr')).map((titre) => <option key={titre} value={titre} />)
}

interface MomentProps {
  saisie: SaisieRendezVous
  saisir: (champs: Partial<SaisieRendezVous>) => void
  choisirDuree: (duree: Duree) => void
  enErreur: (champ: ChampARevoir) => boolean
  isPt: boolean
}

function Moment({ saisie: { date, heure, duree, heureFin }, saisir, choisirDuree, enErreur, isPt }: Readonly<MomentProps>) {
  return (
    <div className="cb-g3">
      <Champ libelle={isPt ? 'Data' : 'Date'} icone={CalendarDays} couleur="b" type="date" required value={date} enErreur={enErreur('date')} onChange={(e) => saisir({ date: e.target.value })} />
      <Champ
        libelle={isPt ? 'Hora' : 'Heure'} icone={Clock} couleur="b" type="time" required disabled={duree === 'jour'} value={duree === 'jour' ? '' : heure} enErreur={enErreur('heure')}
        onChange={(e) => saisir({ heure: e.target.value })}
      />
      <Champ genre="liste" libelle={isPt ? 'Duração' : 'Durée'} icone={Timer} couleur="b" value={duree} enErreur={enErreur('duree')} onChange={(e) => choisirDuree(e.target.value as Duree)}>
        <option value="auto">Auto</option>
        {DUREES.map((minutes) => <option key={minutes} value={minutes}>{dureeEnMots(minutes)}</option>)}
        <option value="jour">{isPt ? 'Dia inteiro' : 'Journée entière'}</option>
        <option value="autre">{isPt ? 'Outra duração' : 'Autre durée'}</option>
      </Champ>
      {duree === 'autre' && (
        <Champ libelle={isPt ? 'Hora de fim' : 'Heure de fin'} icone={Clock} couleur="b" type="time" required value={heureFin} enErreur={enErreur('heureFin')} onChange={(e) => saisir({ heureFin: e.target.value })} />
      )}
    </div>
  )
}

/** Chantier lié, rappel et statut. */
function Suivi({ formulaire, donnees }: Readonly<{ formulaire: ReturnType<typeof useSaisieRendezVous>; donnees: DonneesAgenda }>) {
  const { saisie, saisir, choisirRappel, choisirChantier } = formulaire
  const { isPt, chantiers } = donnees
  const { chantierId, rappelMinutes, statut } = saisie
  const ouverts = chantiers.filter((un) => un.chantierId === chantierId || (un.statut !== 'Annulé' && un.statut !== 'Terminé'))
  const rappels = rappelMinutes === null || OPTIONS_RAPPEL.includes(rappelMinutes) ? OPTIONS_RAPPEL : [...OPTIONS_RAPPEL, rappelMinutes]
  return (
    <div className="cb-g3">
      <Champ
        genre="liste" libelle={isPt ? 'Obra ligada' : 'Chantier lié'} icone={HardHat} couleur="y" value={chantierId}
        onChange={(e) => choisirChantier(chantiers.find((un) => un.chantierId === e.target.value))}
      >
        <option value="">{isPt ? 'Nenhuma' : 'Aucun'}</option>
        {/* Un chantier que ce compte ne voit pas reste lié. */}
        {chantierId && !ouverts.some((un) => un.chantierId === chantierId) && <option value={chantierId}>{isPt ? 'Obra não apresentada' : 'Chantier non affiché'}</option>}
        {ouverts.map(({ chantierId: id, client, titre }) => <option key={id} value={id}>{[client, nomCourt(titre)].filter(Boolean).join(' · ')}</option>)}
      </Champ>
      <Champ
        genre="liste" libelle={isPt ? 'Lembrete' : 'Rappel'} icone={Bell} couleur="y" value={rappelMinutes ?? ''} aide={rappelDejaPasse(saisie) && (isPt ? 'Esta hora já passou: não haverá aviso.' : "Cette heure est déjà passée : pas d'alerte.")}
        onChange={(e) => choisirRappel(e.target.value === '' ? null : Number(e.target.value))}
      >
        {rappels.map((minutes) => <option key={minutes ?? 'aucun'} value={minutes ?? ''}>{rappelEnMots(minutes, isPt)}</option>)}
      </Champ>
      <Champ genre="liste" libelle={isPt ? 'Estado' : 'Statut'} icone={Flag} couleur="b" value={statut} onChange={(e) => saisir({ statut: e.target.value as StatutEvenement })}>
        {STATUTS_EVENEMENT.map((un) => <option key={un} value={un}>{dire(STATUTS[un], isPt)}</option>)}
      </Champ>
    </div>
  )
}

/** Un rappel dont l'heure est passée ne sonnera jamais : mieux vaut le savoir avant d'enregistrer. */
function rappelDejaPasse(saisie: SaisieRendezVous): boolean {
  if (aCorriger({ ...saisie, titre: 'x' }, false)) return false
  const instant = instantRappel({ ...aEnvoyer(saisie), id: '', agendaId: '' })
  return instant !== null && instant.getTime() < Date.now()
}
