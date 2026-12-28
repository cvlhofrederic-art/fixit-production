'use client'

import type { ReactNode } from 'react'
import { FileText, Landmark, Lock, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { LigneDevisPlanifiable } from '@/lib/btp/gantt-taches-devis'
import type { ManqueDeLignes } from '@/hooks/dashboard/useNouvelleTache'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { Champ } from '../commun/Champ'
import { apostropheDroite } from '../commun/formats'
import type { FormulaireTache } from './useFormulaireTache'

/** Désignation montrée au plus : une liste ne passe pas à la ligne. */
const LONGUEUR = 100

interface LigneDuDevisProps {
  formulaire: FormulaireTache
  enErreur: boolean
  ouvrirChantier?: (id: string) => void
  fermer: () => void
}

/** Choix de la ligne du devis que la tâche planifie ; sans ligne à choisir, pourquoi, et où le régler. */
export default function LigneDuDevis({ formulaire, enErreur, ouvrirChantier, fermer }: Readonly<LigneDuDevisProps>) {
  const isPt = useLocale() === 'pt'
  const { saisie, devis, lignes, dejaPlanifiee, enChargement, manque, messageDuServeur, relireLesDevis, modifier } = formulaire
  const libelle = isPt ? 'Linha do orçamento' : 'Ligne du devis'
  if (manque) {
    return (
      <Avis
        libelle={libelle} icone={manque === 'aucun_droit' ? Lock : TriangleAlert} verrou={manque === 'aucun_droit'}
        texte={raisonDuManque(manque, messageDuServeur, isPt)}
      >
        {manque === 'erreur' && (
          <button type="button" className="btn btn-sm" onClick={relireLesDevis}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        )}
        {manque === 'aucun_devis' && ouvrirChantier && (
          <button type="button" className="btn btn-sm" onClick={() => { fermer(); ouvrirChantier(saisie.chantierId) }}>
            <Landmark className="i" aria-hidden="true" />{isPt ? 'Associar um orçamento em Obras' : 'Associer un devis dans Chantiers'}
          </button>
        )}
      </Avis>
    )
  }
  const nomDe = (ligne: LigneDevisPlanifiable) => {
    const { description, quantite } = ligne
    const nom = description.length > LONGUEUR ? `${description.slice(0, LONGUEUR - 1)}…` : description
    return [quantite ? `${nom} (${quantite})` : nom, dejaPlanifiee(ligne) && (isPt ? 'já planeada' : 'déjà planifiée')].filter(Boolean).join(' · ')
  }
  return (
    <Champ
      genre="liste" libelle={libelle} icone={FileText} couleur="b" enErreur={enErreur} value={saisie.ligne} disabled={enChargement}
      onChange={(e) => modifier({ ligne: e.target.value })}
    >
      <option value="">{invite(enChargement, lignes.every(dejaPlanifiee), isPt)}</option>
      {devis.filter((unDevis) => unDevis.lignes.length > 0).map(({ id, numero, lignes: sesLignes }) => (
        <optgroup key={id} label={numero || (isPt ? 'Orçamento sem número' : 'Devis sans numéro')}>
          {sesLignes.map((ligne) => <option key={ligne.cle} value={ligne.cle}>{nomDe(ligne)}</option>)}
        </optgroup>
      ))}
    </Champ>
  )
}

const MESSAGES: Readonly<Record<ManqueDeLignes, { pt: string; fr: string }>> = {
  erreur: { pt: 'Não foi possível ler os orçamentos desta obra.', fr: "Les devis de ce chantier n'ont pas pu être lus." },
  aucun_droit: {
    pt: 'A sua função na empresa não dá acesso aos orçamentos: peça ao gerente para planear esta tarefa.',
    fr: "Votre fonction dans l'entreprise ne donne pas accès aux devis : demandez au gérant de planifier cette tâche.",
  },
  devis_sans_ligne: { pt: 'Os orçamentos desta obra não têm linhas.', fr: "Les devis de ce chantier n'ont aucune ligne." },
  aucun_devis: {
    pt: 'Esta obra não tem nenhum orçamento associado: as tarefas são criadas a partir das linhas de um orçamento.',
    fr: "Ce chantier n'a aucun devis associé : les tâches sont créées à partir des lignes d'un devis.",
  },
}

/** Un refus que le serveur explique se dit avec ses mots. */
function raisonDuManque(manque: ManqueDeLignes, messageDuServeur: string | undefined, isPt: boolean): string {
  if (manque === 'erreur' && messageDuServeur) return apostropheDroite(messageDuServeur)
  return MESSAGES[manque][isPt ? 'pt' : 'fr']
}

/** Ce que dit la liste tant qu'aucune ligne n'est choisie. */
function invite(enChargement: boolean, toutesPlanifiees: boolean, isPt: boolean): string {
  if (enChargement) return isPt ? 'A carregar os orçamentos…' : 'Chargement des devis…'
  if (toutesPlanifiees) return isPt ? 'Todas as linhas já estão planeadas' : 'Toutes les lignes sont déjà planifiées'
  return isPt ? 'Escolher uma linha…' : 'Choisir une ligne…'
}

interface AvisProps { libelle: string; icone: LucideIcon; verrou: boolean; texte: string; children: ReactNode }

/** À la place de la liste : pourquoi aucune ligne ne peut être choisie. */
const Avis = ({ libelle, icone: Icone, verrou, texte, children }: Readonly<AvisProps>) => (
  <div className="fld">
    <span className="lbl">{libelle}</span>
    <div className={classes('tf-aviso', verrou && 'lock')} role="status">
      <p><Icone className="i" aria-hidden="true" /><span>{texte}</span></p>
      {children}
    </div>
  </div>
)
