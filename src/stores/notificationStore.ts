import { create } from "zustand";

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: "default" | "success" | "error";
}

export type ToastInput = {
  title: string;
  description?: string;
  variant?: "default" | "success" | "error";
};

interface NotificationState {
  toasts: ToastItem[];
  push: (t: ToastInput) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useNotificationStore = create<NotificationState>()((set) => ({
  toasts: [],
  push: (t) => {
    const id = ++seq;
    const item: ToastItem = {
      id,
      title: t.title,
      description: t.description,
      variant: t.variant ?? "default",
    };
    set((s) => ({ toasts: [...s.toasts.slice(-3), item] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
    }, 3800);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export const toast = (t: ToastInput) => useNotificationStore.getState().push(t);
