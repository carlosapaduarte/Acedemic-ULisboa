import { createContext, useContext, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Event } from "~/service/service";
import { usePomodoro } from "./usePomodoro";

type Configuration = {
  onSessionEnd: (minutes: number, taskIds: number[]) => void;
  onDismissBlock: () => void;
  taskIds: number[];
};
type Controller = ReturnType<typeof usePomodoro>;
const PomodoroContext = createContext<{
  controller: Controller;
  configure: (configuration: Configuration | null) => void;
} | null>(null);

export function PomodoroProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const configuration = useRef<Configuration | null>(null);
  const controller = usePomodoro(
    (minutes, taskIds) => configuration.current?.onSessionEnd(minutes, taskIds),
    () => configuration.current?.onDismissBlock(),
    () => configuration.current?.taskIds ?? [],
    enabled,
  );
  return <PomodoroContext.Provider value={{
    controller,
    configure: next => { configuration.current = next; },
  }}>{children}</PomodoroContext.Provider>;
}

export function usePomodoroController(
  onSessionEnd: (minutes: number, taskIds: number[]) => void,
  activeBlock: Event | undefined,
  onDismissBlock: () => void,
  taskIds: number[],
) {
  const context = useContext(PomodoroContext);
  if (!context) throw new Error("Missing Pomodoro provider");
  useEffect(() => {
    context.configure({ onSessionEnd, onDismissBlock, taskIds });
    return () => context.configure(null);
  });
  const { controller } = context;
  useEffect(() => {
    if (controller.ready && activeBlock && !controller.timerStopDate) {
      const seconds = Math.ceil((activeBlock.endDate.getTime() - Date.now()) / 1000);
      if (seconds > 0) controller.onTimeSelected(seconds / 60, 5, 1);
    }
  }, [controller.ready, activeBlock?.id]);
  return controller;
}
