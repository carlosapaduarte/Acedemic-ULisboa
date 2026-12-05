import { useCallback, useEffect, useRef, useState } from "react";
import { service, Task } from "~/service/service";
import { useSetGlobalError } from "~/components/error/GlobalErrorContainer";
import { NotAuthorizedError } from "~/service/error";
import { createRequestGuard } from "./requestGuard";

export function useTaskList(filterUncompletedTasks: boolean) {
    const [tasks, setTasks] = useState<Task[] | undefined>(undefined);
    const setGlobalError = useSetGlobalError();
    const guard = useRef(createRequestGuard());

    const refreshTasks = useCallback(() => {
        const isCurrent = guard.current.start();
        service.getTasks(filterUncompletedTasks)
            .then((tasksUpdated: Task[]) => {
                if (isCurrent()) setTasks(tasksUpdated);
            })
            .catch((error) => {
                if (!isCurrent()) return;
                if (error instanceof NotAuthorizedError) {
                    setGlobalError(error);
                    return;
                }
                // Avoid an endless loading state; keep what was already shown.
                setTasks((previous) => previous ?? []);
            });
    }, [filterUncompletedTasks, setGlobalError]);

    useEffect(() => {
        const currentGuard = createRequestGuard();
        guard.current = currentGuard;
        refreshTasks();
        return () => currentGuard.dispose();
    }, [refreshTasks]);

    return { tasks, setTasks, refreshTasks };
}
