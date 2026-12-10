import { create } from 'zustand';

export interface Toast { id: number; tone: 'success' | 'danger' | 'info'; text: string }
interface ToastState {
  toasts: Toast[];
  push: (tone: Toast['tone'], text: string) => void;
  dismiss: (id: number) => void;
}
let seq = 0;
const AUTO_DISMISS_MS = 4500;

export const useToast = create<ToastState>((set, get) => ({
  toasts: [],
  push: (tone, text) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts, { id, tone, text }] }));
    setTimeout(() => get().dismiss(id), AUTO_DISMISS_MS);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (t: string) => useToast.getState().push('success', t),
  error: (t: string) => useToast.getState().push('danger', t),
  info: (t: string) => useToast.getState().push('info', t),
};
