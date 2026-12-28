'use client'

import { useRef, useState } from 'react'
import { Euro, FileText, Megaphone, Package, ShieldCheck, Timer } from 'lucide-react'
import { toast } from 'sonner'
import type { AnnonceLue } from '@/lib/marches/annonces'
import { envoyerCandidature } from '@/lib/marches/envoyer-candidature'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { couperUnMotLong } from '../commun/classes'
import { Fenetre } from '../commun/Fenetre'
import { euros } from '../commun/formats'
import { annonceurDe, nomDeLEcran } from './textes'
import { useUnSeulEnvoi } from './useUnSeulEnvoi'

/** Limites de la route. */
const PRIX_AU_PLUS = 1_000_000
const DESCRIPTION_AU_MOINS = 10
const DESCRIPTION_AU_PLUS = 3000

/** Ce qui se tape dans la fenêtre, tel quel. */
export interface SaisieDeLOffre { prix: string; delai: string; description: string; materiaux: boolean; garantie: string }
type NomDeChamp = keyof SaisieDeLOffre

export const offreVide = (description: string): SaisieDeLOffre => ({ prix: '', delai: '', description, materiaux: true, garantie: '' })

interface FenetreCandidaterProps {
  annonce: AnnonceLue
  ficheId: string
  saisie: SaisieDeLOffre
  setSaisie: (saisie: SaisieDeLOffre) => void
  /** Une fois l'offre enregistrée. */
  envoyee: () => void
  fermer: () => void
}

/** Le premier champ à corriger, et pourquoi. `illisible` : prix mal tapé, que le navigateur rend vide. */
function fauteDe({ prix, delai, description }: SaisieDeLOffre, illisible: boolean, isPt: boolean): { champ: NomDeChamp; message: string } | undefined {
  const montant = Number(prix)
  if (illisible || Number.isNaN(montant) || montant <= 0) return { champ: 'prix', message: isPt ? 'Indique o preço.' : 'Indiquez le prix.' }
  if (montant < 1 || montant > PRIX_AU_PLUS) return { champ: 'prix', message: isPt ? `O preço deve estar entre 1 € e ${euros(PRIX_AU_PLUS)}.` : `Le prix doit être entre 1 € et ${euros(PRIX_AU_PLUS)}.` }
  if (!delai.trim()) return { champ: 'delai', message: isPt ? 'Indique o prazo estimado.' : 'Indiquez le délai estimé.' }
  const longueur = description.trim().length
  if (longueur === 0) return { champ: 'description', message: isPt ? 'Descreva a proposta.' : "Décrivez l'offre." }
  if (longueur < DESCRIPTION_AU_MOINS) return { champ: 'description', message: isPt ? 'Descreva a proposta em mais algumas palavras.' : "Décrivez l'offre en quelques mots de plus." }
  return undefined
}

/** Fenêtre « Candidater ». Fermée sans envoyer, ou refusée par le serveur, elle garde la saisie. */
export function FenetreCandidater({ annonce, ficheId, saisie, setSaisie, envoyee, fermer }: Readonly<FenetreCandidaterProps>) {
  const isPt = useLocale() === 'pt'
  const [faute, setFaute] = useState<{ champ?: NomDeChamp; message: string }>()
  const prix = useRef<HTMLInputElement>(null)
  const uneFois = useUnSeulEnvoi()
  const saisir = (champs: Partial<SaisieDeLOffre>) => {
    setSaisie({ ...saisie, ...champs })
    setFaute(undefined)
  }
  const envoyer = async () => {
    const aCorriger = fauteDe(saisie, prix.current?.validity.badInput ?? false, isPt)
    setFaute(aCorriger)
    if (aCorriger) return
    const refus = await envoyerCandidature(true, ficheId, annonce.id, {
      price: Number(saisie.prix), timeline: saisie.delai.trim(), description: saisie.description.trim(),
      materials_included: saisie.materiaux, guarantee: saisie.garantie.trim() || null,
    })
    if (refus !== null) {
      setFaute({ message: erreurDeLaBourse(refus, isPt) })
      return
    }
    const annonceur = annonceurDe(annonce, isPt)
    toast.success(isPt ? `Proposta enviada a ${annonceur}. A conversa fica disponível em Candidaturas.` : `Offre envoyée à ${annonceur}. La conversation est disponible dans Candidatures.`)
    envoyee()
  }
  return (
    <Fenetre
      large ecran={nomDeLEcran(isPt)} titre={`${isPt ? 'Candidatar-me' : 'Candidater'} · ${annonce.titre || annonceurDe(annonce, isPt)}`} icone={Megaphone} couleur="b"
      action={isPt ? 'Enviar proposta' : "Envoyer l'offre"} erreur={faute?.message} fermer={fermer} valider={() => uneFois(envoyer)}
    >
      <Annonceur annonce={annonce} isPt={isPt} />
      <div className="oc-g2">
        <Champ
          libelle={isPt ? 'Preço (€)' : 'Prix (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" required enErreur={faute?.champ === 'prix'}
          ref={prix} value={saisie.prix} onChange={(e) => saisir({ prix: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Prazo estimado' : 'Délai estimé'} icone={Timer} couleur="b" type="text" maxLength={200} aria-required enErreur={faute?.champ === 'delai'}
          placeholder={isPt ? 'Ex.: 3 semanas' : 'Ex. : 3 semaines'} value={saisie.delai} onChange={(e) => saisir({ delai: e.target.value })}
        />
      </div>
      <Champ
        genre="texte" libelle={isPt ? 'Descrição da proposta' : "Description de l'offre"} icone={FileText} couleur="a" rows={4} maxLength={DESCRIPTION_AU_PLUS} required
        enErreur={faute?.champ === 'description'} value={saisie.description} onChange={(e) => saisir({ description: e.target.value })}
      />
      <div className="oc-g2">
        <Champ
          genre="liste" libelle={isPt ? 'Materiais incluídos' : 'Matériaux inclus'} icone={Package} couleur="a"
          value={saisie.materiaux ? 'oui' : 'non'} onChange={(e) => saisir({ materiaux: e.target.value === 'oui' })}
        >
          <option value="oui">{isPt ? 'Sim, materiais incluídos' : 'Oui, matériaux inclus'}</option>
          <option value="non">{isPt ? 'Não, só mão de obra' : "Non, main-d'œuvre seule"}</option>
        </Champ>
        <Champ
          libelle={isPt ? 'Garantia (opcional)' : 'Garantie (optionnel)'} icone={ShieldCheck} couleur="t" type="text" maxLength={500}
          placeholder={isPt ? 'Ex.: 5 anos' : 'Ex. : 5 ans'} value={saisie.garantie} onChange={(e) => saisir({ garantie: e.target.value })}
        />
      </div>
    </Fenetre>
  )
}

function Annonceur({ annonce, isPt }: Readonly<{ annonce: AnnonceLue; isPt: boolean }>) {
  const { ville, decennale, exigences, budgetMax } = annonce
  const nom = annonceurDe(annonce, isPt)
  const demandes = [
    decennale && (isPt ? 'seguro decenal exigido' : 'assurance décennale exigée'),
    exigences.length > 0 && `${exigences.join(', ')} ${isPt ? 'exigido' : 'exigé'}`,
  ]
  const detail = [ville, ...demandes].filter(Boolean).join(' · ')
  return (
    <div className="jn-cx">
      <Avatar nom={nom} className="mg-av" />
      <span className="c2"><b style={couperUnMotLong(nom)}>{nom}</b>{detail && <small style={couperUnMotLong(detail)}>{detail}</small>}</span>
      {budgetMax !== null && <span className="jn-v">{`${isPt ? 'orçamento máx.' : 'budget max.'} ${euros(budgetMax)}`}</span>}
    </div>
  )
}
