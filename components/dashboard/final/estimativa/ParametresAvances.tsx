'use client'

import { ChevronDown, Settings } from 'lucide-react'
import { computeProfileWasteBonus } from '@/lib/estimation-materiaux'
import type { ProfilChantier } from '@/hooks/dashboard/useEstimationMateriaux'
import { useLocale } from '@/lib/i18n/context'
import { Categorie, Tuile } from '../commun/Etiquettes'
import { INSECABLE, nombre } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { dire, type Mots } from './textes'

type Reglage = keyof ProfilChantier
type Valeurs = { [R in Reglage]: Readonly<Record<ProfilChantier[R], Mots>> }

const NOMS: Readonly<Record<Reglage, Mots>> = {
  difficulty: { fr: 'Difficulté du chantier', pt: 'Dificuldade da obra' },
  size: { fr: 'Taille', pt: 'Tamanho' },
  workforceLevel: { fr: 'Équipe', pt: 'Equipa' },
}
const VALEURS: Valeurs = {
  difficulty: { facile: { fr: 'Facile', pt: 'Fácil' }, standard: { fr: 'Standard', pt: 'Padrão' }, difficile: { fr: 'Difficile', pt: 'Difícil' } },
  size: { petit: { fr: 'Petit', pt: 'Pequena' }, moyen: { fr: 'Moyenne', pt: 'Média' }, grand: { fr: 'Grand', pt: 'Grande' } },
  workforceLevel: { experimente: { fr: 'Expérimenté', pt: 'Experiente' }, mixte: { fr: 'Mixte', pt: 'Mista' }, apprenti: { fr: 'Apprentis', pt: 'Aprendizes' } },
}
const STANDARD: ProfilChantier = { difficulty: 'standard', size: 'moyen', workforceLevel: 'mixte' }

/** Pertes ajoutées par ces réglages, en points : le moteur les fixe. La catégorie ne joue que pour la peinture au pistolet. */
const pertesAjoutees = (profil: ProfilChantier): number =>
  Math.round(computeProfileWasteBonus({ ...profil, complexShapes: false, isPistoletPainting: false }, 'autre').bonus * 100)

interface ParametresAvancesProps {
  profil: ProfilChantier
  changer: (changes: Partial<ProfilChantier>) => void
}

/** Réglages du chantier qui augmentent les pertes. */
export function ParametresAvances({ profil, changer }: Readonly<ParametresAvancesProps>) {
  const isPt = useLocale() === 'pt'
  const ajout = pertesAjoutees(profil)
  const pertes = `+${nombre(ajout)}${INSECABLE}% ${isPt ? 'de perdas' : 'de pertes'}`
  const habituel = isPt ? 'padrão' : 'standard'
  return (
    <details className="card es-adv">
      <summary>
        <Tuile icone={Settings} teinte={ajout > 0 ? 'a' : 'm'} />
        <span>{isPt ? 'Definições avançadas' : 'Paramètres avancés'}</span>
        <Categorie teinte={ajout > 0 ? 'amber' : 'grey'}>{ajout > 0 ? pertes : habituel}</Categorie>
        <ChevronDown className="i chv" aria-hidden="true" />
      </summary>
      <div className="es-advb">
        <ReglageDuChantier reglage="difficulty" actif={profil.difficulty} changer={(difficulty) => changer({ difficulty })} />
        <ReglageDuChantier reglage="size" actif={profil.size} changer={(size) => changer({ size })} />
        <ReglageDuChantier reglage="workforceLevel" actif={profil.workforceLevel} changer={(workforceLevel) => changer({ workforceLevel })} />
      </div>
    </details>
  )
}

function ReglageDuChantier<R extends Reglage>({ reglage, actif, changer }: Readonly<{ reglage: R; actif: ProfilChantier[R]; changer: (valeur: ProfilChantier[R]) => void }>) {
  const isPt = useLocale() === 'pt'
  const valeurs = VALEURS[reglage]
  const choix = (Object.keys(valeurs) as ProfilChantier[R][]).map((id) => {
    const ajout = pertesAjoutees({ ...STANDARD, [reglage]: id })
    return { id, libelle: dire(valeurs[id], isPt) + (ajout > 0 ? ` +${ajout}${INSECABLE}%` : '') }
  })
  return (
    <div className="fld">
      <span className="lbl">{dire(NOMS[reglage], isPt)}</span>
      <Onglets genre="affichage" libelle={dire(NOMS[reglage], isPt)} choix={choix} actif={actif} onChoisir={changer} />
    </div>
  )
}
