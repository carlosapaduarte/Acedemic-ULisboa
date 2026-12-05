export type NoteSaveStatus = "saved" | "saving" | "error";

export function createNoteAutosave(
  initialContent: string,
  save: (content: string) => Promise<void>,
  onStatus: (status: NoteSaveStatus) => void,
) {
  let content = initialContent;
  let savedContent = initialContent;
  let queue = Promise.resolve();
  let saving = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function hasUnsavedChanges() {
    return saving || content !== savedContent;
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    const operation = queue.then(async () => {
      while (content !== savedContent) {
        const snapshot = content;
        saving = true;
        onStatus("saving");
        try {
          await save(snapshot);
          savedContent = snapshot;
        } catch (error) {
          onStatus("error");
          throw error;
        } finally {
          saving = false;
        }
      }
      onStatus("saved");
    });
    // Keep later retries available; callers still receive the rejected operation.
    queue = operation.catch(() => {});
    return operation;
  }

  function edit(nextContent: string) {
    if (nextContent === content) return;
    content = nextContent;
    clearTimeout(timer);
    onStatus(hasUnsavedChanges() ? "saving" : "saved");
    if (hasUnsavedChanges()) {
      timer = setTimeout(() => {
        // The visible error status is set by flush if the request fails.
        void flush().catch(() => {});
      }, 1500);
    }
  }

  return { edit, flush, hasUnsavedChanges };
}
