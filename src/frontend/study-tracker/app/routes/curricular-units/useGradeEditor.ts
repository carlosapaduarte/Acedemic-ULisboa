import { useEffect, useRef, useState } from "react";

export function useGradeEditor(
  value: number,
  save: (value: number) => Promise<void>,
  onPreview: (value: number) => void,
  onSaved: () => void,
  onError: (error: unknown) => void,
) {
  const [localValue, setLocalValue] = useState(value === 0 ? "" : String(value));
  const revision = useRef(0);
  const dirty = useRef(false);
  const queue = useRef(Promise.resolve());
  const callbacks = useRef({ save, onPreview, onSaved, onError });
  callbacks.current = { save, onPreview, onSaved, onError };

  useEffect(() => {
    if (!dirty.current) setLocalValue(value === 0 ? "" : String(value));
  }, [value]);

  useEffect(() => {
    if (!dirty.current) return;
    const currentRevision = revision.current;
    const nextValue = localValue === "" ? 0 : Number(localValue);
    const timeout = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (currentRevision !== revision.current) return;
        try {
          await callbacks.current.save(nextValue);
          if (currentRevision === revision.current) {
            dirty.current = false;
            callbacks.current.onSaved();
          }
        } catch (error) {
          callbacks.current.onError(error);
        }
      });
    }, 800);
    return () => clearTimeout(timeout);
  }, [localValue]);

  function changeValue(input: string) {
    const number = input === "" ? 0 : Number(input);
    if (!Number.isFinite(number)) return;
    const clamped = Math.min(20, Math.max(0, number));
    revision.current += 1;
    dirty.current = true;
    setLocalValue(input === "" ? "" : String(clamped));
    callbacks.current.onPreview(clamped);
  }

  return { localValue, changeValue };
}
