import { create } from 'zustand';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface AuthUserState {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  idToken: string; // Stored strictly in memory, never localStorage
  authProvider: 'google' | 'password';
  role?: string;
  tenantId?: number;
}

interface AppState {
  activeTenantId: number;
  activeBranchId: number | null; // null = All Branches
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  socketConnected: boolean;
  authReady: boolean;
  firebaseUser: AuthUserState | null;
  toasts: ToastMessage[];
  setActiveTenantId: (id: number) => void;
  setActiveBranchId: (id: number | null) => void;
  toggleTheme: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  setSocketConnected: (v: boolean) => void;
  setAuthReady: (v: boolean) => void;
  setFirebaseUser: (u: AuthUserState | null) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTenantId: 1,
  activeBranchId: null,
  theme: 'light',
  sidebarCollapsed: false,
  socketConnected: false,
  authReady: false,
  firebaseUser: null,
  toasts: [],
  setActiveTenantId: (id) => set({ activeTenantId: id, activeBranchId: null }),
  setActiveBranchId: (id) => set({ activeBranchId: id }),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      return { theme: next };
    }),
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
  setSocketConnected: (v) => set({ socketConnected: v }),
  setAuthReady: (v) => set({ authReady: v }),
  setFirebaseUser: (u) =>
    set((state) => ({
      firebaseUser: u,
      activeTenantId: u?.tenantId ?? state.activeTenantId,
      activeBranchId: u ? state.activeBranchId : null,
    })),
  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let added = false;
    set((state) => {
      const duplicate = state.toasts.some(
        (t) =>
          t.type === toast.type &&
          t.title === toast.title &&
          (t.description || '') === (toast.description || '')
      );
      if (duplicate) return state;
      added = true;
      return { toasts: [...state.toasts.slice(-3), { ...toast, id }] };
    });
    if (added) {
      setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, 4500);
    }
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
