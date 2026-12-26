'use client'

import { useState } from 'react'
import { LayoutGrid, RotateCcw } from 'lucide-react'
import { ICONES_MODULES } from '@/components/dashboard/nouveau/IconeModule'
import type { AutorisationsCompte } from '@/hooks/dashboard/useAutorisationsCompte'
import type { ComptesEquipe } from '@/hooks/dashboard/useComptesEquipe'
import { compteModifie, gestesPermis, type Acteur } from '@/lib/btp/comptes-equipe'
import { useLocale } from '@/lib/i18n/context'
import { getDefaultPermission, type AccessLevel } from '@/lib/permissions'
import { Avatar } from '../commun/Avatar'
import { classes } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { Note } from '../equipes/Note'
import { CATEGORIE_REFUSEE, categorieValide, ChampCategorie } from './ChampCategorie'
import { ADRESSE_A_LA_LIGNE, compteSur, nomDuRoleDuCompte } from './lignes'
import type { RubriqueAffichee } from './modules'
import { COMPTE_DISPARU, listeDouteuse, raisonDuRefus } from './refus'

interface FenetreAutorisationsProps {
  fiche: AutorisationsCompte
  nom: string
  acteur: Acteur
  rubriques: readonly RubriqueAffichee[]
  comptes: Pick<ComptesEquipe, 'lireAJour' | 'modifier' | 'relire'>
  /** Une saisie fermée sans enregistrer vient d'être reprise. */
  reprise: boolean
  enregistrees: () => void
  fermer: () => void
}

const NON_VERIFIE = {
  pt: 'Não foi possível verificar as permissões atuais desta conta: nada foi guardado. Tente novamente dentro de instantes.',
  fr: "Les autorisations actuelles de ce compte n'ont pas pu être vérifiées : rien n'a été enregistré. Réessayez dans un instant.",
}
const MODIFIE_ENTRE_TEMPS = {
  pt: 'Esta conta foi alterada entretanto: verifique as permissões e guarde de novo.',
  fr: 'Ce compte a été modifié entre-temps : vérifiez ses autorisations, puis enregistrez de nouveau.',
}

/** Catégorie d'un membre et niveau d'accès de chaque module. Un gérant a tous les droits : seule sa catégorie se change. */
export default function FenetreAutorisations({ fiche, nom, acteur, rubriques, comptes, reprise, enregistrees, fermer }: Readonly<FenetreAutorisationsProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<{ categorie: boolean; message: string }>()
  const { compte, categorie } = fiche
  if (!compte) return null

  const langue = isPt ? 'pt' : 'fr'
  /** L'envoi remplace toutes les dérogations : parti d'une ancienne copie, il déferait sans le dire ce qu'un autre gérant vient de régler. */
  const raisonDAttendre = async (): Promise<string | undefined> => {
    const liste = await comptes.lireAJour()
    if (!liste) return NON_VERIFIE[langue]
    const trouve = liste.find((autre) => autre?.id === compte.id)
    if (!trouve) return raisonDuRefus(COMPTE_DISPARU, isPt)
    const actuel = compteSur(trouve)
    if (!compteModifie(compte, actuel)) return undefined
    fiche.ouvrir(actuel, fiche.enAttente() ?? undefined)
    return MODIFIE_ENTRE_TEMPS[langue]
  }
  const valider = async () => {
    if (!categorieValide(categorie)) return setErreur({ categorie: true, message: CATEGORIE_REFUSEE[langue] })
    const modifications = fiche.modifications()
    if (!modifications) return fermer()
    const attendre = await raisonDAttendre()
    if (attendre) return setErreur({ categorie: false, message: attendre })
    const reponse = await comptes.modifier(compte, modifications)
    if (reponse.reussi) return enregistrees()
    if (listeDouteuse(reponse)) comptes.relire()
    setErreur({ categorie: false, message: raisonDuRefus(reponse, isPt) })
  }

  const role = nomDuRoleDuCompte(compte.role, isPt)
  const reglables = gestesPermis(compte, acteur).modifier === 'tout'
  return (
    <Fenetre
      large avatar={<Avatar nom={nom} className="dlg-av" />} titre={<span style={ADRESSE_A_LA_LIGNE}>{`${isPt ? 'Permissões:' : 'Autorisations :'} ${nom}`}</span>}
      ecran={`${isPt ? 'Papel:' : 'Rôle :'} ${role}`}
      action={isPt ? 'Guardar permissões' : 'Enregistrer les autorisations'} erreur={erreur?.message} fermer={fermer} valider={valider}
    >
      {reprise && <Note>{isPt ? 'Alterações ainda não guardadas: guarde-as para as aplicar.' : 'Changements pas encore enregistrés : enregistrez pour les appliquer.'}</Note>}
      <div className="dlg-fields">
        <ChampCategorie valeur={categorie} enErreur={erreur?.categorie} changer={(saisie) => { setErreur(undefined); fiche.setCategorie(saisie) }} />
      </div>
      {reglables ? (
        <>
          <div className="perm-bar">
            <button type="button" className="btn btn-sm" onClick={fiche.retablir}>
              <RotateCcw className="i" aria-hidden="true" />{isPt ? 'Repor predefinições' : 'Rétablir les valeurs par défaut'}
            </button>
          </div>
          <div className="perm-grid">
            {rubriques.map(({ id, nom: titre, teinte, modules }) => (
              <section className="pgr" key={id}>
                <h3>{titre}</h3>
                {modules.map((module) => (
                  <NiveauDuModule
                    key={module.id} {...module} teinte={teinte} niveau={fiche.niveaux[module.id] ?? 'NONE'} defaut={getDefaultPermission(compte.role, module.id)}
                    regler={(niveau) => { setErreur(undefined); fiche.regler(module.id, niveau) }}
                  />
                ))}
              </section>
            ))}
          </div>
        </>
      ) : <Note>{isPt ? 'Um gerente tem todas as permissões: não se restringem módulo a módulo.' : 'Un gérant a tous les droits : ses autorisations ne se restreignent pas module par module.'}</Note>}
    </Fenetre>
  )
}

/** `valeur` : la feuille du design colore le choix d'après elle (vert, bleu, gris). */
const NIVEAUX: ReadonlyArray<{ niveau: AccessLevel; valeur: string; pt: string; fr: string }> = [
  { niveau: 'FULL', valeur: 'completo', pt: 'Completo', fr: 'Complet' },
  { niveau: 'READ', valeur: 'leitura', pt: 'Leitura', fr: 'Lecture' },
  { niveau: 'NONE', valeur: 'nenhum', pt: 'Nenhum', fr: 'Aucun' },
]

interface NiveauDuModuleProps {
  id: string
  nom: string
  teinte: TeinteTuile
  niveau: AccessLevel
  /** Niveau que donne le rôle : un point signale l'écart. */
  defaut: AccessLevel
  regler: (niveau: AccessLevel) => void
}

function NiveauDuModule({ id, nom, teinte, niveau, defaut, regler }: Readonly<NiveauDuModuleProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className={classes('perm-r', niveau !== defaut && 'dif')}>
      <span className="perm-n">
        <Tuile icone={ICONES_MODULES[id] ?? LayoutGrid} teinte={teinte} /><span>{nom}</span>
        <i className="dot" title={isPt ? 'Diferente da predefinição do papel' : 'Différent du réglage par défaut du rôle'} />
      </span>
      <span className="seg" role="radiogroup" aria-label={nom}>
        {NIVEAUX.map((choix) => (
          <label key={choix.niveau}>
            <input type="radio" name={`acces-${id}`} value={choix.valeur} checked={niveau === choix.niveau} onChange={() => regler(choix.niveau)} />
            <span>{isPt ? choix.pt : choix.fr}</span>
          </label>
        ))}
      </span>
    </div>
  )
}
