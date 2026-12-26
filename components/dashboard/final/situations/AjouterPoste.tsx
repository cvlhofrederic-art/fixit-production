'use client'

import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import type { ResultatAjout } from '@/hooks/dashboard/useSituations'
import { uniteAffichee, UNITES_POSTE, type PosteSituation } from '@/lib/btp/situations'
import { useLocale } from '@/lib/i18n/context'
import { INSECABLE } from '../commun/formats'

/** Les nombres restent tels que tapés : « 0, » n'est pas encore « 0,5 ». */
const SAISIE_VIDE = { poste: '', quantite: '1', unite: 'u', prix: '', avancement: 100 }

interface Phrases { ajoute: string; nonRelu: string; disparue: string; sansNom: string; quantite: string; prix: string }
const PHRASES: Readonly<Record<'pt' | 'fr', Phrases>> = {
  pt: {
    ajoute: 'Rubrica adicionada', sansNom: 'Indique a rubrica', disparue: 'Rubrica não adicionada: este auto já não existe',
    nonRelu: 'Rubrica não adicionada: não foi possível reler o auto. Tente novamente.',
    quantite: 'Verifique a quantidade', prix: 'Verifique o preço unitário',
  },
  fr: {
    ajoute: 'Poste ajouté', sansNom: 'Indiquez le poste', disparue: "Poste non ajouté : cette situation n'existe plus",
    nonRelu: "Poste non ajouté : la situation n'a pas pu être relue. Réessayez.",
    quantite: 'Vérifiez la quantité', prix: 'Vérifiez le prix unitaire',
  },
}

/** Ajout d'un poste à la situation affichée : bouton, ou Entrée dans un champ. Un refus garde la saisie. */
export function AjouterPoste({ ajouter }: Readonly<{ ajouter: (poste: PosteSituation) => Promise<ResultatAjout> }>) {
  const isPt = useLocale() === 'pt'
  const phrases = PHRASES[isPt ? 'pt' : 'fr']
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const nom = useRef<HTMLInputElement>(null)
  const quantiteTapee = useRef<HTMLInputElement>(null)
  const prixTape = useRef<HTMLInputElement>(null)
  const enCours = useRef(false)
  const { poste, quantite, unite, prix, avancement } = saisie
  const saisir = (champs: Partial<typeof SAISIE_VIDE>) => setSaisie((avant) => ({ ...avant, ...champs }))

  const annoncer = (resultat: ResultatAjout) => {
    if (resultat === 'ajouté') {
      toast.success(phrases.ajoute)
      // Le poste suivant a pu être commencé pendant l'envoi : il reste.
      setSaisie((enSaisie) => (enSaisie === saisie ? SAISIE_VIDE : enSaisie))
      nom.current?.focus()
    }
    // Un refus du serveur est déjà expliqué par un message.
    if (resultat === 'non relu') toast.error(phrases.nonRelu)
    if (resultat === 'disparue') toast.error(phrases.disparue)
  }
  const faute = () => {
    if (!poste.trim()) return { champ: nom, message: phrases.sansNom }
    // Un nombre mal tapé (« 12e ») arrive vide : le poste partirait à 0, et rien ne permet de le corriger ensuite.
    if (quantiteTapee.current?.validity.badInput) return { champ: quantiteTapee, message: phrases.quantite }
    return prixTape.current?.validity.badInput ? { champ: prixTape, message: phrases.prix } : undefined
  }
  const envoyer = async () => {
    if (enCours.current) return
    const aCorriger = faute()
    if (aCorriger) {
      toast.warning(aCorriger.message)
      aCorriger.champ.current?.focus()
      return
    }
    // Un double clic n'ajoute qu'un poste.
    enCours.current = true
    const resultat = await ajouter({ poste: poste.trim(), quantite: Number(quantite), unite, prixUnit: Number(prix), avancement })
    enCours.current = false
    annoncer(resultat)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (!e.repeat) void envoyer()
  }

  const nomDuChamp = isPt ? 'Rubrica' : 'Poste'
  const quantiteEnMots = isPt ? 'Qtd' : 'Qté'
  const avancee: CSSProperties & { '--p': string } = { '--p': `${avancement}%` }
  return (
    <div className="am-add">
      <p className="am-add-t">{isPt ? 'Adicionar rubrica' : 'Ajouter un poste'}</p>
      <input
        id="am-d" ref={nom} type="text" placeholder={nomDuChamp} aria-label={nomDuChamp} aria-required value={poste}
        onChange={(e) => saisir({ poste: e.target.value })} onKeyDown={onKeyDown}
      />
      <input
        id="am-q" ref={quantiteTapee} type="number" min="0" step="any" aria-label={quantiteEnMots} title={quantiteEnMots} value={quantite}
        onChange={(e) => saisir({ quantite: e.target.value })} onKeyDown={onKeyDown}
      />
      <select id="am-u" aria-label={isPt ? 'Unidade' : 'Unité'} value={unite} onChange={(e) => saisir({ unite: e.target.value })} onKeyDown={onKeyDown}>
        {UNITES_POSTE.map((u) => <option key={u} value={u}>{uniteAffichee(u, isPt)}</option>)}
      </select>
      <input
        id="am-pu" ref={prixTape} type="number" min="0" step="any" placeholder="P.U. €" aria-label="P.U. €" value={prix}
        onChange={(e) => saisir({ prix: e.target.value })} onKeyDown={onKeyDown}
      />
      <div className="am-sl">
        <label htmlFor="am-av">{isPt ? 'Progresso:' : `Progression${INSECABLE}:`} <b>{`${avancement}${INSECABLE}%`}</b></label>
        <input
          id="am-av" type="range" min="0" max="100" step="1" style={avancee} value={avancement}
          onChange={(e) => saisir({ avancement: Number(e.target.value) })} onKeyDown={onKeyDown}
        />
      </div>
      <button type="button" className="btn btn-y" onClick={() => void envoyer()}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
    </div>
  )
}
