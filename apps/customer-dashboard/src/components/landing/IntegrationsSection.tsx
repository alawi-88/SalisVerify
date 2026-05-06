'use client';

import { useScrollReveal } from '@/hooks/useScrollReveal';

const providers = [
  { name: 'Wathiq', desc: 'Saudi CR Verification', color: 'purple' },
  { name: 'Equifax', desc: 'Credit & Identity', color: 'blue' },
  { name: 'Experian', desc: 'Credit Reports', color: 'cyan' },
  { name: 'Veriff', desc: 'Document & Face', color: 'green' },
  { name: 'OFAC', desc: 'Sanctions Screening', color: 'amber' },
  { name: 'Veriphone', desc: 'Phone Verification', color: 'pink' },
];

const colorMap: Record<string, string> = {
  purple: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  blue: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  cyan: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  green: 'bg-green-500/10 text-green-400 border-green-500/20',
  amber: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  pink: 'bg-pink-500/10 text-pink-400 border-pink-500/20',
};

export function IntegrationsSection() {
  const { ref, isVisible } = useScrollReveal();

  return (
    <section
      id="integrations"
      ref={ref}
      className={`py-20 sm:py-28 px-4 sm:px-6 lg:px-8 transition-all duration-700 ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      }`}
    >
      <div className="max-w-5xl mx-auto">
        {/* Section header */}
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-100 mb-4">
            Connect Your Providers
          </h2>
          <p className="text-lg sm:text-xl text-slate-400 max-w-2xl mx-auto">
            Integrate with government registries, credit bureaus, identity verification, and AML screening services
          </p>
        </div>

        {/* Provider pills */}
        <div className="flex flex-wrap items-center justify-center gap-4">
          {providers.map((provider, i) => (
            <div
              key={provider.name}
              className={`flex items-center gap-3 px-6 py-4 rounded-2xl border backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${colorMap[provider.color]}`}
              style={{
                transitionDelay: isVisible ? `${i * 80}ms` : '0ms',
                opacity: isVisible ? 1 : 0,
                transform: isVisible ? 'translateY(0)' : 'translateY(20px)',
              }}
            >
              {/* Initial letter */}
              <div className="w-10 h-10 rounded-xl bg-slate-800/80 flex items-center justify-center font-bold text-lg">
                {provider.name[0]}
              </div>
              <div>
                <div className="font-semibold text-slate-100 text-sm">{provider.name}</div>
                <div className="text-xs text-slate-500">{provider.desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Additional text */}
        <p className="text-center text-slate-500 text-sm mt-10">
          More providers coming soon. Custom integrations available via API.
        </p>
      </div>
    </section>
  );
}
