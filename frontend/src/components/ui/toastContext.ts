import { createContext, useContext } from 'react';

import type { Tone } from './Alert';

export interface ToastInput {
  tone: Tone;
  title: string;
  body?: string;
}

export const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

/** `const toast = useToast(); toast({ tone: 'success', title: 'Saved' })`. */
export function useToast(): (toast: ToastInput) => void {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}
