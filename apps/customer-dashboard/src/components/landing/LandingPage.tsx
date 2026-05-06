'use client';

import { LandingNavbar } from './LandingNavbar';
import { HeroSection } from './HeroSection';
import { HowItWorksSection } from './HowItWorksSection';
import { FeaturesSection } from './FeaturesSection';
import { SecuritySection } from './SecuritySection';
import { IntegrationsSection } from './IntegrationsSection';
import { CTASection } from './CTASection';
import { LandingFooter } from './LandingFooter';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-950 overflow-x-hidden">
      <LandingNavbar />
      <main>
        <HeroSection />
        <HowItWorksSection />
        <FeaturesSection />
        <SecuritySection />
        <IntegrationsSection />
        <CTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
