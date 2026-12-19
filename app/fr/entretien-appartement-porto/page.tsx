import type { Metadata } from 'next'
import { FR_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import { ogImageMeta } from '@/lib/og'

const page = FR_INVESTOR_PAGES.find(p => p.slug === 'entretien-appartement-porto')!

export const metadata: Metadata = {
  title: page.metaTitle,
  description: page.metaDescription,
  openGraph: {
    title: page.metaTitle,
    description: page.metaDescription,
    type: 'website',
    siteName: 'VITFIX',
    locale: 'fr_FR',
    images: ogImageMeta({ locale: 'fr', subtitle: 'Artisans vérifiés et assurés, à Porto.' }),
  },
  alternates: {
    canonical: `https://vitfix.io${page.canonicalPath}`,
    languages: page.hreflangAlternates,
  },
}

export default function EntretienAppartementPortoPage() {
  return <InvestorPageTemplate page={page} />
}
