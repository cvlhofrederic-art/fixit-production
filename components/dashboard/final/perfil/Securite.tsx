'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { Lock } from 'lucide-react'
import LienSuppressionCompte from '@/components/common/LienSuppressionCompte'
import { useMotDePasse } from '@/hooks/dashboard/useMotDePasse'
import { useLocale, useTranslation } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ABSENT } from '../commun/formats'
import { dire, enregistrementEnCours } from './messages'

const FORCES = {
  fr: ['Faible', 'Faible', 'Moyenne', 'Moyenne', 'Bonne', 'Forte'],
  pt: ['Fraca', 'Fraca', 'Média', 'Média', 'Boa', 'Forte'],
} as const
const EXIGENCES = {
  fr: ['12 caractères minimum', 'Une majuscule', 'Un chiffre', 'Un caractère spécial', 'Les deux mots de passe correspondent'],
  pt: ['12 caracteres no mínimo', 'Uma letra maiúscula', 'Um algarismo', 'Um caráter especial', 'As duas palavras-passe coincidem'],
} as const
/** Au-delà de ce qui est exigé, un mot de passe long est plus fort. */
const LONG = 16

/** Mot de passe du compte connecté, et lien vers la suppression du compte. */
export default function Securite() {
  const isPt = useLocale() === 'pt'
  const { t } = useTranslation()
  const { newPassword, setNewPassword, confirmPassword, setConfirmPassword, saving, strength, changer } = useMotDePasse(t)
  const [visibles, setVisibles] = useState(false)
  const idTitre = useId()
  const premier = useRef<HTMLInputElement>(null)
  const langue = isPt ? 'pt' : 'fr'
  const remplies = [strength.hasLen, strength.hasUpper, strength.hasNum, strength.hasSpecial, newPassword !== '' && newPassword === confirmPassword]
  const complet = remplies.every(Boolean)
  const force = strength.score + (newPassword.length >= LONG ? 1 : 0)

  const surEnvoi = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || !complet) return
    const annonce = await changer()
    dire(annonce.refus ? { type: 'error', text: motifDuRefus(annonce.refus, isPt) } : annonce)
    // Les champs se vident et le bouton se grise : le clavier revient au début de la carte.
    if (annonce.type === 'success') premier.current?.focus()
  }
  const saisie = { type: visibles ? 'text' : 'password', autoComplete: 'new-password', icone: Lock, couleur: 'm', readOnly: saving } as const
  const oeil = motDeLOeil(visibles, isPt)
  return (
    <form className="card pf-card" aria-labelledby={idTitre} noValidate onSubmit={(e) => { void surEnvoi(e) }}>
      <h2 className="oc-h" id={idTitre}>{isPt ? 'Segurança' : 'Sécurité'}</h2>
      <div className="oc-g2">
        <Champ {...saisie} ref={premier} libelle={isPt ? 'Nova palavra-passe' : 'Nouveau mot de passe'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        <Champ {...saisie} libelle={isPt ? 'Confirmar a palavra-passe' : 'Confirmer le mot de passe'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
      </div>
      <div className="pf-pwm">
        <span className="pf-bar"><i className={newPassword ? `l${Math.min(4, force)}` : undefined} style={{ width: newPassword ? `${Math.max(12, (force / 5) * 100)}%` : 0 }} /></span>
        <b>{newPassword ? FORCES[langue][force] : ABSENT}</b>
      </div>
      <ul className="pf-req">{EXIGENCES[langue].map((exigence, rang) => <li key={exigence} className={remplies[rang] ? 'ok' : undefined}>{exigence}</li>)}</ul>
      <div className="at-btns">
        <button className="btn" type="submit" disabled={!complet} aria-disabled={saving} aria-busy={saving}>{libelleDuBouton(saving, isPt)}</button>
        <button className="btn" type="button" aria-label={isPt ? `${oeil} as palavras-passe` : `${oeil} les mots de passe`} onClick={() => setVisibles(!visibles)}>{oeil}</button>
      </div>
      <p className="pf-del"><LienSuppressionCompte langue={langue} /></p>
    </form>
  )
}

function libelleDuBouton(enCours: boolean, isPt: boolean): string {
  if (enCours) return enregistrementEnCours(isPt)
  return isPt ? 'Alterar palavra-passe' : 'Changer le mot de passe'
}

function motifDuRefus(code: string, isPt: boolean): string {
  if (code === 'weak_password') return isPt ? 'Escolha uma palavra-passe mais difícil de adivinhar.' : 'Choisissez un mot de passe plus difficile à deviner.'
  if (code === 'same_password') return isPt ? 'Escolha uma palavra-passe diferente da atual.' : "Choisissez un mot de passe différent de l'actuel."
  return isPt ? 'Não foi possível alterar a palavra-passe. Volte a iniciar sessão e tente novamente.' : "Le mot de passe n'a pas pu être changé. Reconnectez-vous, puis réessayez."
}

function motDeLOeil(visibles: boolean, isPt: boolean): string {
  if (visibles) return isPt ? 'Ocultar' : 'Masquer'
  return isPt ? 'Mostrar' : 'Afficher'
}
