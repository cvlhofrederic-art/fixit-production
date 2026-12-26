'use client'

import { useState } from 'react'
import { BriefcaseBusiness, FilePenLine, Layers, Mail, Percent, Phone, Trash2, User, UserX, Users } from 'lucide-react'
import type { MembresBtp } from '@/hooks/dashboard/useMembresBtp'
import { contratsPossibles, type EquipeBTP, type TypeCompte, type TypeContrat } from '@/lib/btp/equipes'
import { changerTypeCompte, type SaisieMembre } from '@/lib/btp/fiche-membre'
import { partDuCapitalDemandee, statutDuGerant } from '@/lib/btp/statut-gerant'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { nomDuRole } from '../commun/roles'
import DonneesFinancieres from './DonneesFinancieres'
import { nomDe, nomDeLEquipe, nomDuContratFinal, TYPES_DE_COMPTE } from './lignes'
import { Note } from './Note'

/** Le serveur, ou le réseau, a refusé ; la raison s'affiche à part. */
export const ECHEC = {
  pt: 'Nada foi guardado. O que escreveu continua aqui: tente novamente.',
  fr: "Rien n'a été enregistré. Votre saisie est toujours là : réessayez.",
} as const

interface FenetreMembreProps {
  fiche: MembresBtp
  equipes: readonly EquipeBTP[]
  /** Faux : des équipes manquent peut-être à la liste (non lue, ou coupée par le serveur). */
  equipesEntieres: boolean
  enregistree: (creation: boolean, nom: string) => void
  fermer: () => void
  desactiver: () => Promise<void>
  supprimer: () => void
}


/** Fenêtre « Nouveau membre » ou fiche d'une personne. Fermée sans enregistrer, elle garde la saisie pour la fois suivante. */
export default function FenetreMembre({ fiche, equipes, equipesEntieres, enregistree, fermer, desactiver, supprimer }: Readonly<FenetreMembreProps>) {
  const isPt = useLocale() === 'pt'
  const { membreOuvert, saisie, setSaisie, societe } = fiche
  const [erreur, setErreur] = useState<{ champ: keyof typeof MANQUE; message: string }>()
  const [enDesactivation, setEnDesactivation] = useState(false)
  const saisir = (champs: Partial<SaisieMembre>) => {
    setErreur(undefined)
    setSaisie((actuelle) => ({ ...actuelle, ...champs }))
  }

  const valider = async () => {
    const resultat = await fiche.enregistrer()
    if (resultat.ok) return enregistree(!membreOuvert, nomDe({ prenom: saisie.prenom.trim(), nom: saisie.nom.trim() }, isPt))
    const { raison } = resultat
    setErreur({ champ: raison, message: MANQUE[raison][isPt ? 'pt' : 'fr'] })
  }
  const auClicDesactiver = async () => {
    setEnDesactivation(true)
    await desactiver()
    setEnDesactivation(false)
  }

  const nom = membreOuvert ? nomDe(membreOuvert, isPt) : ''
  const entete = membreOuvert
    ? { avatar: <Avatar nom={nom} className="dlg-av" />, titre: `${isPt ? 'Ficha de' : 'Fiche de'} ${nom}` }
    : { icone: User, couleur: 'v' as const, titre: isPt ? 'Novo membro' : 'Nouveau membre' }
  return (
    <Fenetre {...entete} ecran={isPt ? 'Equipas' : 'Équipes'} large action={isPt ? 'Guardar' : 'Enregistrer'} pret={!enDesactivation} erreur={erreur?.message} fermer={fermer} valider={valider}>
      <div className="dlg-fields cb-f">
        <div className="duo2">
          <Champ
            libelle={isPt ? 'Primeiro nome' : 'Prénom'} icone={User} couleur="v" required autoComplete="off" enErreur={erreur?.champ === 'prenom'}
            value={saisie.prenom} onChange={(e) => saisir({ prenom: e.target.value })}
          />
          <Champ
            libelle={isPt ? 'Apelido' : 'Nom'} icone={User} couleur="v" required autoComplete="off" enErreur={erreur?.champ === 'nom'}
            value={saisie.nom} onChange={(e) => saisir({ nom: e.target.value })}
          />
        </div>
        <div className="duo2">
          <Champ
            genre="liste" libelle={isPt ? 'Tipo de conta' : 'Type de compte'} icone={Layers} couleur="v" value={saisie.typeCompte}
            onChange={(e) => { setErreur(undefined); setSaisie(changerTypeCompte(saisie, e.target.value as TypeCompte, societe)) }}
          >
            {TYPES_DE_COMPTE.map((type) => <option key={type} value={type}>{nomDuRole(type, isPt)}</option>)}
          </Champ>
          <Champ
            genre="liste" libelle={isPt ? 'Contrato' : 'Contrat'} icone={FilePenLine} couleur="a" value={saisie.type_contrat} disabled={saisie.typeCompte === 'gerant'}
            onChange={(e) => saisir({ type_contrat: e.target.value as TypeContrat })}
          >
            {contratsPossibles(saisie.typeCompte).map((contrat) => <option key={contrat} value={contrat}>{nomDuContratFinal(contrat, societe.pays, isPt)}</option>)}
          </Champ>
        </div>
        {/* Toujours là, même vide : la maquette y garde un écart entre les deux rangées. */}
        <div>{saisie.typeCompte === 'gerant' && <StatutSocial fiche={fiche} saisir={saisir} />}</div>
        <div className="duo2">
          <Champ
            libelle={isPt ? 'Função / Especialidade' : 'Fonction / Spécialité'} icone={Layers} couleur="v" autoComplete="off"
            value={saisie.rolePerso} onChange={(e) => saisir({ rolePerso: e.target.value })}
          />
          <ChampEquipe fiche={fiche} equipes={equipes} equipesEntieres={equipesEntieres} saisir={saisir} />
        </div>
        <div className="duo2">
          <Champ
            libelle={isPt ? 'Telefone' : 'Téléphone'} icone={Phone} couleur="t" type="tel" autoComplete="off"
            value={saisie.telephone} onChange={(e) => saisir({ telephone: e.target.value })}
          />
          <Champ libelle="E-mail" icone={Mail} couleur="t" type="email" autoComplete="off" value={saisie.email} onChange={(e) => saisir({ email: e.target.value })} />
        </div>
        <DonneesFinancieres fiche={fiche} />
        <label className="ob-chk">
          <input type="checkbox" checked={saisie.actif} onChange={(e) => saisir({ actif: e.target.checked })} />
          <span>{isPt ? 'Membro ativo' : 'Membre actif'}</span>
        </label>
        {membreOuvert && <Departs enCours={fiche.enEnregistrement || enDesactivation} desactiver={() => { void auClicDesactiver() }} supprimer={supprimer} />}
      </div>
    </Fenetre>
  )
}

/** Désactiver garde la fiche et ses heures ; supprimer est sans retour. */
function Departs({ enCours, desactiver, supprimer }: Readonly<{ enCours: boolean; desactiver: () => void; supprimer: () => void }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="cb-acoes">
      <button type="button" className="btn btn-sm" disabled={enCours} onClick={desactiver}><UserX className="i" aria-hidden="true" />{isPt ? 'Desativar' : 'Désactiver'}</button>
      <button type="button" className="btn btn-sm del" disabled={enCours} onClick={supprimer}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Eliminar' : 'Supprimer'}</button>
    </div>
  )
}

const MANQUE = {
  prenom: { pt: 'Indique o primeiro nome.', fr: 'Indiquez le prénom.' },
  nom: { pt: 'Indique o apelido.', fr: 'Indiquez le nom.' },
  refus: ECHEC,
} as const

type Saisir = (champs: Partial<SaisieMembre>) => void

/** Équipe choisie dans la fiche. Une personne peut aussi être cochée dans celle d'une équipe : le champ le dit, sans pouvoir le changer. */
function ChampEquipe({ fiche: { membreOuvert, saisie: { equipeId } }, equipes, equipesEntieres, saisir }: Readonly<Pick<FenetreMembreProps, 'fiche' | 'equipes' | 'equipesEntieres'> & { saisir: Saisir }>) {
  const isPt = useLocale() === 'pt'
  const citeePar = equipes.filter(({ id, membreIds }) => id !== equipeId && membreOuvert !== null && membreIds.includes(membreOuvert.id))
  const noms = citeePar.map((equipe) => nomDeLEquipe(equipe, isPt)).join(', ')
  const aide = isPt ? `Também na ficha da equipa: ${noms}` : `Aussi dans la fiche de l'équipe : ${noms}`
  const inconnue = equipeId !== '' && !equipes.some(({ id }) => id === equipeId)
  return (
    <Champ
      genre="liste" libelle={isPt ? 'Equipa' : 'Équipe'} icone={Users} couleur="v" value={equipeId} onChange={(e) => saisir({ equipeId: e.target.value })}
      aide={noms ? aide : undefined}
    >
      <option value="">{isPt ? 'Sem equipa' : 'Sans équipe'}</option>
      {inconnue && <option value={equipeId}>{INTROUVABLE[equipesEntieres ? 'supprimee' : 'non lue'][isPt ? 'pt' : 'fr']}</option>}
      {equipes.map((equipe) => <option key={equipe.id} value={equipe.id}>{nomDeLEquipe(equipe, isPt)}</option>)}
    </Champ>
  )
}
/** Sans cette ligne, la liste montrerait « Sans équipe » alors que la fiche garde l'équipe. */
const INTROUVABLE = {
  supprimee: { pt: 'Equipa eliminada', fr: 'Équipe supprimée' },
  'non lue': { pt: 'Equipa não carregada', fr: 'Équipe non chargée' },
} as const

// ── Gérant ───────────────────────────────────────────────────────────────────

/** Le statut se déduit de la forme de la société et, en France, de la part du capital : il ne se choisit pas. */
function StatutSocial({ fiche: { saisie, societe }, saisir }: Readonly<{ fiche: MembresBtp; saisir: Saisir }>) {
  const isPt = useLocale() === 'pt'
  const { label_pt, label_fr, charges_estimees, fiche_de_paie, alerte, alerte_pt } = statutDuGerant(societe, saisie.detention_capital_percent)
  const charges = `${isPt ? 'Encargos estimados:' : 'Charges estimées :'} ${charges_estimees}`
  const sansPaie = isPt ? 'sem recibo de vencimento' : 'pas de fiche de paie'
  const alerteLegale = isPt ? alerte_pt : alerte
  return (
    <div className="cb-est">
      <b>{isPt ? 'Estatuto social do gerente' : 'Statut social du gérant'}</b>
      {partDuCapitalDemandee(societe) && (
        <Champ
          libelle={isPt ? '% do capital detido' : '% du capital détenu'} icone={Percent} couleur="y" type="number" min={0} max={100} step={1} inputMode="decimal"
          value={saisie.detention_capital_percent}
          onChange={(e) => saisir({ detention_capital_percent: Math.min(100, Math.max(0, Number.parseInt(e.target.value, 10) || 0)) })}
          aide={isPt ? 'Mais de 50 %: gerente maioritário, trabalhador independente. Este valor não fica guardado.' : 'Plus de 50 % : gérant majoritaire, travailleur non salarié (TNS). Cette valeur n\'est pas enregistrée.'}
        />
      )}
      <div className="jn-cx">
        <Tuile icone={BriefcaseBusiness} teinte="v" grande />
        <span className="c2"><b>{isPt ? label_pt : label_fr}</b><small>{fiche_de_paie ? charges : `${charges} · ${sansPaie}`}</small></span>
      </div>
      {alerteLegale && <Note alerte>{alerteLegale}</Note>}
    </div>
  )
}
