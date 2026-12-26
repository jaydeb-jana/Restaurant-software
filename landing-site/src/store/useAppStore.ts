import { create } from 'zustand';

interface LandingStoreState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

export const useAppStore = create<LandingStoreState>((set) => ({
  theme: 'light',
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      return { theme: next };
    }),
}));
