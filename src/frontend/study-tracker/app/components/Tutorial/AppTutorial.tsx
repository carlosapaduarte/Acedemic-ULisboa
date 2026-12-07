import React, { useEffect, useRef, useState } from "react";
import Joyride from "react-joyride";
import { ACTIONS, CallBackProps, EVENTS, STATUS, Step } from "react-joyride";
import { useLocation } from "@remix-run/react";
import { Trans, useTranslation } from "react-i18next";
import styles from "./appTutorial.module.css";
import { IconContext } from "react-icons";
import {
  FaBolt,
  FaBullseye,
  FaCalendarDays,
  FaChartColumn,
  FaClock,
  FaFolderOpen,
  FaGraduationCap,
  FaLink,
  FaListCheck,
  FaLock,
  FaMagnifyingGlass,
  FaPalette,
  FaPen,
  FaPenToSquare,
  FaRocket,
  FaStopwatch,
  FaUnlock,
} from "react-icons/fa6";
import { service, UserInfo } from "~/service/service";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";
import {
  isOnboardingMenuNavStep,
  ONBOARDING_HAMBURGER_STEP,
  useTutorialMenu,
} from "./TutorialContext";

interface AppTutorialProps {
  user: UserInfo | null;
  refreshUser: () => void;
}

const tutorialListStyle = { paddingLeft: "20px", marginTop: "10px" };
const FIRST_UC = ".tutorial-target-uc-simulator-first";

export function AppTutorial({ user, refreshUser }: AppTutorialProps) {
  const [mounted, setMounted] = useState(false);
  const [run, setRun] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [tutorialKey, setTutorialKey] = useState("");
  const [stepIndex, setStepIndex] = useState(0);
  const [tasksAlreadyExist, setTasksAlreadyExist] = useState(false);
  const [ucCardExists, setUcCardExists] = useState(false);
  const [ucLockExists, setUcLockExists] = useState(false);
  const taskModalOpenedRef = useRef(false);
  const savedTutorialsRef = useRef<Set<string>>(new Set());
  // Closing a step with "X" pauses the tour on that step; the floating button resumes it.
  const [paused, setPaused] = useState(false);
  const pausedPathRef = useRef<string | null>(null);
  const location = useLocation();
  const targetRetryRef = useRef<Record<number, number>>({});
  const { setPreventSidebarClose, setSidebarOpen } = useTutorialMenu();

  const { t, i18n } = useTranslation(["tutorial", "settings"]);
  const { notify } = useAppFeedback();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Movido para dentro para aceder ao t() de forma limpa!
  const TUTORIAL_STEPS = {
    general: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <h3>{t("tutorial:welcome_title")} <FaGraduationCap aria-hidden="true" /></h3>
            <p>
              {t("tutorial:welcome_description")}
            </p>
            <div className={styles.languageButtons} aria-label={t("tutorial:choose_language")}>
              <button
                type="button"
                className={styles.languageButton}
                data-language="pt"
                aria-pressed={i18n.language.startsWith("pt")}
                aria-label="Português"
                onClick={() => i18n.changeLanguage("pt-PT")}
              />
              <button
                type="button"
                className={styles.languageButton}
                data-language="en"
                aria-pressed={i18n.language.startsWith("en")}
                aria-label="English"
                onClick={() => i18n.changeLanguage("en-GB")}
              />
            </div>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-dashboard-container",
        content: t("tutorial:dashboard"),
        placement: "bottom" as const,
      },
      {
        target: ".tutorial-target-mood-tracker",
        content: t("tutorial:mood"),
      },
      {
        target: ".tutorial-target-hamburger",
        content: (
          <div>
            <strong>{t("tutorial:menu_title")}</strong>
            <p>{t("tutorial:menu_description")}</p>
          </div>
        ),
        spotlightClicks: true,
        hideFooter: true,
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-calendar",
        content: t("tutorial:calendar"),
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-tasks",
        content: t("tutorial:tasks"),
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-study",
        content: t("tutorial:study"),
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-statistics",
        content: t("tutorial:statistics"),
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: "body",
        placement: "center" as const,
        content: t("tutorial:done"),
      },
    ],

    tasks_page: [
      {
        target: ".tutorial-target-tasks-title",
        content: t("tutorial:tasks_welcome"),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-tasks-create",
        content: t("tutorial:tasks_create"),
        placement: "bottom" as const,
        // Without tasks the next step has no target: the user must create one first.
        hideFooter: !tasksAlreadyExist,
        spotlightClicks: true,
        disableOverlayClose: true,
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-tasks-list",
        content: t("tutorial:tasks_list"),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-tasks-filter",
        content: t("tutorial:tasks_filter"),
        placement: "bottom" as const,
        disableBeacon: true,
      },
    ],

    statistics_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div style={{ textAlign: "center" }}>
            <strong>{t("tutorial:stats_title")} <FaChartColumn aria-hidden="true" /></strong>
            <p>{t("tutorial:stats_intro")}</p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-stats-summary",
        placement: "bottom" as const,
        content: t("tutorial:stats_summary"),
      },
      {
        target: ".tutorial-target-stats-energy",
        placement: "top" as const,
        content: <>{t("tutorial:stats_energy")} <FaBolt aria-hidden="true" />: {t("tutorial:stats_energy_description")}</>,
      },
      {
        target: ".tutorial-target-stats-tasks",
        placement: "top" as const,
        content: <>{t("tutorial:stats_tasks")} <FaListCheck aria-hidden="true" />: {t("tutorial:stats_tasks_description")}</>,
      },
      {
        target: ".tutorial-target-stats-focus",
        placement: "top" as const,
        content: <>{t("tutorial:stats_focus")} <FaStopwatch aria-hidden="true" />: {t("tutorial:stats_focus_description")}</>,
      },
      {
        target: ".tutorial-target-stats-drilldown",
        placement: "top" as const,
        content: <>{t("tutorial:stats_detail")} <FaMagnifyingGlass aria-hidden="true" />: {t("tutorial:stats_detail_description")}</>,
      },
    ],

    pomodoro_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div style={{ textAlign: "center", maxWidth: "500px" }}>
            <strong>{t("tutorial:pomodoro_title")} <FaClock aria-hidden="true" /></strong>
            <p>{t("tutorial:pomodoro_intro")}</p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-pomodoro-timer",
        placement: "bottom" as const,
        content: t("tutorial:pomodoro_timer"),
      },
      {
        target: ".tutorial-target-pomodoro-events",
        placement: "right" as const,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:pomodoro_agenda")} <FaCalendarDays aria-hidden="true" /></strong>
            <p>{t("tutorial:pomodoro_agenda_description")}</p>
          </div>
        ),
      },
      {
        target: ".tutorial-target-pomodoro-tasks",
        placement: "left" as const,
        content: t("tutorial:pomodoro_tasks"),
      },
      {
        target: ".tutorial-target-pomodoro-start",
        placement: "bottom" as const,
        content: <>{t("tutorial:pomodoro_start")} <FaRocket aria-hidden="true" /></>,
      },
    ],

    notes_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <strong>{t("tutorial:notes_title")} <FaFolderOpen aria-hidden="true" /></strong>
            <p>{t("tutorial:notes_intro")}</p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-notes-search",
        placement: "bottom" as const,
        content: t("tutorial:notes_search"),
      },
      {
        target: ".tutorial-target-notes-actions",
        placement: "bottom" as const,
        content: (
          <div style={{ textAlign: "left" }}>
            <ul style={tutorialListStyle}>
              <li>{t("tutorial:notes_create_note")}</li>
              <li>{t("tutorial:notes_create_folder")}</li>
            </ul>
          </div>
        ),
      },
      {
        target: ".tutorial-target-notes-link",
        placement: "bottom" as const,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:notes_link_title")} <FaLink aria-hidden="true" /></strong>
            <p>{t("tutorial:notes_link")}</p>
          </div>
        ),
      },
      {
        target: ".tutorial-target-notes-list",
        placement: "top" as const,
        content: t("tutorial:notes_list"),
      },
    ],

    curricular_units_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <strong>{t("tutorial:uc_title")} <FaGraduationCap aria-hidden="true" /></strong>
            <p>{t("tutorial:uc_intro")}</p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-uc-period",
        placement: "top" as const,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_period_title")}</strong>
            <ul style={tutorialListStyle}>
              <li>{t("tutorial:uc_period_year")}</li>
              <li>{t("tutorial:uc_period_semester")}</li>
            </ul>
          </div>
        ),
        spotlightClicks: true,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-uc-empty-form",
        placement: "top" as const,
        content: t("tutorial:uc_create_first"),
        spotlightClicks: true,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-uc-stats",
        placement: "bottom" as const,
        content: t("tutorial:uc_stats"),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-uc-create-more",
        placement: "left" as const,
        content: t("tutorial:uc_create_more"),
        disableBeacon: true,
      },
    ],

    curricular_units_card: [
      {
        target: ".tutorial-target-uc-simulator-first",
        placement: "top" as const,
        disableBeacon: true,
        content: (
          <div>
            <strong>{t("tutorial:uc_card_title")} <FaGraduationCap aria-hidden="true" /></strong>
            <p>{t("tutorial:uc_card_intro")}</p>
          </div>
        ),
      },
      {
        target: `${FIRST_UC} .tutorial-target-uc-create-grade`,
        placement: "top" as const,
        disableBeacon: true,
        spotlightClicks: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_components_title")}</strong>
            <ul style={tutorialListStyle}>
              <li>{t("tutorial:uc_components_weights")}</li>
              <li>{t("tutorial:uc_components_values")}</li>
            </ul>
          </div>
        ),
      },
      {
        target: `${FIRST_UC} .tutorial-target-uc-target`,
        placement: "bottom" as const,
        disableBeacon: true,
        spotlightClicks: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_target_title")} <FaBullseye aria-hidden="true" /></strong>
            <p>{t("tutorial:uc_target_set")}</p>
          </div>
        ),
      },
      {
        target: `${FIRST_UC} .tutorial-target-uc-progress`,
        placement: "bottom" as const,
        disableBeacon: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_progress_title")}</strong>
            <p>{t("tutorial:uc_target_scenarios")}</p>
          </div>
        ),
      },
    ],

    // Shown only once the first assessment component exists, so the padlock is on screen.
    curricular_units_lock: [
      {
        target: `${FIRST_UC} .tutorial-target-uc-lock`,
        placement: "left" as const,
        disableBeacon: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_lock_title")} <FaLock aria-hidden="true" /></strong>
            <ul style={tutorialListStyle}>
              <li><Trans i18nKey="tutorial:uc_lock_open" components={{ unlockIcon: <FaUnlock aria-hidden="true" />, b: <strong /> }} /></li>
              <li><Trans i18nKey="tutorial:uc_lock_closed" components={{ lockIcon: <FaLock aria-hidden="true" />, b: <strong /> }} /></li>
              <li>{t("tutorial:uc_lock_undo")}</li>
            </ul>
          </div>
        ),
      },
      {
        target: `${FIRST_UC} .tutorial-target-uc-bar`,
        placement: "bottom" as const,
        disableBeacon: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_bar_title")}</strong>
            <p>{t("tutorial:uc_target_bar")}</p>
          </div>
        ),
      },
    ],
  };

  useEffect(() => {
    if (!user) return;
    const seen = (user.tutorial_progress || []).filter(
      (seenKey) => !((run || paused) && seenKey === tutorialKey),
    );
    let stepsToRun: Step[] = [];
    let key = "";

    const isPT = i18n.language ? i18n.language.startsWith("pt") : true;

    const image1 = isPT
      ? "/tracker/tutorial/tutorial-evento-1-pt.png"
      : "/tracker/tutorial/tutorial-evento-1-en.png";
    const image2 = isPT
      ? "/tracker/tutorial/tutorial-evento-2-pt.png"
      : "/tracker/tutorial/tutorial-evento-2-en.png";

    const dynamicCalendarSteps: Step[] = [
      {
        target: ".rbc-calendar",
        content: (
          <div>
            <strong>{t("tutorial:calendar_title")} <FaCalendarDays aria-hidden="true" /></strong>
            <p>{t("tutorial:calendar_intro")}</p>
          </div>
        ),
        placement: "auto",
        disableBeacon: true,
      },
      {
        target: "body",
        placement: "center",
        content: (
          <div style={{ textAlign: "center", maxWidth: "800px" }}>
            <strong>{t("tutorial:calendar_form_dates")} <FaPenToSquare aria-hidden="true" /></strong>
            <img
              src={image1}
              alt={t("tutorial:calendar_form_dates_image")}
              style={{ width: "100%", borderRadius: "8px", margin: "15px 0" }}
            />
          </div>
        ),
      },
      {
        target: "body",
        placement: "center",
        content: (
          <div style={{ textAlign: "center", maxWidth: "800px" }}>
            <strong>{t("tutorial:calendar_form_customization")} <FaPalette aria-hidden="true" /></strong>
            <img
              src={image2}
              alt={t("tutorial:calendar_form_customization_image")}
              style={{ width: "100%", borderRadius: "8px", margin: "15px 0" }}
            />
          </div>
        ),
      },
      {
        target: ".tutorial-target-calendar-create",
        content: (
          <div>
            <strong>{t("tutorial:calendar_your_turn")} <FaRocket aria-hidden="true" /></strong>
            <p>{t("tutorial:calendar_finish")}</p>
          </div>
        ),
        placement: "bottom",
      },
    ];

    if (["/", "/tracker", "/tracker/"].includes(location.pathname) && !seen.includes("onboarding_general")) {
      stepsToRun = TUTORIAL_STEPS.general;
      key = "onboarding_general";
    } else if (
      location.pathname.includes("/calendar") &&
      !seen.includes("page_calendar")
    ) {
      stepsToRun = dynamicCalendarSteps;
      key = "page_calendar";
    } else if (
      location.pathname.includes("/statistics") &&
      !seen.includes("page_statistics")
    ) {
      stepsToRun = TUTORIAL_STEPS.statistics_page;
      key = "page_statistics";
    } else if (
      location.pathname.includes("/pomodoro") &&
      !seen.includes("page_pomodoro")
    ) {
      stepsToRun = TUTORIAL_STEPS.pomodoro_page;
      key = "page_pomodoro";
    } else if (
      /\/tasks\/?$/.test(location.pathname) &&
      !seen.includes("page_tasks")
    ) {
      stepsToRun = TUTORIAL_STEPS.tasks_page;
      key = "page_tasks";
    } else if (
      location.pathname.includes("/notes") &&
      !seen.includes("page_notes")
    ) {
      stepsToRun = TUTORIAL_STEPS.notes_page;
      key = "page_notes";
    } else if (
      location.pathname.includes("/curricular-units") &&
      !seen.includes("page_curricular_units")
    ) {
      stepsToRun = TUTORIAL_STEPS.curricular_units_page;
      key = "page_curricular_units";
    }
    else if (
      location.pathname.includes("/curricular-units") &&
      ucCardExists &&
      !seen.includes("page_curricular_units_card")
    ) {
      // Components and goal live on a UC card, so this part waits for one to exist.
      // Once the weights reach 100% the "add component" form is gone: point at the card instead.
      stepsToRun = TUTORIAL_STEPS.curricular_units_card.map((step) =>
        step.target === `${FIRST_UC} .tutorial-target-uc-create-grade` && !document.querySelector(step.target)
          ? { ...step, target: FIRST_UC }
          : step,
      );
      key = "page_curricular_units_card";
    } else if (
      location.pathname.includes("/curricular-units") &&
      ucLockExists &&
      seen.includes("page_curricular_units_card") &&
      !seen.includes("page_curricular_units_lock")
    ) {
      stepsToRun = TUTORIAL_STEPS.curricular_units_lock;
      key = "page_curricular_units_lock";
    }

    if (key && key !== tutorialKey) {
      setSteps(stepsToRun);
      setTutorialKey(key);
      setStepIndex(0);
      setPaused(false);
      setTimeout(() => setRun(true), 500);
    } else if (key && key === tutorialKey && (run || paused)) {
      setSteps(stepsToRun);
    }
  }, [user, location.pathname, i18n.language, tutorialKey, run, paused, tasksAlreadyExist, ucCardExists, ucLockExists]);

  // A paused tour belongs to its page: leaving the page drops it, so it can start
  // again from the beginning if it was never saved as seen.
  useEffect(() => {
    if (paused && pausedPathRef.current !== location.pathname) {
      setPaused(false);
      setTutorialKey("");
      setStepIndex(0);
    }
  }, [location.pathname, paused]);

  useEffect(() => {
    if (!run || tutorialKey !== "onboarding_general") {
      setPreventSidebarClose(false);
      return;
    }

    const onMenuNavSteps = isOnboardingMenuNavStep(stepIndex);
    setPreventSidebarClose(onMenuNavSteps);
    if (onMenuNavSteps) {
      setSidebarOpen(true);
    }
  }, [stepIndex, run, tutorialKey, setPreventSidebarClose, setSidebarOpen]);

  useEffect(() => {
    if (!run || tutorialKey !== "onboarding_general") return;
    if (stepIndex === ONBOARDING_HAMBURGER_STEP) {
      const check = setInterval(() => {
        const sidebar = document.querySelector('div[data-expanded="true"]');
        if (sidebar) {
          clearInterval(check);
          setTimeout(() => setStepIndex((prev) => prev + 1), 300);
        }
      }, 500);
      return () => clearInterval(check);
    }
  }, [stepIndex, run, tutorialKey]);

  useEffect(() => {
    if (run && tutorialKey === "page_curricular_units" && stepIndex === 1) {
      const checkPeriod = setInterval(() => {
        if (document.querySelector(".tutorial-target-uc-stats")) {
          clearInterval(checkPeriod);
          setStepIndex(2);
        }
      }, 500);
      return () => clearInterval(checkPeriod);
    }
    if (run && tutorialKey === "page_curricular_units" && stepIndex === 2) {
      const checkUCreated = setInterval(() => {
        const unitExists = document.querySelector(".tutorial-target-uc-card");
        if (unitExists) {
          clearInterval(checkUCreated);
          setStepIndex(3);
        }
      }, 500);
      return () => clearInterval(checkUCreated);
    }
  }, [stepIndex, run, tutorialKey]);

  useEffect(() => {
    if (!location.pathname.includes("/curricular-units")) {
      setUcCardExists(false);
      setUcLockExists(false);
      return;
    }
    const check = () => {
      setUcCardExists(!!document.querySelector(".tutorial-target-uc-card"));
      setUcLockExists(!!document.querySelector(`${FIRST_UC} .tutorial-target-uc-lock`));
    };
    check();
    const interval = setInterval(check, 1000);
    return () => clearInterval(interval);
  }, [location.pathname]);

  // Tasks tutorial: pause while the create modal is open (the Joyride overlay would
  // cover it) and continue to the list once the first task exists.
  useEffect(() => {
    if (tutorialKey !== "page_tasks" || paused) return;
    if (stepIndex === 0 && run) {
      setTasksAlreadyExist(!!document.querySelector(".tutorial-target-tasks-list"));
      return;
    }
    if (stepIndex !== 1) return;
    const check = setInterval(() => {
      const modalOpen = !!document.querySelector(".tutorial-target-task-modal");
      if (modalOpen) {
        if (!taskModalOpenedRef.current) {
          taskModalOpenedRef.current = true;
          setRun(false);
        }
        return;
      }
      if (!taskModalOpenedRef.current) return;
      taskModalOpenedRef.current = false;
      const hasTasks = !!document.querySelector(".tutorial-target-tasks-list");
      setTasksAlreadyExist(hasTasks);
      if (hasTasks) setStepIndex(2);
      setRun(true);
    }, 200);
    return () => clearInterval(check);
  }, [stepIndex, run, tutorialKey, paused]);

  const resumeTutorial = () => {
    setPaused(false);
    setRun(true);
  };

  const handleJoyrideCallback = async (data: CallBackProps) => {
    const { status, action, type, index } = data;

    if (type === EVENTS.TARGET_NOT_FOUND) {
      const target = steps[index]?.target;
      if (tutorialKey === "onboarding_general") {
        if (
          typeof target === "string" &&
          target.startsWith(".tutorial-target-nav")
        ) {
          const retries = targetRetryRef.current[index] ?? 0;
          if (retries < 5) {
            targetRetryRef.current[index] = retries + 1;
            setSidebarOpen(true);
            window.setTimeout(() => setStepIndex(index), 150);
            return;
          }
          setStepIndex(index + 1);
          return;
        }
      }
      if (tutorialKey === "page_curricular_units") {
        setStepIndex(index + 1);
        return;
      }

      // Joyride can report a target missing during route transitions or while
      // conditional content is mounting. Pause the tour before Popper measures
      // the missing node, then retry briefly and skip only if it never appears.
      if (typeof target === "string") {
        const retries = targetRetryRef.current[index] ?? 0;
        targetRetryRef.current[index] = retries + 1;
        setRun(false);
        window.setTimeout(() => {
          if (document.querySelector(target)) {
            setStepIndex(index);
            setRun(true);
          } else if (retries < 4) {
            setStepIndex(index);
            setRun(true);
          } else {
            setStepIndex(index + 1);
            setRun(true);
          }
        }, 250);
        return;
      }
    }

    if (type === EVENTS.STEP_AFTER && action === ACTIONS.CLOSE) {
      setRun(false);
      setStepIndex(index);
      setPreventSidebarClose(false);
      pausedPathRef.current = location.pathname;
      setPaused(true);
      return;
    }

    if (type === EVENTS.STEP_AFTER) {
      setStepIndex(index + (action === ACTIONS.PREV ? -1 : 1));
      // Save as soon as the user engages with the tour, so a refresh or leaving the
      // page midway does not restart a tutorial that was already followed.
      if (action !== ACTIONS.PREV && tutorialKey) {
        void saveTutorialProgress(tutorialKey, false);
      }
    }

    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      setRun(false);
      setPaused(false);
      setPreventSidebarClose(false);
      targetRetryRef.current = {};
      if (tutorialKey) {
        await saveTutorialProgress(tutorialKey, true);
      }
    }
  };

  const saveTutorialProgress = async (key: string, refresh: boolean) => {
    if (savedTutorialsRef.current.has(key)) {
      if (refresh) refreshUser();
      return;
    }
    savedTutorialsRef.current.add(key);
    try {
      await service.markTutorialAsSeen(key);
      // Refreshing mid-tour would not stop it (seen keys are only checked on start),
      // but keep it for the end so the user state is up to date.
      if (refresh) refreshUser();
    } catch {
      savedTutorialsRef.current.delete(key);
      notify({ type: "error", message: t("settings:tutorial_save_error") });
    }
  };

  if (!mounted) return null;

  return (
    <IconContext.Provider value={{ style: { display: "inline-block", verticalAlign: "-0.125em" } }}>
      <Joyride
        steps={steps}
        run={run}
        stepIndex={stepIndex}
        continuous
        showSkipButton
        showProgress
        callback={handleJoyrideCallback}
        disableScrollParentFix
        floaterProps={{ disableAnimation: true }}
        styles={{
          options: {
            primaryColor: "#990553",
            zIndex: 100000,
            width: "min(70vw, 650px)",
          },
          spotlight: {
            borderRadius: 16,
          },
          buttonNext: { backgroundColor: "var(--color-3)", color: "var(--text-color-2)" },
          buttonBack: { color: "var(--color-3)" },
          buttonSkip: { color: "var(--color-3)" },
          buttonClose: { color: "var(--color-3)" },
        }}
        locale={{
          back: t("tutorial:back", "Anterior"),
          close: t("tutorial:close", "Fechar"),
          last: t("tutorial:last", "Concluir"),
          next: t("tutorial:next", "Próximo"),
          // Joyride fills {step}/{steps}; i18next only interpolates {{...}}.
          nextLabelWithProgress: t("tutorial:next_with_progress"),
          skip: t("tutorial:skip", "Saltar"),
        }}
      />
      {paused && (
        <button
          type="button"
          className={styles.resumeButton}
          onClick={resumeTutorial}
          aria-label={t("tutorial:resume")}
          title={t("tutorial:resume")}
        />
      )}
    </IconContext.Provider>
  );
}
