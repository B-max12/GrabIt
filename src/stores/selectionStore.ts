import { create } from "zustand";

interface SelectionState {
  selectedIds: Set<string>;
  cursorId: string | null;
  toggleSelect: (id: string) => void;
  selectSingle: (id: string) => void;
  selectMultiple: (ids: string[]) => void;
  selectAll: (allIds: string[]) => void;
  clearSelection: () => void;
  setCursorId: (id: string | null) => void;
  moveCursor: (allIds: string[], direction: "next" | "prev") => void;
}

export const useSelectionStore = create<SelectionState>()((set) => ({
  selectedIds: new Set(),
  cursorId: null,

  toggleSelect: (id) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return { selectedIds: next, cursorId: id };
    }),

  selectSingle: (id) =>
    set({
      selectedIds: new Set([id]),
      cursorId: id,
    }),

  selectMultiple: (ids) =>
    set({
      selectedIds: new Set(ids),
      cursorId: ids[ids.length - 1] ?? null,
    }),

  selectAll: (allIds) =>
    set({
      selectedIds: new Set(allIds),
      cursorId: allIds[0] ?? null,
    }),

  clearSelection: () =>
    set({
      selectedIds: new Set(),
      cursorId: null,
    }),

  setCursorId: (id) => set({ cursorId: id }),

  moveCursor: (allIds, direction) =>
    set((state) => {
      if (allIds.length === 0) return { cursorId: null };

      const currentIndex = state.cursorId ? allIds.indexOf(state.cursorId) : -1;
      let nextIndex = 0;

      if (direction === "next") {
        nextIndex = currentIndex === -1 || currentIndex >= allIds.length - 1 ? 0 : currentIndex + 1;
      } else {
        nextIndex = currentIndex <= 0 ? allIds.length - 1 : currentIndex - 1;
      }

      const nextId = allIds[nextIndex] ?? null;
      return {
        cursorId: nextId,
        selectedIds: nextId ? new Set([nextId]) : new Set(),
      };
    }),
}));
