import {
  ClosingCta,
  Faq,
  Features,
  Hero,
  HowItWorks,
  PrivacySection,
  Promises,
} from '../components/marketing/HomeSections';
import { MarketingFooter } from '../components/marketing/MarketingFooter';
import { MarketingHeader } from '../components/marketing/MarketingHeader';

/**
 * Marketing page (§8.1): one scroll — promise, product, trust, questions, CTA.
 * Example figures are labelled as such; every claim describes what Kavo does today.
 */
export function HomePage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingHeader />
      <main>
        <Hero />
        <Promises />
        <Features />
        <HowItWorks />
        <PrivacySection />
        <Faq />
        <ClosingCta />
      </main>
      <MarketingFooter />
    </div>
  );
}
