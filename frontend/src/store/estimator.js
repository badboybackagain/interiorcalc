import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { changeSelection, initialSelection, migrateEstimatorDraft, reconcileSelection } from "../lib/estimator-workflow.js";

// Optional persistence must not block the estimator when storage is unavailable.
const selectionStorage = createJSONStorage(() => ({
  getItem(name) {
    try { return localStorage.getItem(name); } catch { return null; }
  },
  setItem(name, value) {
    try { localStorage.setItem(name, value); } catch {}
  },
  removeItem(name) {
    try { localStorage.removeItem(name); } catch {}
  },
}));

export const useEstimator = create(persist(set => ({
  selection: initialSelection(),
  step: 1,
  choose: (field, value) => set(state => ({ selection: changeSelection(state.selection, field, value) })),
  goTo: step => set({ step }),
  reconcile: options => set(state => ({ selection: reconcileSelection(options, state.selection) })),
  reset: () => set({ selection: initialSelection(), step: 1 }),
}), {
  name: "interior-estimator-selections",
  version: 1,
  migrate: migrateEstimatorDraft,
  storage: selectionStorage,
  skipHydration: true,
  partialize: ({ selection }) => ({ selection }),
  merge: (persisted, current) => {
    const saved = persisted?.selection ?? {};
    return {
      ...current,
      selection: {
        propertyTypeId: saved.propertyTypeId ?? "",
        scopeId: saved.scopeId ?? "",
        roomIds: saved.roomIds ?? [],
        packageId: saved.packageId ?? "",
        locationId: saved.locationId ?? "",
        ...(Array.isArray(saved.items) && { items: saved.items }),
      },
    };
  },
}));
