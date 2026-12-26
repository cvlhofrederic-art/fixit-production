'use client'

import { useState } from 'react'
import { Clock, Euro } from 'lucide-react'
import { toast } from 'sonner'
import type { CoutsHoraires } from '@/lib/rentabilite/chantiers'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { Note } from '../equipes/Note'

const FONCTIONS = [
  { cle: 'ouvrier', pt: 'Operário', fr: 'Ouvrier' },
  { cle: 'chef_chantier', pt: 'Encarregado', fr: "Chef d'équipe" },
  { cle: 'conducteur_travaux', pt: 'Diretor de obra', fr: 'Conducteur de travaux' },
  { cle: 'secretaire', pt: 'Administrativo(a)', fr: 'Assistant(e) administratif(ve)' },
  { cle: 'gerant', pt: 'Gerente', fr: 'Gérant' },
] as const

interface FenetreCoutsProps {
  couts: CoutsHoraires
  /** Faux si le navigateur refuse l'écriture. */
  enregistrer: (couts: CoutsHoraires) => boolean
  lectureSeule: boolean
  fermer: () => void
}

const enNombre = (texte: string): number => Number.parseFloat(texte)

/** Coût d'une heure de chaque fonction : il chiffre la main-d'œuvre de tous les chantiers. */
export default function FenetreCouts({ couts, enregistrer, lectureSeule, fermer }: Readonly<FenetreCoutsProps>) {
  const isPt = useLocale() === 'pt'
  const [saisies, setSaisies] = useState<Record<string, string>>(() => Object.fromEntries(FONCTIONS.map(({ cle }) => [cle, String(couts[cle])])))
  const [fautives, setFautives] = useState<ReadonlySet<string>>(new Set())
  const [erreur, setErreur] = useState<string>()
  const titre = isPt ? 'Custos horários' : 'Coûts horaires'

  const saisir = (cle: string, valeur: string) => {
    setSaisies((avant) => ({ ...avant, [cle]: valeur }))
    setFautives((avant) => new Set([...avant].filter((autre) => autre !== cle)))
  }
  const valider = () => {
    if (lectureSeule) return fermer()
    // Un coût vide ou nul serait remplacé en silence par un coût moyen dans le calcul.
    const aCorriger = FONCTIONS.filter(({ cle }) => !(enNombre(saisies[cle]) > 0)).map(({ cle }) => cle)
    setFautives(new Set(aCorriger))
    if (aCorriger.length > 0) return setErreur(isPt ? 'Indique um custo superior a zero para cada função.' : 'Indiquez un coût supérieur à zéro pour chaque fonction.')
    if (!enregistrer(Object.fromEntries(FONCTIONS.map(({ cle }) => [cle, enNombre(saisies[cle])])))) return setErreur(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
    toast.success(isPt ? 'Custos horários atualizados' : 'Coûts horaires mis à jour')
    fermer()
  }
  const enregistrerOuFermer = isPt ? ['Fechar', 'Guardar'] : ['Fermer', 'Enregistrer']
  return (
    <Fenetre
      icone={Clock} couleur="b" titre={titre} ecran={isPt ? 'Rentabilidade das obras' : 'Rentabilité des chantiers'} erreur={erreur}
      action={enregistrerOuFermer[lectureSeule ? 0 : 1]} avecAnnuler={!lectureSeule} fermer={fermer} valider={valider}
    >
      <Note>
        {isPt
          ? 'Custo por hora aplicado às horas registadas, por função, encargos incluídos.'
          : 'Coût horaire appliqué aux heures pointées, par fonction, charges comprises.'}
      </Note>
      <div className="oc-g2">
        {FONCTIONS.map(({ cle, pt, fr }) => (
          <Champ
            key={cle} icone={Euro} couleur="g" libelle={`${isPt ? pt : fr} (€/h)`} type="number" min="0" step="any" value={saisies[cle]}
            disabled={lectureSeule} enErreur={fautives.has(cle)} onChange={(e) => saisir(cle, e.target.value)}
          />
        ))}
      </div>
    </Fenetre>
  )
}
