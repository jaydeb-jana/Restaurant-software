import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LandingPageView } from './views/LandingPageView';

const FeaturesPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.FeaturesPageView })),
);
const PricingPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.PricingPageView })),
);
const AboutPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.AboutPageView })),
);
const ContactPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.ContactPageView })),
);
const FaqPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.FaqPageView })),
);
const PrivacyPolicyView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.PrivacyPolicyView })),
);
const TermsPageView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.TermsPageView })),
);
const RefundPolicyView = lazy(() =>
  import('./views/PublicPagesView').then((m) => ({ default: m.RefundPolicyView })),
);
const SolutionsPageView = lazy(() =>
  import('./views/PublicMorePagesView').then((m) => ({ default: m.SolutionsPageView })),
);
const IntegrationsPageView = lazy(() =>
  import('./views/PublicMorePagesView').then((m) => ({ default: m.IntegrationsPageView })),
);
const SecurityPageView = lazy(() =>
  import('./views/PublicMorePagesView').then((m) => ({ default: m.SecurityPageView })),
);
const CustomersPageView = lazy(() =>
  import('./views/PublicMorePagesView').then((m) => ({ default: m.CustomersPageView })),
);
const CookiePolicyView = lazy(() =>
  import('./views/PublicMorePagesView').then((m) => ({ default: m.CookiePolicyView })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-amber-700 border-t-transparent animate-spin" />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPageView />} />
            <Route path="/landing" element={<LandingPageView />} />
            <Route path="/features" element={<FeaturesPageView />} />
            <Route path="/solutions" element={<SolutionsPageView />} />
            <Route path="/integrations" element={<IntegrationsPageView />} />
            <Route path="/security" element={<SecurityPageView />} />
            <Route path="/customers" element={<CustomersPageView />} />
            <Route path="/case-studies" element={<CustomersPageView />} />
            <Route path="/pricing" element={<PricingPageView />} />
            <Route path="/about" element={<AboutPageView />} />
            <Route path="/contact" element={<ContactPageView />} />
            <Route path="/privacy" element={<PrivacyPolicyView />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyView />} />
            <Route path="/terms" element={<TermsPageView />} />
            <Route path="/terms-of-service" element={<TermsPageView />} />
            <Route path="/refund-policy" element={<RefundPolicyView />} />
            <Route path="/cookie-policy" element={<CookiePolicyView />} />
            <Route path="/faq" element={<FaqPageView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
