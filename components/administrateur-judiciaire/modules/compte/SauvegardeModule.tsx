'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { restaurerDemonstration } from '@/lib/administrateur-judiciaire/db/reset'
import { exporterBase, importerBase } from '@/lib/administrateur-judiciaire/db/sauvegarde'
import { lireStockagePersistant, type EtatStockagePersistant } from '@/lib/administrateur-judiciaire/db/stockage-persistant'
import {
  ErreurSauvegarde,
  LONGUEUR_MIN_PHRASE,
  MESSAGES_ERREUR_SAUVEGARDE,
  TAILLE_MAX_FICHIER,
} from '@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement'
import { MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'
import { rechargerPage } from '@/lib/administrateur-judiciaire/recharger'

/**
 * Sauvegarde de la base locale (groupe « Compte »). Décision du 16/12/2026 du responsable du projet ; note de sécurité
 * du 20/11/2026, points 3 et 5. Écran à valider par le référent métier (emplacement, libellés).
 *
 * Mode données réelles : état du stockage persistant, export de toute la base dans un fichier chiffré par une phrase de
 * passe, import d'une sauvegarde dans une base vide. Aucun bouton n'efface la base réelle.
 * Démonstration : ni export ni import ; « Restaurer la démonstration » remet à zéro la seule base de démonstration du
 * compte (le bandeau ne vide plus rien en changeant de mode).
 * Composants et classes existants du module seulement.
 */

const STOCKAGE: Record<EtatStockagePersistant, { genre: string; icone: string; titre: string; texte: string }> = {
  accorde: {
    genre: 'sage',
    icone: 'check',
    titre: 'Stockage persistant accordé par le navigateur',
    texte:
      'Le navigateur ne doit pas effacer la base locale de lui-même quand la place manque. Cela ne protège ni d’une panne du poste ni d’un effacement des données du site : exportez la base régulièrement.',
  },
  refuse: {
    genre: 'warn',
    icone: 'alert',
    titre: 'Le navigateur n’a pas accordé le stockage persistant',
    texte:
      'Si la place vient à manquer sur ce poste, le navigateur peut effacer la base locale sans prévenir. Exportez la base régulièrement et gardez le fichier hors de ce poste.',
  },
  indisponible: {
    genre: 'warn',
    icone: 'alert',
    titre: 'Ce navigateur ne permet pas de demander le stockage persistant',
    texte:
      'Si la place vient à manquer sur ce poste, le navigateur peut effacer la base locale sans prévenir. Exportez la base régulièrement et gardez le fichier hors de ce poste.',
  },
}

/**
 * Message d'un refus. Pour une donnée que la sauvegarde ne sait pas écrire, le message complet de l'erreur est affiché :
 * il situe la donnée (nom de la table, identifiant technique de la ligne, nom du champ), sans en donner la valeur.
 */
const messageErreur = (erreur: unknown, parDefaut: string): string => {
  if (!(erreur instanceof ErreurSauvegarde)) return parDefaut
  return erreur.code === 'donnee_non_prise_en_charge' ? erreur.message : MESSAGES_ERREUR_SAUVEGARDE[erreur.code]
}

/** Propose au navigateur d'enregistrer le fichier (même procédé que l'export de la fiche 360). */
function telecharger(nomFichier: string, contenu: string): void {
  const lien = document.createElement('a')
  lien.href = URL.createObjectURL(new Blob([contenu], { type: 'application/json' }))
  lien.download = nomFichier
  lien.click()
  URL.revokeObjectURL(lien.href)
}

function EtatStockage() {
  const [etat, setEtat] = useState<EtatStockagePersistant | null>(null)

  useEffect(() => {
    let monte = true
    void lireStockagePersistant().then((lu) => {
      if (monte) setEtat(lu)
    })
    return () => {
      monte = false
    }
  }, [])

  if (!etat) return null
  const { genre, icone, titre, texte } = STOCKAGE[etat]
  return (
    <Alert kind={genre} icon={icone} title={titre}>
      {texte}
    </Alert>
  )
}

function PanneauExport() {
  const { push } = useToast()
  const [phrase, setPhrase] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  const exporter = async () => {
    if (Array.from(phrase.normalize('NFKC')).length < LONGUEUR_MIN_PHRASE) {
      setErreur(MESSAGES_ERREUR_SAUVEGARDE.phrase_trop_courte)
      return
    }
    if (phrase !== confirmation) {
      setErreur('Les deux phrases de passe ne sont pas identiques.')
      return
    }
    setErreur(null)
    setEnCours(true)
    try {
      const { nomFichier, contenu, lignes } = await exporterBase(phrase)
      telecharger(nomFichier, contenu)
      setPhrase('')
      setConfirmation('')
      push({ kind: 'success', title: 'Sauvegarde exportée', desc: `${nomFichier} · ${lignes} lignes. Gardez ce fichier hors de ce poste.` })
    } catch (echec) {
      push({ kind: 'error', title: 'Export impossible', desc: messageErreur(echec, 'L’export a échoué : aucun fichier n’a été produit.') })
    } finally {
      setEnCours(false)
    }
  }

  return (
    <Panel title="Exporter la base" sub="Toutes les données de ce compte, dans un fichier chiffré" icon="download">
      <p className="field-hint">
        La phrase de passe n’est gardée nulle part. Sans elle, la sauvegarde est illisible, y compris pour l’éditeur du
        logiciel : aucune récupération n’est possible. Notez-la en lieu sûr, à part du fichier.
      </p>
      <FieldRow>
        <Field label="Phrase de passe" required hint={`${LONGUEUR_MIN_PHRASE} caractères au minimum.`} error={erreur}>
          <input type="password" autoComplete="new-password" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
        </Field>
        <Field label="Confirmer la phrase de passe" required>
          <input type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </Field>
      </FieldRow>
      <button className="btn gold" onClick={exporter} disabled={enCours}>
        <Icon name="download" />
        Exporter la base chiffrée
      </button>
      {enCours && (
        <p className="field-hint" role="status">
          Chiffrement en cours : cela peut prendre quelques secondes, ne fermez pas la page.
        </p>
      )}
    </Panel>
  )
}

function PanneauImport() {
  const { push } = useToast()
  const [fichier, setFichier] = useState<File | null>(null)
  const [phrase, setPhrase] = useState('')
  const [enCours, setEnCours] = useState(false)

  const choisirFichier = (evenement: ChangeEvent<HTMLInputElement>) => setFichier(evenement.target.files?.[0] ?? null)

  const importer = async () => {
    if (!fichier) return
    setEnCours(true)
    try {
      if (fichier.size > TAILLE_MAX_FICHIER) throw new ErreurSauvegarde('fichier_trop_volumineux')
      await importerBase(await fichier.text(), phrase)
      // La page est rechargée pour relire la base importée (les écrans gardent en mémoire l'état d'avant).
      rechargerPage()
    } catch (echec) {
      push({ kind: 'error', title: 'Import refusé', desc: messageErreur(echec, 'L’import a échoué : rien n’a été écrit dans la base.') })
    } finally {
      setEnCours(false)
    }
  }

  return (
    <Panel title="Importer une sauvegarde" sub="Nouveau poste, navigateur nettoyé ou panne" icon="upload">
      <p className="field-hint">
        L’import n’est possible que dans une base vide, avec le compte qui a fait la sauvegarde et la même version du
        logiciel. Il se fait en entier ou pas du tout, et ne remplace jamais des données déjà saisies.
      </p>
      <FieldRow>
        <Field label="Fichier de sauvegarde" required>
          <input type="file" accept=".vitfixaj,application/json" onChange={choisirFichier} />
        </Field>
        <Field label="Phrase de passe de la sauvegarde" required>
          <input type="password" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
        </Field>
      </FieldRow>
      <button className="btn gold" onClick={importer} disabled={enCours || !fichier || !phrase}>
        <Icon name="upload" />
        Importer la sauvegarde
      </button>
      {enCours && (
        <p className="field-hint" role="status">
          Déchiffrement en cours : cela peut prendre quelques secondes, ne fermez pas la page.
        </p>
      )}
    </Panel>
  )
}

function PanneauDemonstration() {
  const { push } = useToast()
  const [confirmation, setConfirmation] = useState(false)

  const restaurer = async () => {
    if (!confirmation) {
      setConfirmation(true)
      return
    }
    try {
      await restaurerDemonstration()
    } catch {
      push({ kind: 'error', title: 'Restauration impossible', desc: 'La démonstration n’a pas pu être remise à zéro.' })
    }
  }

  return (
    <Panel title="Base de démonstration" sub="Propre à ce compte, sur ce navigateur" icon="refresh">
      <p className="field-hint">
        Remet la démonstration dans son état d’origine : ce qui a été saisi en démonstration avec ce compte est effacé. Les
        données réelles ne sont pas touchées.
      </p>
      <button className="btn" onClick={restaurer} onBlur={() => setConfirmation(false)}>
        <Icon name="refresh" />
        {confirmation ? 'Confirmer : remettre la démonstration à zéro' : 'Restaurer la démonstration'}
      </button>
    </Panel>
  )
}

export function SauvegardeModule() {
  return (
    <>
      <PageHead
        eyebrow="Compte"
        title="Sauvegarde de la base locale"
        lede="Les données du module sont enregistrées sur ce poste, dans le navigateur, pour ce compte. Une sauvegarde exportée est le seul moyen de les retrouver après une panne ou sur un autre poste."
      />
      {MODE_ACTIF === 'reel' ? (
        <>
          <EtatStockage />
          <PanneauExport />
          <PanneauImport />
        </>
      ) : (
        <>
          <Alert kind="info" icon="info" title="La sauvegarde n’existe qu’en mode données réelles">
            En démonstration, rien n’est à sauvegarder : les données sont fictives et se restaurent ci-dessous.
          </Alert>
          <PanneauDemonstration />
        </>
      )}
    </>
  )
}
