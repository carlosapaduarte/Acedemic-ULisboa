import React, { useEffect, useMemo, useState } from "react";
import { service, Task, Tag } from "~/service/service";

import { Button, Dialog, DialogTrigger, Modal } from "react-aria-components";
import "../tasks/CreateTask/createTaskReactAriaModal.css";
import styles from "../tasks/CreateTask/createTask.module.css";
import pageStyles from "./taskPage.module.css";
import classNames from "classnames";
import { CreateTaskForm } from "~/routes/tasks/CreateTask/CreateTaskForm/CreateTaskForm";
import { useTranslation } from "react-i18next";
import { CreateTaskInputDto, SlotToWorkDto } from "~/service/output_dtos";
import { SecondModalContext } from "../tasks/CreateTask/SecondModalContext";
import { hasInvalidSlotRanges } from "~/routes/tasks/CreateTask/slotValidation";
import { useSetGlobalError } from "~/components/error/GlobalErrorContainer";
import { NotAuthorizedError } from "~/service/error";
import { FaXmark } from "react-icons/fa6";
import { CreateTagModal } from "~/components/TagsModal/CreateTagModal";
import calendarStyles from "~/routes/calendar/CreateEvent/EventModal.module.css";

function useEditTask(task: Task) {
  const [title, setTitle] = useState<string | undefined>(undefined);
  const [description, setDescription] = useState<string | undefined>(undefined);
  const [deadline, setDeadline] = useState<Date | undefined>(undefined);
  const [priority, setPriority] = useState<string | null>(null);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [subTasks, setSubTasks] = useState<CreateTaskInputDto[]>([]);
  const [isMicroTask, setIsMicroTask] = useState<boolean>(false);
  const [originalTaskTitle, setOriginalTaskTitle] = useState<string>("");

  const [slotsToWork, setSlotsToWork] = useState<SlotToWorkDto[]>([]);
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [isEditTagModalOpen, setIsEditTagModalOpen] = useState(false);
  const setGlobalError = useSetGlobalError();

  const refreshTags = async () => {
    try {
      const freshTags = await service.fetchUserTags();
      setAvailableTags(freshTags);
    } catch (error) {
      console.error("Falha ao buscar tags atualizadas:", error);
    }
  };

  useEffect(() => {
    let active = true;
    if (task) {
      setTitle(task.data.title);
      setDescription(task.data.description);
      setDeadline(task.data.deadline);
      setPriority(task.data.priority);
      setStatus(task.data.status);
      setSlotsLoaded(false);
      setSlotsToWork([]);
      setSelectedTags(task.data.tags || []);
      setIsMicroTask(task.data.is_micro_task);
      setOriginalTaskTitle(task.data.title);
      setSubTasks([]);
      refreshTags();
      service
        .getAllUserEvents()
        .then((events) => {
          if (!active) return;
          setSlotsToWork(
            events
              .filter((event) => event.task_id === task.id)
              .map((event) => ({
                start: event.startDate,
                end: event.endDate,
              })),
          );
          setSlotsLoaded(true);
        })
        .catch((error) => {
          if (!active) return;
          // Editing stays disabled (slotsLoaded=false); only auth errors are global.
          if (error instanceof NotAuthorizedError) {
            setGlobalError(error);
          } else {
            console.error("Failed to load task work slots:", error);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [task, setGlobalError]);

  function clearFields() {
    setTitle(undefined);
    setDescription(undefined);
    setDeadline(undefined);
    setPriority(null);
    setStatus(undefined);
    setSubTasks([]);
    setSlotsToWork([]);
    setSlotsLoaded(false);
    setSelectedTags([]);
    setIsMicroTask(false);
    setOriginalTaskTitle("");
  }

  return {
    title,
    setTitle,
    description,
    setDescription,
    deadline,
    setDeadline,
    priority,
    setPriority,
    status,
    setStatus,
    slotsToWork,
    setSlotsToWork,
    slotsLoaded,
    selectedTags,
    setSelectedTags,
    subTasks,
    clearFields,
    availableTags,
    refreshTags,
    isEditTagModalOpen,
    setIsEditTagModalOpen,
    isMicroTask,
    setIsMicroTask,
    originalTaskTitle,
  };
}

const EditTaskModal = React.memo(function EditTaskModal({
  taskId,
  task,
  onTaskUpdated,
}: {
  taskId: number;
  task: Task;
  onTaskUpdated: () => void;
}) {
  const {
    title,
    setTitle,
    description,
    setDescription,
    deadline,
    setDeadline,
    priority,
    setPriority,
    status,
    slotsToWork,
    setSlotsToWork,
    slotsLoaded,
    selectedTags,
    setSelectedTags,
    subTasks,
    clearFields,
    availableTags,
    refreshTags,
    isEditTagModalOpen,
    setIsEditTagModalOpen,
    isMicroTask,
    setIsMicroTask,
    originalTaskTitle,
  } = useEditTask(task);

  const { t } = useTranslation(["task"]);
  const setGlobalError = useSetGlobalError();
  const [isSaving, setIsSaving] = useState(false);
  const [isCreateTagModalOpen, setIsCreateTagModalOpen] = useState(false);

  const finishCreatingTaskButtonDisabled =
    !title || !slotsLoaded || hasInvalidSlotRanges(slotsToWork);

  async function handleConfirm(
    newTaskInfo: CreateTaskInputDto,
    close: () => void,
  ) {
    if (finishCreatingTaskButtonDisabled || isSaving) {
      return;
    }

    setIsSaving(true);
    try {
      await service.updateTask(
        taskId,
        newTaskInfo,
        originalTaskTitle || task.data.title,
      );
      onTaskUpdated();
      clearFields();
      close();
    } catch (error) {
      setGlobalError(
        error instanceof Error ? error : new Error(String(error)),
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
    <Modal>
      <Dialog>
        {({ close }) => (
          <div className={styles.newTaskModalContainer}>
            <Button
              className={classNames(styles.closeButton)}
              onPress={close}
              aria-label={t("task:close", "Fechar")}
            >
              <FaXmark aria-hidden="true" />
            </Button>
            <h1 className={styles.newTaskTitleText}>
              {t("task:edit_task_title")}
            </h1>
            <div className={styles.newTaskFormContainer}>
              <CreateTaskForm
                description={description}
                setDescription={setDescription}
                slotsToWork={slotsToWork}
                setSlotsToWork={setSlotsToWork}
                deadline={deadline}
                setDeadline={setDeadline}
                selectedTagIds={selectedTags}
                setSelectedTagIds={setSelectedTags}
                availableTags={availableTags}
                refreshTags={refreshTags}
                setIsEditTagModalOpen={setIsEditTagModalOpen}
                setIsCreateTagModalOpen={setIsCreateTagModalOpen}
                title={title}
                setTitle={setTitle}
                priority={priority}
                setPriority={setPriority}
                isMicroTask={isMicroTask}
                setIsMicroTask={setIsMicroTask}
              />
            </div>
            <div className={styles.finishCreatingTaskButtonContainer}>
              <Button
                className={classNames(styles.finishCreatingTaskButton)}
                isDisabled={finishCreatingTaskButtonDisabled || isSaving}
                onPress={() => {
                  void handleConfirm(
                    {
                      title: title!,
                      description,
                      deadline,
                      priority,
                      tags: selectedTags,
                      status: status ?? "not_completed",
                      subTasks,
                      slotsToWork,
                      is_micro_task: isMicroTask,
                    },
                    close,
                  );
                }}
              >
                {isSaving ? t("task:saving", "A guardar...") : t("task:update_task")}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </Modal>
    <Modal
      isOpen={isCreateTagModalOpen}
      onOpenChange={setIsCreateTagModalOpen}
      className={calendarStyles.createTagModal}
    >
      <Dialog aria-label={t("task:add_new_tag")}>
        {({ close }) => (
          <CreateTagModal onTagCreated={refreshTags} close={close} />
        )}
      </Dialog>
    </Modal>
    </>
  );
});

const ModalWrapper = React.memo(function ModalWrapper({
  taskId,
  task,
  onTaskUpdated,
  children,
}: {
  taskId: number;
  task: Task;
  onTaskUpdated: () => void;
  children: JSX.Element;
}) {
  const [isSecondModalOpen, setIsSecondModalOpen] = useState(false);
  const [secondModalContent, setSecondModalContent] = useState<
    JSX.Element | undefined
  >(undefined);
  const [secondModalClass, setSecondModalClass] = useState<string | undefined>(
    undefined,
  );

  const secondModalContextValue = useMemo(
    () => ({
      isSecondModalOpen,
      setIsSecondModalOpen,
      secondModalContent,
      setSecondModalContent,
      secondModalClass,
      setSecondModalClass,
    }),
    [
      isSecondModalOpen,
      setIsSecondModalOpen,
      secondModalContent,
      setSecondModalContent,
      secondModalClass,
      setSecondModalClass,
    ],
  );

  return (
    <DialogTrigger>
      {children}
      <SecondModalContext.Provider value={secondModalContextValue}>
        <EditTaskModal
          task={task}
          taskId={taskId}
          onTaskUpdated={onTaskUpdated}
        />
      </SecondModalContext.Provider>
      <Modal
        isOpen={isSecondModalOpen}
        onOpenChange={setIsSecondModalOpen}
        className={secondModalClass}
      >
        {secondModalContent}
      </Modal>
    </DialogTrigger>
  );
});

export function EditTaskButton({
  taskId,
  task,
  onTaskUpdated,
}: {
  taskId: number;
  task: Task;
  onTaskUpdated: () => void;
}) {
  const { t } = useTranslation(["task"]);

  return (
    <ModalWrapper taskId={taskId} task={task} onTaskUpdated={onTaskUpdated}>
      <Button className={classNames(pageStyles.button)}>
        {t("task:update_task")}
      </Button>
    </ModalWrapper>
  );
}
