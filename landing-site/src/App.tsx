import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LandingPageView } from './views/LandingPageView';
import {
  AboutPageView,
  ContactPageView,
  FaqPageView,
  FeaturesPageView,
  PricingPageView,
  PrivacyPolicyView,
  RefundPolicyView,
  TermsPageView,
} from './views/PublicPagesView';
import {
  CookiePolicyView,
  CustomersPageView,
  IntegrationsPageView,
  SecurityPageView,
  SolutionsPageView,
} from './views/PublicMorePagesView';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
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
      </BrowserRouter>
    </QueryClientProvider>
  );
}
