import * as React from "react";
import {
    createContext,
    useContext,
    useEffect,
    useState,
    useCallback,
} from "react";
import { Logger } from "tslog";
import { service, UserInfo } from "~/service/service";
import { NotAuthorizedError } from "~/service/error";
import { markExplicitLogout } from "./returningVisit";
import { CHALLENGE_TUTORIAL_KEYS } from "~/components/Tutorial/tutorialKeys";

const logger = new Logger({ name: "Authn" });

type ContextType = {
    isLoggedIn: boolean | undefined;
    user: UserInfo | null;
    refreshUser: () => void;
    resetChallengeTutorialProgress: () => void;
    tutorialResetVersion: number;
    logIn: () => void;
    logOut: () => void;
};

const LoggedInContext = createContext<ContextType>({
    isLoggedIn: false,
    user: null,
    refreshUser: () => {},
    resetChallengeTutorialProgress: () => {},
    tutorialResetVersion: 0,
    logIn: () => {},
    logOut: () => {},
});

export function AuthnContainer({ children }: { children: React.ReactNode }) {
    const [isLoggedIn, setIsLoggedIn] = useState<boolean | undefined>(
        undefined,
    );
    const [user, setUser] = useState<UserInfo | null>(null);
    const [tutorialResetVersion, setTutorialResetVersion] = useState(0);

    const fetchUserData = useCallback(async () => {
        // A transient failure (network, backend restart) must not wipe a valid SSO
        // token; only an invalid token (401) or repeated failures end the session.
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const userData = await service.fetchUserInfo();
                setUser(userData as UserInfo);
                setIsLoggedIn(true);
                logger.debug("Dados do utilizador carregados com sucesso");
                return;
            } catch (error) {
                logger.error("Erro ao carregar utilizador:", error);
                if (error instanceof NotAuthorizedError) break;
                if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
            }
        }
        clearSession();
    }, []);

    function logIn() {
        setIsLoggedIn(true);
        fetchUserData();
    }

    function logOut() {
        markExplicitLogout();
        clearSession();
        ["justCompletedLevel", "pendingBadgeAnimation", "show_novato_badge"]
            .forEach((key) => sessionStorage.removeItem(key));
        window.location.href = "/challenge/log-in";
    }

    function clearSession() {
        console.log("Logging out...");
        
        const keysToRemove = [
            "jwt", "token", "user",
            "challenge_jwt", "challenge_token", "challenge_user"
        ];
        keysToRemove.forEach(key => localStorage.removeItem(key));

        document.cookie = "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/challenge/; SameSite=Lax;";
        document.cookie = "access_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/challenge/; SameSite=Lax;";
        document.cookie = "token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax;";
        document.cookie = "access_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax;";

        setIsLoggedIn(false);
        setUser(null);

    }

    useEffect(() => {
        async function initAuth() {
            //const jwt = localStorage.getItem("jwt");
            const jwt = localStorage.getItem("challenge_jwt");

            if (!jwt) {
                logger.debug("User is not logged in (no token)");
                setIsLoggedIn(false);
                return;
            }

            logger.debug("User has token, validating...");

            // Tenta validar o token e buscar o user
            try {
                await service.testTokenValidity();
            } catch (e) {
                logger.warn("Token invalid or validation failed", e);
                if (e instanceof NotAuthorizedError) {
                    clearSession();
                    return;
                }
            }

            // Se válido (ou se a validação falhou por erro temporário), buscamos os dados completos
            await fetchUserData();
        }

        initAuth();
    }, [fetchUserData]);

    return (
        <LoggedInContext.Provider
            value={{
                isLoggedIn,
                user,
                refreshUser: fetchUserData,
                resetChallengeTutorialProgress: () => {
                    setUser((current) => current && ({
                        ...current,
                        tutorial_progress: (current.tutorial_progress || []).filter(
                            (key) => !CHALLENGE_TUTORIAL_KEYS.some((tutorialKey) => tutorialKey === key),
                        ),
                    }));
                    setTutorialResetVersion((version) => version + 1);
                },
                tutorialResetVersion,
                logIn,
                logOut,
            }}
        >
            {children}
        </LoggedInContext.Provider>
    );
}

export function useAuthn() {
    return useContext(LoggedInContext);
}

export function useIsLoggedIn() {
    return useContext(LoggedInContext).isLoggedIn;
}

export function useLogIn() {
    return useContext(LoggedInContext).logIn;
}

export function useLogOut() {
    return useContext(LoggedInContext).logOut;
}
