/** Promise-based confirm / prompt dialogs rendered by <DialogHost/>. */
import { create } from "zustand";

export interface PromptField {
  name: string;
  label: string;
  value: string;
  type?: "number" | "text";
}

export interface DialogRequest {
  title: string;
  message?: string;
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  fields?: PromptField[];
  resolve: (result: Record<string, string> | null) => void;
}

interface DialogState {
  current: DialogRequest | null;
  open(req: DialogRequest): void;
  close(result: Record<string, string> | null): void;
}

export const useDialogs = create<DialogState>()((set, get) => ({
  current: null,
  open(req) {
    get().current?.resolve(null);
    set({ current: req });
  },
  close(result) {
    const c = get().current;
    set({ current: null });
    c?.resolve(result);
  },
}));

export function confirmDialog(opts: Omit<DialogRequest, "resolve" | "fields">): Promise<boolean> {
  return new Promise((resolve) => {
    useDialogs.getState().open({ ...opts, resolve: (r) => resolve(r !== null) });
  });
}

export function promptDialog(opts: Omit<DialogRequest, "resolve">): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    useDialogs.getState().open({ ...opts, resolve });
  });
}
