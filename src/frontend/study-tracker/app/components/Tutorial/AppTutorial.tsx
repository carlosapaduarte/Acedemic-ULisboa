import React, { useEffect, useRef, useState } from "react";
import Joyride from "react-joyride";
import { ACTIONS, CallBackProps, EVENTS, STATUS, Step } from "react-joyride";
import { useLocation } from "@remix-run/react";
import { Trans, useTranslation } from "react-i18next";
import { IconContext } from "react-icons";
import {
  FaBolt,
  FaBullseye,
  FaCalendarDays,
  FaChartColumn,
  FaClock,
  FaFolderOpen,
  FaGraduationCap,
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

export function AppTutorial({ user, refreshUser }: AppTutorialProps) {
  const [run, setRun] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [tutorialKey, setTutorialKey] = useState("");
  const [stepIndex, setStepIndex] = useState(0);
  const location = useLocation();
  const targetRetryRef = useRef<Record<number, number>>({});
  const { setPreventSidebarClose, setSidebarOpen } = useTutorialMenu();

  const { t, i18n } = useTranslation(["tutorial", "settings"]);
  const { notify } = useAppFeedback();

  // Movido para dentro para aceder ao t() de forma limpa!
  const TUTORIAL_STEPS = {
    general: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <h3>Bem-vindo ao Acedemic Tracker! <FaGraduationCap aria-hidden="true" /></h3>
            <p>
              Esta aplicação vai ajudar-te a organizar o teu estudo e a manter o
              foco.
            </p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-dashboard-container",
        content:
          "Este é o teu Dashboard. O teu ponto de partida para veres o resumo do dia.",
        placement: "bottom" as const,
      },
      {
        target: ".tutorial-target-mood-tracker",
        content:
          "Monitoriza a tua energia! Usa isto diariamente para perceberes padrões de foco.",
      },
      {
        target: ".tutorial-target-hamburger",
        content: (
          <div>
            <strong>Menu de Navegação</strong>
            <p>Clica aqui para abrir o menu e continuar.</p>
          </div>
        ),
        spotlightClicks: true,
        hideFooter: true,
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-calendar",
        content: "No Calendário visualizas e crias os teus eventos.",
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-tasks",
        content:
          "A tua lista de afazeres. Cria tarefas, define prioridades e nunca falhas um prazo.",
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-study",
        content:
          "Esta é a tua Zona de Estudo. Aqui ativas o cronómetro Pomodoro, geres os teus apontamentos e Unidades Curriculares.",
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: ".tutorial-target-nav-statistics",
        content:
          "Analisa a tua performance. Vê gráficos sobre o teu foco, energia e tarefas concluídas.",
        placement: "right" as const,
        disableOverlayClose: true,
      },
      {
        target: "body",
        placement: "center" as const,
        content: "Tudo pronto! Explora a app ao teu ritmo.",
      },
    ],

    tasks_page: [
      {
        target: ".tutorial-target-tasks-header",
        content:
          "Bem-vindo às tuas Tarefas! Aqui geres TPCs, projetos e entregas.",
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-tasks-list",
        content:
          "Aqui aparecem as tuas tarefas. Podes organizá-las e marcar como concluídas.",
      },
    ],

    statistics_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div style={{ textAlign: "center" }}>
            <strong>As tuas Estatísticas <FaChartColumn aria-hidden="true" /></strong>
            <p>
              Vamos fazer uma visita rápida para entenderes os teus resultados.
            </p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-stats-summary",
        placement: "bottom" as const,
        content:
          "Aqui no topo tens um resumo rápido da semana: tempo de foco total, tarefas concluídas e apontamentos.",
      },
      {
        target: ".tutorial-target-stats-energy",
        placement: "top" as const,
        content: <>A tua Vitalidade <FaBolt aria-hidden="true" />: Vê como a tua energia flutua ao longo dos dias, baseado no teu Mood Tracker.</>,
      },
      {
        target: ".tutorial-target-stats-tasks",
        placement: "top" as const,
        content: <>O teu Trabalho <FaListCheck aria-hidden="true" />: Analisa rapidamente o volume de tarefas feitas em comparação com as que ainda faltam.</>,
      },
      {
        target: ".tutorial-target-stats-focus",
        placement: "top" as const,
        content: <>Performance Pomodoro <FaStopwatch aria-hidden="true" />: Descobre os teus padrões de foco, a tua média de tempo e as interrupções.</>,
      },
      {
        target: ".tutorial-target-stats-drilldown",
        placement: "top" as const,
        content: <>Análise Detalhada <FaMagnifyingGlass aria-hidden="true" />: Por fim, usa esta zona para explorares dados mais específicos do teu histórico. Tudo pronto!</>,
      },
    ],

    pomodoro_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div style={{ textAlign: "center", maxWidth: "500px" }}>
            <strong>A técnica Pomodoro <FaClock aria-hidden="true" /></strong>
            <p>
              Esta página foi desenhada para te ajudar a manter o foco! O método
              Pomodoro consiste em estudar intensamente por um período de tempo,
              seguido de uma pausa curta.
            </p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-pomodoro-timer",
        placement: "bottom" as const,
        content:
          "Aqui podes personalizar os teus tempos de Foco e de Pausa para a sessão que vais iniciar.",
      },
      {
        target: ".tutorial-target-pomodoro-events",
        placement: "right" as const,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>A tua Agenda <FaCalendarDays aria-hidden="true" /></strong>
            <p>
              Este painel é de visualização. Serve para teres a certeza que não
              inicias um bloco de estudo longo em cima de uma Aula ou Reunião
              iminente!
            </p>
          </div>
        ),
      },
      {
        target: ".tutorial-target-pomodoro-tasks",
        placement: "left" as const,
        content:
          "Seleciona as tarefas da tua lista nas quais te queres focar durante este bloco. Quando terminares, podes marcá-las como concluídas!",
      },
      {
        target: ".tutorial-target-pomodoro-start",
        placement: "bottom" as const,
        content: <>Tudo pronto? Clica em Confirmar para o teu cronómetro começar a contar. Bom estudo! <FaRocket aria-hidden="true" /></>,
      },
    ],

    notes_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <strong>Apontamentos <FaFolderOpen aria-hidden="true" /></strong>
            <p>
              Organiza os teus materiais de estudo. Cada UC que criares terá a
              sua própria pasta automática aqui.
            </p>
          </div>
        ),
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-notes-search",
        placement: "bottom" as const,
        content:
          "Procura ficheiros pelo nome em todas as pastas de uma só vez.",
      },
      {
        target: ".tutorial-target-notes-list",
        placement: "top" as const,
        content:
          "Clica numa pasta para gerir os ficheiros dessa disciplina ou carregar novos documentos.",
      },
    ],

    curricular_units_page: [
      {
        target: "body",
        placement: "center" as const,
        content: (
          <div>
            <strong>{t("tutorial:uc_intro_title")} <FaGraduationCap aria-hidden="true" /></strong>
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
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_create_title")}</strong>
            <ul style={tutorialListStyle}>
              <li>{t("tutorial:uc_create_name")}</li>
              <li>{t("tutorial:uc_create_ects")}</li>
              <li>{t("tutorial:uc_create_min")}</li>
            </ul>
          </div>
        ),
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
        content: <Trans i18nKey="tutorial:uc_create_more" components={{ editIcon: <FaPen aria-hidden="true" /> }} />,
        disableBeacon: true,
      },
      {
        target: ".tutorial-target-uc-simulator-first",
        placement: "top" as const,
        disableBeacon: true,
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
        target: ".tutorial-target-uc-simulator-first",
        placement: "top" as const,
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
        target: ".tutorial-target-uc-simulator-first",
        placement: "top" as const,
        disableBeacon: true,
        content: (
          <div style={{ textAlign: "left" }}>
            <strong>{t("tutorial:uc_target_title")} <FaBullseye aria-hidden="true" /></strong>
            <ul style={tutorialListStyle}>
              <li>{t("tutorial:uc_target_set")}</li>
              <li>{t("tutorial:uc_target_bar")}</li>
              <li>{t("tutorial:uc_target_scenarios")}</li>
            </ul>
          </div>
        ),
      },
    ],
  };

  useEffect(() => {
    if (!user) return;
    const seen = user.tutorial_progress || [];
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
            <strong>Calendário <FaCalendarDays aria-hidden="true" /></strong>
            <p>
              Para criares um evento, podes clicar no botão "Criar" ou arrastar
              diretamente na grelha.
            </p>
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
            <strong>O Formulário: Datas e Detalhes <FaPenToSquare aria-hidden="true" /></strong>
            <img
              src={image1}
              alt="Topo do Formulário"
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
            <strong>O Formulário: Personalização e Etiquetas <FaPalette aria-hidden="true" /></strong>
            <img
              src={image2}
              alt="Fundo do Formulário"
              style={{ width: "100%", borderRadius: "8px", margin: "15px 0" }}
            />
          </div>
        ),
      },
      {
        target: ".tutorial-target-calendar-create",
        content: (
          <div>
            <strong>Agora é a tua vez! <FaRocket aria-hidden="true" /></strong>
            <p>
              Clica em "Criar" (ou arrasta no calendário) e faz um evento de
              teste. O tutorial fica por aqui, explora à vontade!
            </p>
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
      location.pathname.includes("/tasks") &&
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

    if (key && key !== tutorialKey) {
      setSteps(stepsToRun);
      setTutorialKey(key);
      setStepIndex(0);
      setTimeout(() => setRun(true), 500);
    }
  }, [user, location.pathname, i18n.language, tutorialKey]);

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

  const handleJoyrideCallback = async (data: CallBackProps) => {
    const { status, action, type, index } = data;

    if (type === EVENTS.TARGET_NOT_FOUND) {
      if (tutorialKey === "onboarding_general") {
        const target = steps[index]?.target;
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
      }
    }

    if (type === EVENTS.STEP_AFTER) {
      setStepIndex(index + (action === ACTIONS.PREV ? -1 : 1));
    }

    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      setRun(false);
      setPreventSidebarClose(false);
      targetRetryRef.current = {};
      if (tutorialKey) {
        try {
          await service.markTutorialAsSeen(tutorialKey);
          refreshUser();
        } catch {
          notify({ type: "error", message: t("settings:tutorial_save_error") });
        }
      }
    }
  };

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
    </IconContext.Provider>
  );
}
