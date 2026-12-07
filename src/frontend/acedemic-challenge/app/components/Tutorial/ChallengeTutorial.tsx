import { useEffect, useMemo, useRef, useState } from "react";
import Joyride, { ACTIONS, CallBackProps, EVENTS, STATUS, Step } from "react-joyride";
import { useLocation } from "@remix-run/react";
import { useTranslation } from "react-i18next";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";
import { CHALLENGE_TUTORIAL_KEYS } from "./tutorialKeys";
import { service, UserInfo } from "~/service/service";
import { LanguageButton } from "~/components/LanguageButton/LanguageButton";
import styles from "./challengeTutorial.module.css";

type TutorialKey = typeof CHALLENGE_TUTORIAL_KEYS[number];
type TutorialStep = { target: string; text: string; optional?: boolean; languageSelector?: boolean };

const TUTORIALS: Record<TutorialKey, TutorialStep[]> = {
    challenge_level_selection: [
        { target: ".tutorial-target-level-options", text: "level_options", languageSelector: true },
        { target: ".tutorial-target-level-confirm", text: "level_confirm" },
    ],
    challenge_home: [
        { target: "body", text: "home_welcome", languageSelector: true },
        { target: ".tutorial-target-progress", text: "home_progress" },
        { target: ".tutorial-target-home-challenge", text: "home_challenge" },
        { target: ".tutorial-target-home-challenge", text: "home_completion" },
        { target: ".tutorial-target-home-notes", text: "home_notes" },
        { target: ".tutorial-target-navigation", text: "home_navigation" },
        { target: ".tutorial-target-preferences", text: "home_preferences" },
    ],
    challenge_challenges: [
        { target: ".tutorial-target-challenges-list", text: "challenges_overview" },
        { target: ".tutorial-target-challenges-list", text: "challenges_details" },
    ],
    challenge_calendar: [
        { target: ".tutorial-target-calendar-navigation", text: "calendar_navigation" },
        { target: ".tutorial-target-calendar-grid", text: "calendar_days" },
        { target: ".tutorial-target-day-info", text: "calendar_details" },
    ],
    challenge_badges: [
        { target: ".tutorial-target-badges-header", text: "badges_overview" },
        { target: ".tutorial-target-level-container", text: "badges_leagues", optional: true },
    ],
    challenge_settings: [
        { target: ".tutorial-target-profile", text: "settings_profile" },
        { target: ".tutorial-target-avatar", text: "settings_avatar" },
        { target: ".tutorial-target-settings-level", text: "settings_level" },
        { target: ".tutorial-target-settings-system", text: "settings_system" },
        { target: ".tutorial-target-settings-save", text: "settings_save" },
    ],
};

interface ChallengeTutorialProps {
    user: UserInfo | null;
    refreshUser: () => void;
    ready: boolean;
    resetVersion: number;
}

function routePage(pathname: string): string | null {
    const path = pathname.replace(/^\/challenge(?=\/|$)/, "").replace(/\/+$/, "") || "/";
    return ({ "/": "home", "/challenges": "challenges", "/calendar": "calendar", "/badges": "badges", "/settings": "settings" } as Record<string, string>)[path] ?? null;
}

export function ChallengeTutorial({ user, refreshUser, ready, resetVersion }: ChallengeTutorialProps) {
    const { t } = useTranslation(["tutorial", "settings"]);
    const { notify } = useAppFeedback();
    const location = useLocation();
    const [active, setActive] = useState<{ key: TutorialKey; steps: TutorialStep[] } | null>(null);
    const [stepIndex, setStepIndex] = useState(0);
    const [run, setRun] = useState(false);
    // Closing a step with "X" pauses the tour on that step; the floating button resumes it.
    const [paused, setPaused] = useState(false);
    const activeRef = useRef<TutorialKey | null>(null);
    const dismissedRef = useRef<TutorialKey | null>(null);
    const lastPath = useRef(location.pathname);
    const lastReset = useRef(resetVersion);
    const blockedPath = useRef<string | null>(null);
    const presented = useRef(false);

    useEffect(() => {
        if (lastPath.current !== location.pathname) {
            lastPath.current = location.pathname;
            dismissedRef.current = null;
            blockedPath.current = null;
            activeRef.current = null;
            setRun(false);
            setPaused(false);
            setActive(null);
            setStepIndex(0);
        }
        if (lastReset.current !== resetVersion) {
            lastReset.current = resetVersion;
            blockedPath.current = location.pathname;
            dismissedRef.current = null;
            activeRef.current = null;
            setRun(false);
            setPaused(false);
            setActive(null);
            setStepIndex(0);
        }
        if (!user || !ready || blockedPath.current === location.pathname) return;
        const page = routePage(location.pathname);
        if (!page) return;

        const checkPage = () => {
            const selection = (page === "home" || page === "challenges")
                && document.querySelector('[data-tutorial-page="level-selection"]');
            const pageName = selection ? "level-selection" : page;
            const marker = document.querySelector(`[data-tutorial-page="${pageName}"]`);
            const key = `challenge_${pageName.replace("-", "_")}` as TutorialKey;
            if (activeRef.current && (activeRef.current !== key || !marker)) {
                activeRef.current = null;
                setRun(false);
                setPaused(false);
                setActive(null);
                setStepIndex(0);
            }
            if (!marker) return;
            if (user.tutorial_progress?.includes(key) || dismissedRef.current === key || activeRef.current) return;
            const definitions = TUTORIALS[key];
            const required = definitions.filter((step) => !step.optional);
            if (!required.every((step) => document.querySelector(step.target))) return;
            const steps = definitions.filter((step) => !step.optional || document.querySelector(step.target));
            activeRef.current = key;
            presented.current = false;
            setActive({ key, steps });
            setStepIndex(0);
            setRun(true);
        };
        checkPage();
        const observer = new MutationObserver(checkPage);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-tutorial-page"] });
        return () => observer.disconnect();
    }, [user, ready, location.pathname, resetVersion]);

    const steps: Step[] = useMemo(() => (active?.steps ?? []).map((step) => {
        let text = step.text;
        if (text === "challenges_details") {
            const level = document.querySelector('[data-tutorial-page="challenges"]')?.getAttribute("data-tutorial-level");
            text = level === "3" ? "challenges_details_advanced" : "challenges_details_basic";
        }
        return {
            target: step.target,
            content: step.languageSelector ? (
                <div>
                    {t(`tutorial:${text}`)}
                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "0.6rem", marginTop: "1rem" }}>
                        <LanguageButton language={t("appbar:portugueseLanguage")} languageCode="pt-PT" />
                        <LanguageButton language={t("appbar:englishLanguage")} languageCode="en-GB" />
                    </div>
                </div>
            ) : t(`tutorial:${text}`),
            placement: step.target === "body" ? "center" : "auto",
            disableBeacon: true,
            // Let users interact with the highlighted element (e.g. "Confirm") while the tour runs.
            spotlightClicks: true,
        };
    }), [active, t]);

    const finish = async () => {
        if (!active || activeRef.current !== active.key) return;
        const key = active.key;
        dismissedRef.current = key;
        activeRef.current = null;
        setRun(false);
        setPaused(false);
        setActive(null);
        if (!presented.current) {
            dismissedRef.current = null;
            return;
        }
        try {
            await service.markTutorialAsSeen(key);
            refreshUser();
        } catch {
            notify({ type: "error", message: t("settings:tutorial_save_error") });
        }
    };

    const handleCallback = (data: CallBackProps) => {
        if (data.type === EVENTS.STEP_BEFORE || data.type === EVENTS.TOOLTIP) {
            presented.current = true;
        }
        if (data.status === STATUS.FINISHED || data.status === STATUS.SKIPPED) {
            void finish();
        } else if (data.type === EVENTS.STEP_AFTER && data.action === ACTIONS.CLOSE) {
            setRun(false);
            setStepIndex(data.index);
            setPaused(true);
        } else if (data.type === EVENTS.STEP_AFTER || data.type === EVENTS.TARGET_NOT_FOUND) {
            const next = data.index + (data.action === ACTIONS.PREV ? -1 : 1);
            if (next >= steps.length) void finish();
            else setStepIndex(Math.max(0, next));
        }
    };

    return (
        <>
        <Joyride
            steps={steps}
            run={run}
            stepIndex={stepIndex}
            continuous
            showSkipButton
            showProgress
            callback={handleCallback}
            disableScrollParentFix
            floaterProps={{ disableAnimation: true }}
            styles={{
                options: { primaryColor: "#491351", zIndex: 100000 },
                tooltipContainer: { textAlign: "left" },
                buttonNext: { backgroundColor: "var(--color-3)", color: "var(--text-color-2)" },
                buttonBack: { color: "var(--color-3)" },
                buttonSkip: { color: "var(--color-3)" },
                buttonClose: { color: "var(--color-3)" },
            }}
            locale={{
                back: t("tutorial:back"),
                close: t("tutorial:close"),
                last: t("tutorial:last"),
                next: t("tutorial:next"),
                // Joyride fills {step}/{steps}; i18next only interpolates {{...}}.
                nextLabelWithProgress: t("tutorial:next_with_progress"),
                skip: t("tutorial:skip"),
            }}
        />
        {paused && (
            <button
                type="button"
                className={styles.resumeButton}
                onClick={() => {
                    setPaused(false);
                    setRun(true);
                }}
                aria-label={t("tutorial:resume")}
                title={t("tutorial:resume")}
            />
        )}
        </>
    );
}
