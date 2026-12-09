// lib/btp/adresse-siege-courante.ts — adresse du siège d'un document BTP tiré d'un autre (facture depuis un devis,
// avoir depuis une facture) : celle du profil au jour de l'émission (constat du 09/12/2026, siège transféré).
// Adresses fictives.
import { describe, it, expect } from 'vitest'
import { adresseSiegeProfil, appliquerAdresseSiegeCourante } from '@/lib/btp/adresse-siege-courante'

const ANCIENNE = '3 Chemin Imaginaire 00000 Ancienneville'
const NOUVELLE = '12 Rue Exemple 00000 Villefictive'
const devis = { docNumber: 'DEV-2026-101', companyAddress: ANCIENNE, iban: 'X' }

describe('adresse du siège au jour de l\'émission', () => {
  it('remplace l\'adresse figée dans le document d\'origine par celle du profil, sans toucher au reste', () => {
    expect(appliquerAdresseSiegeCourante(devis, { company_address: NOUVELLE })).toEqual({ ...devis, companyAddress: NOUVELLE })
  })

  it('à défaut d\'adresse de société, l\'adresse du profil (même ordre que le formulaire BTP)', () => {
    expect(adresseSiegeProfil({ company_address: '  ', address: NOUVELLE })).toBe(NOUVELLE)
  })

  it('profil sans adresse (ou absent) : le document garde la sienne', () => {
    expect(appliquerAdresseSiegeCourante(devis, { company_address: '', address: null })).toBe(devis)
    expect(appliquerAdresseSiegeCourante(devis, null)).toBe(devis)
  })

  it('adresse saisie en majuscules : mise en forme comme dans le formulaire', () => {
    expect(adresseSiegeProfil({ company_address: '12 RUE EXEMPLE 00000 VILLEFICTIVE' })).toBe('12 Rue Exemple 00000 Villefictive')
  })
})
