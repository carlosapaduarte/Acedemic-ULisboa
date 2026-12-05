import { useIsLoggedIn } from "~/components/auth/Authn";
import WelcomePage from "~/routes/_index/WelcomePage/WelcomePage";
import HomePage from "~/routes/_index/Home/HomePage";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@remix-run/react";
import { markVisitAuthenticated, returningVisitAction } from "~/components/auth/returningVisit";

export default function IndexPage() {
    const { t } = useTranslation(["common"]);
    const isLoggedIn = useIsLoggedIn();
    const navigate = useNavigate();
    const [showWelcome, setShowWelcome] = useState(false);
    const redirectStarted = useRef(false);
    useEffect(() => {
        if (isLoggedIn === true) {
            markVisitAuthenticated();
        } else if (isLoggedIn === false && !redirectStarted.current) {
            const action = returningVisitAction();
            if (action === "sso") {
                redirectStarted.current = true;
                window.location.replace("/api/auth/ulisboa/login?target=challenge");
            } else if (action === "manual") {
                navigate("/log-in", { replace: true });
            } else {
                setShowWelcome(true);
            }
        }
    }, [isLoggedIn, navigate]);

    if (isLoggedIn === undefined || (isLoggedIn === false && !showWelcome)) {
        return <h1 style={{ color: "white" }}>{t("common:loading")}</h1>;
    }

    if (!isLoggedIn) {
        return <WelcomePage />;
    }

    return <HomePage />;
}