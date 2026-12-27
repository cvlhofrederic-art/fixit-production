'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Annonce } from './annonce'

/** `refus` : code du service de connexion, dont le texte n'existe qu'en anglais. */
export type AnnonceDuMotDePasse = Annonce & { refus?: string }

export function checkPasswordStrength(val: string) {
  const hasLen = val.length >= 12
  const hasUpper = /[A-Z]/.test(val)
  const hasNum = /\d/.test(val)
  const hasSpecial = /[^A-Za-z0-9]/.test(val)
  const score = [hasLen, hasUpper, hasNum, hasSpecial].filter(Boolean).length
  return { hasLen, hasUpper, hasNum, hasSpecial, score }
}

/** Mot de passe du compte connecté : saisie, exigences et changement. */
export function useMotDePasse(t: (cle: string) => string) {
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const strength = checkPasswordStrength(newPassword)

  const changer = async (): Promise<AnnonceDuMotDePasse> => {
    if (strength.score < 4) return { text: t('proDash.settings.pwdTooShort'), type: 'error' }
    if (newPassword !== confirmPassword) return { text: t('proDash.settings.pwdMismatch'), type: 'error' }
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) return { text: error.message, type: 'error', refus: error.code ?? 'inconnu' }
      setNewPassword('')
      setConfirmPassword('')
      return { text: t('proDash.settings.pwdSuccess'), type: 'success' }
    } catch (erreur) {
      console.error('[mot de passe] changement impossible :', erreur)
      return { text: t('proDash.settings.pwdError'), type: 'error' }
    } finally {
      setSaving(false)
    }
  }

  return { newPassword, setNewPassword, confirmPassword, setConfirmPassword, saving, strength, changer }
}
