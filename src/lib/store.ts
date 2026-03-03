import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AppState {
  theme: "light" | "dark";
  setTheme: (theme: "light" | "dark") => void;
  locale: "ms" | "en";
  setLocale: (locale: "ms" | "en") => void;
  logModalOpen: boolean;
  setLogModalOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: "light",
      setTheme: (theme) => set({ theme }),
      locale: "ms",
      setLocale: (locale) => set({ locale }),
      logModalOpen: false,
      setLogModalOpen: (open) => set({ logModalOpen: open }),
    }),
    {
      name: "jomsolat-preferences",
      partialize: (state) => ({ theme: state.theme, locale: state.locale }),
    }
  )
);
