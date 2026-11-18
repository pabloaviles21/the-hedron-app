import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { draftOf, type DeckDetail, type DeckDraft } from "./types";

export function useDeckEditor(id: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["deck", id],
    queryFn: () => api<DeckDetail>("/decks/" + id),
    refetchOnWindowFocus: false,
  });
  const [draft, setDraft] = useState<DeckDraft | null>(null),
    [remote, setRemote] = useState<DeckDetail | null>(null),
    [status, setStatus] = useState("saved"),
    [error, setError] = useState(""),
    [historyTick, setHistoryTick] = useState(0);
  const current = useRef<DeckDraft | null>(null),
    server = useRef<DeckDetail | null>(null),
    saved = useRef(""),
    inFlight = useRef<Promise<DeckDetail | null> | null>(null),
    undoStack = useRef<DeckDraft[]>([]),
    redoStack = useRef<DeckDraft[]>([]);
  const replace = useCallback(
    (value: DeckDetail) => {
      server.current = value;
      const d = draftOf(value);
      current.current = d;
      saved.current = JSON.stringify(d);
      setRemote(value);
      setDraft(d);
      setStatus("saved");
      setError("");
      undoStack.current = [];
      redoStack.current = [];
      setHistoryTick((t) => t + 1);
      client.setQueryData(["deck", id], value);
      client.invalidateQueries({ queryKey: ["decks"] });
      client.invalidateQueries({ queryKey: ["wants"] });
      client.invalidateQueries({ queryKey: ["want"] });
      client.invalidateQueries({ queryKey: ["deck-catalog"] });
    },
    [client, id],
  );
  useEffect(() => {
    if (query.data && !server.current) replace(query.data);
  }, [query.data, replace]);
  const flush = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const run = async () => {
      while (
        current.current &&
        server.current &&
        JSON.stringify(current.current) !== saved.current
      ) {
        const document = current.current,
          hash = JSON.stringify(document);
        setStatus("saving");
        setError("");
        try {
          const response = await api<DeckDetail>("/decks/" + id, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...document,
              revision: server.current.revision,
            }),
          });
          server.current = response;
          saved.current = hash;
          setRemote(response);
          client.setQueryData(["deck", id], response);
          client.invalidateQueries({ queryKey: ["decks"] });
          client.invalidateQueries({ queryKey: ["wants"] });
          client.invalidateQueries({ queryKey: ["want"] });
          client.invalidateQueries({ queryKey: ["deck-catalog", id] });
        } catch (e) {
          setError((e as Error).message);
          setStatus("error");
          throw e;
        }
      }
      setStatus("saved");
      return server.current;
    };
    inFlight.current = run().finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, [id, client]);
  useEffect(() => {
    if (!draft) return;
    if (JSON.stringify(draft) === saved.current) {
      if (!inFlight.current) setStatus("saved");
      return;
    }
    setStatus("pending");
    const timer = setTimeout(() => void flush().catch(() => {}), 750);
    return () => clearTimeout(timer);
  }, [draft, flush]);
  useEffect(() => {
    const listener = (e: BeforeUnloadEvent) => {
      if (
        current.current &&
        JSON.stringify(current.current) !== saved.current
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", listener);
    return () => {
      window.removeEventListener("beforeunload", listener);
      void flush().catch(() => {});
    };
  }, [flush]);
  const edit = useCallback(
    (change: (draft: DeckDraft) => DeckDraft, record = true) => {
      if (!current.current) return;
      const old = current.current,
        changed = change(old);
      const active = new Set(
        changed.entries.filter((e) => e.zone !== "maybe").map((e) => e.card_id),
      );
      const next = {
        ...changed,
        entries: changed.entries.map((e) =>
          e.replacement_card_id &&
          (e.zone !== "maybe" ||
            e.replacement_card_id === e.card_id ||
            !active.has(e.replacement_card_id))
            ? { ...e, replacement_card_id: null }
            : e,
        ),
      };
      if (JSON.stringify(next) === JSON.stringify(old)) return;
      if (record) {
        undoStack.current = [...undoStack.current.slice(-49), old];
        redoStack.current = [];
      }
      current.current = next;
      setDraft(next);
      setHistoryTick((t) => t + 1);
    },
    [],
  );
  const travel = useCallback((back: boolean) => {
    const from = back ? undoStack : redoStack,
      to = back ? redoStack : undoStack;
    const value = from.current.pop();
    if (!value || !current.current) return;
    to.current.push(current.current);
    const restored = { ...value, settings: current.current.settings };
    current.current = restored;
    setDraft(restored);
    setHistoryTick((t) => t + 1);
  }, []);
  return {
    draft,
    remote,
    query,
    status,
    error,
    flush,
    edit,
    replace,
    undo: () => travel(true),
    redo: () => travel(false),
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
    historyTick,
  };
}
