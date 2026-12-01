import { useEffect, useRef, useState } from "react";

export function useGradeEditor(
  value: number | null,
  save: (value: number | null) => Promise<void>,
  onPreview: (value: number | null) => void,
  onSaved: () => void,
  onError: (error: unknown) => void,
) {
  const [localValue, setLocalValue] = useState(value === null ? "" : String(value));
  const revision = useRef(0);
  const dirty = useRef(false);
  const queue = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ save, onPreview, onSaved, onError });
  callbacks.current = { save, onPreview, onSaved, onError };
  const flushOnUnmount = useRef(flush);
  flushOnUnmount.current = flush;

  useEffect(() => () => {
    // Filtering by period unmounts rows that may still have a pending edit.
    void flushOnUnmount.current().catch(() => {});
  }, []);

  useEffect(() => {
    if (!dirty.current) setLocalValue(value === null ? "" : String(value));
  }, [value]);

  useEffect(() => {
    if (!dirty.current) return;
    timer.current = setTimeout(() => { void flush().catch(() => {}); }, 800);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [localValue]);

  function flush() {
    if (timer.current) clearTimeout(timer.current);
    const currentRevision = revision.current;
    const nextValue = localValue === "" ? null : Number(localValue);
    const pending = queue.current.then(async () => {
      if (!dirty.current || currentRevision !== revision.current) return;
      try {
        await callbacks.current.save(nextValue);
        if (currentRevision === revision.current) {
          dirty.current = false;
          callbacks.current.onSaved();
        }
      } catch (error) {
        callbacks.current.onError(error);
        throw error;
      }
    });
    queue.current = pending.catch(() => {});
    return pending;
  }

  function changeValue(input: string) {
    const number = input === "" ? null : Number(input);
    if (number === null) {
      revision.current += 1;
      dirty.current = true;
      setLocalValue("");
      callbacks.current.onPreview(null);
      return;
    }
    if (!Number.isFinite(number)) return;
    const clamped = Math.min(20, Math.max(0, number));
    revision.current += 1;
    dirty.current = true;
    setLocalValue(String(clamped));
    callbacks.current.onPreview(clamped);
  }

  return { localValue, changeValue, flush };
}
