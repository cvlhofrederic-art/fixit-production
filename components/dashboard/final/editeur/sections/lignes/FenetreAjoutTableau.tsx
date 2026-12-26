'use client'

import { useState } from 'react'
import { Layers, Table2, Tag } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Champ, Interrupteur } from '../../../commun/Champ'
import { Fenetre } from '../../../commun/Fenetre'
import { useCadre } from '../../cadre'
import { mot } from '../../chiffres'

/** Nature du nouveau tableau : elle choisit l'unité de départ et la part du catalogue proposée. */
const NATURES = [
  { cat: 'labor', nom: "Main d'œuvre" },
  { cat: 'material', nom: 'Matériaux' },
  { cat: 'frais', nom: 'Frais' },
] as const

/** Ajoute un tableau, et montre ou cache ceux des matériaux et des frais (leurs lignes restent). */
export function FenetreAjoutTableau({ ecran }: Readonly<{ ecran: string }>) {
  const isPt = useLocale() === 'pt'
  const { ed } = useCadre()
  const { newTableModal: saisie, setNewTableModal, tx } = ed
  const [sansNom, setSansNom] = useState(false)
  const fermer = () => setNewTableModal((avant) => ({ ...avant, open: false }))
  const caches = [
    { nom: ed.materialLinesName, montre: ed.materialLinesEnabled, montrer: ed.setMaterialLinesEnabled },
    { nom: ed.fraisLinesName, montre: ed.fraisLinesEnabled, montrer: ed.setFraisLinesEnabled },
  ]
  return (
    <Fenetre
      icone={Table2} couleur="b" ecran={ecran} titre={isPt ? 'Adicionar uma tabela' : 'Ajouter un tableau'} avecAnnuler
      action={isPt ? 'Criar a tabela' : 'Créer le tableau'}
      erreur={sansNom ? mot(isPt, 'Dê um nome à tabela.', 'Donnez un nom au tableau.') : undefined} fermer={fermer}
      valider={() => { if (saisie.name.trim() === '') setSansNom(true); else ed.creerTable() }}
    >
      <Champ
        icone={Tag} couleur="b" libelle={isPt ? 'Nome' : 'Nom'} required enErreur={sansNom} value={saisie.name} maxLength={60} placeholder={tx('Ex : Électricité')}
        aide={tx('Donnez un nom à votre nouvelle section (ex : Électricité, Plomberie, Peinture…).')}
        onChange={(e) => {
          setSansNom(false)
          setNewTableModal((avant) => ({ ...avant, name: e.target.value }))
        }}
      />
      <Champ
        genre="liste" icone={Layers} couleur="v" libelle={isPt ? 'Conteúdo' : 'Contenu'} value={saisie.cat}
        onChange={(e) => {
          const choisie = NATURES.find(({ cat }) => cat === e.target.value)
          if (choisie) setNewTableModal((avant) => ({ ...avant, cat: choisie.cat, catLabel: choisie.nom }))
        }}
      >
        {NATURES.map(({ cat, nom }) => <option key={cat} value={cat}>{tx(nom)}</option>)}
      </Champ>
      <div className="fld">
        <span className="lbl">{isPt ? 'Tabelas do documento' : 'Tableaux du document'}</span>
        {caches.map(({ nom, montre, montrer }, i) => (
          <Interrupteur
            key={i === 0 ? 'materiaux' : 'frais'} libelle={nom} checked={montre} onChange={(e) => montrer(e.target.checked)}
            aide={montre ? undefined : masque(isPt)}
          />
        ))}
      </div>
    </Fenetre>
  )
}

const masque = (isPt: boolean): string => (isPt ? 'Oculta: não aparece no documento, as suas linhas ficam guardadas.' : 'Masqué : absent du document, ses lignes sont gardées.')
