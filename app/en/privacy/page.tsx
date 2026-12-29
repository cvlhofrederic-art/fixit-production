import type { Metadata } from 'next'
import PolitiqueConfidentialite from '@/components/legal/PolitiqueConfidentialite'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://vitfix.io/en/privacy/' },
}

export default function PrivacyPage() {
  return <PolitiqueConfidentialite />
}
