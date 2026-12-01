import React, { useEffect, useRef, useState } from "react";
import ShareProgressPage from "~/routes/log-in/ShareProgressPage/ShareProgressPage";
import QuizPage from "~/routes/log-in/QuizPage/QuizPage";
import SelectLevelPage from "~/routes/log-in/SelectLevelPage/SelectLevelPage";
import AvatarSelectionPage from "~/routes/log-in/AvatarSelectionPage/AvatarSelectionPage";
import { useNavigate, useSearchParams } from "@remix-run/react";
import styles from "./login.module.css";
import classNames from "classnames";
import { useAppBar } from "~/components/AppBar/AppBarProvider";
import { useIsLoggedIn } from "~/components/auth/Authn";
import { Button } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { FaTrophy } from "react-icons/fa6";
import { markAuthenticationSucceeded, markVisitAuthenticated, returningVisitAction } from "~/components/auth/returningVisit";

type Views =
    | "initial"
    | "authentication"
    | "shareProgress"
    | "chooseLevel"
    | "quiz"
    | "selectAvatar";

function CurrentView() {
    const { t } = useTranslation(["login"]);
    const [currentView, setCurrentView] = useState<Views>("initial");
    const navigate = useNavigate();
    const isLoggedIn = useIsLoggedIn();
    const [searchParams] = useSearchParams();
    
    const isSetup = searchParams.get("setup") === "true";
    const [userId, setUserId] = useState<number | undefined>(undefined);
    const redirectStarted = useRef(false);

    useEffect(() => {
        if (isLoggedIn === undefined) return; 

        if (isLoggedIn) {
            if (currentView === "initial" || currentView === "authentication") {
                if (isSetup) {
                    markAuthenticationSucceeded();
                    const token = localStorage.getItem("token");
                    if (token) {
                        fetch('/api/commons/users/me', {
                            headers: { Authorization: `Bearer ${token}` }
                        })
                        .then(res => res.json())
                        .then(data => setUserId(data.id))
                        .catch(console.error);
                    }
                    setCurrentView("chooseLevel");
                } else {
                    markVisitAuthenticated();
                    navigate(`/`);
                }
            }
        } else {
            if (currentView === "initial") {
                if (!redirectStarted.current && returningVisitAction() === "sso") {
                    redirectStarted.current = true;
                    window.location.replace("/api/auth/ulisboa/login?target=challenge");
                } else if (!redirectStarted.current) {
                    setCurrentView("authentication");
                }
            }
        }
    }, [isLoggedIn, currentView, isSetup, navigate]);

    switch (currentView) {
        case "initial":
            return null;
        case "authentication":
            return (
                <div className={styles.authContainer}>
                    <div className={styles.authCard}>
                        <div className={styles.trophyIcon}><FaTrophy aria-hidden="true" /></div>
                        
                        <h2 className={styles.title}>{t("login:challenge_title", "ACEdemic Challenge")}</h2>
                        <p className={styles.subtitle}>
                            {t("login:challenge_subtitle", "Liberta o teu potencial. Entra na arena para desbloqueares conquistas e elevares o teu percurso académico.")}
                        </p>
                        
                        <Button
                            className={styles.actionButton}
                            onPress={() => window.location.href = "/api/auth/ulisboa/login?target=challenge"}
                        >
                            {t("login:auth_button", "Autenticação ULisboa")}
                        </Button>
                        
                        <p className={styles.helperText}>
                            {t("login:auth_helper", "A tua conta ULisboa é tudo o que precisas. Se for o teu primeiro acesso, a conta será criada automaticamente!")}
                        </p>
                    </div>
                </div>
            );
        case "shareProgress":
            return <ShareProgressPage onShareSelected={() => setCurrentView("chooseLevel")} />;
        case "chooseLevel":
            return <SelectLevelPage onLevelSelected={() => setCurrentView("selectAvatar")} onStartQuizClick={() => setCurrentView("quiz")} />;
        case "quiz":
            return <QuizPage userId={userId!} onLevelSelected={() => setCurrentView("selectAvatar")} />;
        case "selectAvatar":
            return <AvatarSelectionPage onComplete={() => navigate(`/`)} />;
        default:
            return <h1>{t("login:error_state", "Should not have arrived here!")}</h1>;
    }
}

export default function LoginPage() {
    useAppBar("clean");

    return (
        <div className={classNames(styles.loginPage)}>
            <CurrentView />
        </div>
    );
}