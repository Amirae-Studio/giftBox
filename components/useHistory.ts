import { useCallback, useReducer } from "react";
import type { Doc } from "@/lib/types";

interface State { past: Doc[]; doc: Doc; future: Doc[]; key: string; at: number }
type Action =
  | { type: "edit"; fn: (d: Doc) => Doc; key: string; at: number }
  | { type: "undo" | "redo" }
  | { type: "load"; doc: Doc };

function reduce(s: State, a: Action): State {
  switch (a.type) {
    case "edit": {
      const doc = a.fn(s.doc);
      if (doc === s.doc) return s;
      // One drag or one run of typing is one step back.
      const same = a.key !== "" && a.key === s.key && (a.key.startsWith("drag") || a.at - s.at < 1200);
      return { past: same ? s.past : [...s.past.slice(-79), s.doc], doc, future: [], key: a.key, at: a.at };
    }
    case "undo": return s.past.length ? { ...s, past: s.past.slice(0, -1), doc: s.past[s.past.length - 1], future: [s.doc, ...s.future], key: "" } : s;
    case "redo": return s.future.length ? { ...s, past: [...s.past, s.doc], doc: s.future[0], future: s.future.slice(1), key: "" } : s;
    case "load": return { past: [], doc: a.doc, future: [], key: "", at: 0 };
  }
}

export type Edit = (fn: (d: Doc) => Doc, key?: string) => void;

export function useHistory(initial: () => Doc) {
  const [s, dispatch] = useReducer(reduce, null, (): State => ({ past: [], doc: initial(), future: [], key: "", at: 0 }));
  const edit: Edit = useCallback((fn, key = "") => dispatch({ type: "edit", fn, key, at: Date.now() }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const load = useCallback((doc: Doc) => dispatch({ type: "load", doc }), []);
  return { doc: s.doc, edit, undo, redo, load, canUndo: s.past.length > 0, canRedo: s.future.length > 0 };
}
