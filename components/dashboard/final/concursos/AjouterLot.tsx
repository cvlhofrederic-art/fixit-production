'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import type { LotAAjouter, ResultatLot } from '@/hooks/dashboard/useConcursos'
import { lotsDe, numeroDuProchainLot } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'

/** `numero` : null tant que celui proposé convient. Le montant reste tel que tapé. */
const SAISIE_VIDE: { numero: string | null; designation: string; montant: string } = { numero: null, designation: '', montant: '' }

const PHRASES = {
  pt: {
    sansNom: 'Indique a designação do lote', negatif: 'O montante não pode ser negativo', illisible: 'Verifique o montante', disparu: 'Lote não adicionado: este concurso já não está na lista',
    nonRelu: 'Lote não adicionado: não foi possível reler o concurso. Tente novamente.',
  },
  fr: {
    sansNom: 'Indiquez la désignation du lot', negatif: 'Le montant ne peut pas être négatif', illisible: 'Vérifiez le montant', disparu: "Lot non ajouté : cet appel d'offres n'est plus dans la liste",
    nonRelu: "Lot non ajouté : l'appel d'offres n'a pas pu être relu. Réessayez.",
  },
} as const

interface AjouterLotProps {
  /** Numéro du prochain lot, modifiable. */
  propose: string
  ajouter: (lot: LotAAjouter) => Promise<ResultatLot>
}

/** Dernière ligne du tableau : ajoute un lot par son bouton, ou par Entrée dans un champ. Un refus garde la saisie. */
export function AjouterLot({ propose, ajouter }: Readonly<AjouterLotProps>) {
  const isPt = useLocale() === 'pt'
  const phrases = PHRASES[isPt ? 'pt' : 'fr']
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const nom = useRef<HTMLInputElement>(null)
  const montantHT = useRef<HTMLInputElement>(null)
  const enCours = useRef(false)
  const saisir = (champs: Partial<typeof SAISIE_VIDE>) => setSaisie((avant) => ({ ...avant, ...champs }))

  const annoncer = (resultat: ResultatLot, numero: string) => {
    if (resultat === 'ajouté') {
      const nomDuLot = [isPt ? 'Lote' : 'Lot', numero].filter(Boolean).join(' ')
      toast.success(`${nomDuLot} ${isPt ? 'adicionado' : 'ajouté'}`)
      // Le lot suivant a pu être commencé pendant l'envoi : il reste.
      setSaisie((enSaisie) => (enSaisie === saisie ? SAISIE_VIDE : enSaisie))
      nom.current?.focus()
    }
    // Un refus du serveur est déjà expliqué par un message.
    if (resultat === 'non relu') toast.error(phrases.nonRelu)
    if (resultat === 'disparu') toast.error(phrases.disparu)
  }
  const faute = () => {
    // Un nombre mal tapé (« 12e ») arrive vide : le lot partirait à 0 €, et rien ne permet de le corriger ensuite.
    if (montantHT.current?.validity.badInput) return { champ: montantHT, message: phrases.illisible }
    if (Number(saisie.montant) < 0) return { champ: montantHT, message: phrases.negatif }
    return saisie.designation.trim() ? undefined : { champ: nom, message: phrases.sansNom }
  }
  const envoyer = async () => {
    // Un double clic n'ajoute qu'un lot.
    if (enCours.current) return
    const aCorriger = faute()
    if (aCorriger) {
      toast.warning(aCorriger.message)
      aCorriger.champ.current?.focus()
      return
    }
    enCours.current = true
    let numero = ''
    const resultat = await ajouter((dejaLa) => {
      // Le numéro proposé peut dater : un collègue vient peut-être de le prendre.
      numero = saisie.numero?.trim() ?? numeroDuProchainLot(lotsDe(dejaLa))
      return { numero, designation: saisie.designation.trim(), montantHT: Number(saisie.montant) }
    })
    enCours.current = false
    annoncer(resultat, numero)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (!e.repeat) void envoyer()
  }

  return (
    <tr className="co-add">
      <td>
        <input
          type="text" placeholder={isPt ? 'N.º' : 'N°'} aria-label={isPt ? 'N.º do lote' : 'N° du lot'} value={saisie.numero ?? propose}
          onChange={(e) => saisir({ numero: e.target.value })} onKeyDown={onKeyDown}
        />
      </td>
      <td>
        <input
          type="text" ref={nom} placeholder={isPt ? 'Designação' : 'Désignation'} aria-label={isPt ? 'Designação' : 'Désignation'} aria-required value={saisie.designation}
          onChange={(e) => saisir({ designation: e.target.value })} onKeyDown={onKeyDown}
        />
      </td>
      <td className="num">
        <span className="co-addv">
          <input
            type="number" step="any" min="0" ref={montantHT} placeholder={isPt ? 'Montante' : 'Montant'} aria-label={isPt ? 'Montante s/ IVA' : 'Montant HT'} value={saisie.montant}
            onChange={(e) => saisir({ montant: e.target.value })} onKeyDown={onKeyDown}
          />
          <button type="button" className="btn btn-y" aria-label={isPt ? 'Adicionar lote' : 'Ajouter un lot'} onClick={() => void envoyer()}>
            <Plus className="i" aria-hidden="true" />
          </button>
        </span>
      </td>
    </tr>
  )
}
