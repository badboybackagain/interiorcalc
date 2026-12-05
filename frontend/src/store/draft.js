import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

const empty = { projectId: "", propertyTypeId: "", roomIds: [], lines: [], step: 1 };

export const useDraft = create(persist(set => ({
  ...empty,
  project: (projectId, propertyTypeId) => set({ ...empty, projectId, propertyTypeId }),
  room: id => set(state => state.roomIds.includes(id) ? state : { roomIds: [...state.roomIds, id] }),
  removeRoom: id => set(state => ({ roomIds: state.roomIds.filter(room => room !== id),
    lines: state.lines.filter(line => line.roomId !== id) })),
  line: line => set(state => ({ lines: [...state.lines, line] })),
  update: (id, change) => set(state => ({ lines: state.lines.map(line => line.id === id ? { ...line, ...change } : line) })),
  remove: id => set(state => ({ lines: state.lines.filter(line => line.id !== id) })),
  stepTo: step => set({ step }),
  reset: () => set(empty),
}), {
  name: "interior-calculator-draft", version: 1, storage: createJSONStorage(() => localStorage), skipHydration: true,
  partialize: ({ projectId, propertyTypeId, roomIds, lines, step }) => ({ projectId, propertyTypeId, roomIds, lines, step }),
  migrate: () => empty,
}));
