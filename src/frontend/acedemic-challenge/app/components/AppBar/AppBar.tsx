import { LanguageButton } from "~/components/LanguageButton/LanguageButton";
import React, { useContext, useState } from "react";
import homeAppBarStyles from "./HomeAppBar/homeAppBar.module.css";
import styles from "./appBar.module.css";
import cleanAppBarStyles from "./cleanAppBar.module.css";

import { useLocation, useNavigate } from "@remix-run/react";
import { SettingsButton } from "~/components/LanguageButton/SettingsButton";
import { GreetingsContainer, NavBar } from "./HomeAppBar/HomeAppBar";
import classNames from "classnames";
import { AppBarContext } from "~/components/AppBar/AppBarProvider";
import { useTranslation } from "react-i18next";

function AppSwitcher() {
  const location = useLocation();
  const { t } = useTranslation(["appbar"]); 
  
  // Deteta automaticamente em que app estamos a ler o URL
  const isTrackerActuallyActive = false;
  const [visualState, setVisualState] = useState(isTrackerActuallyActive);

  const toggleApp = () => {
    setVisualState(!visualState);

    setTimeout(() => {
      const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

      if (isTrackerActuallyActive) {
        window.location.href = isLocalhost 
          ? "http://localhost:5173/challenge/"
          : "https://acedemic.studentlife.ulisboa.pt/challenge/";
      } else {
        window.location.href = isLocalhost 
          ? "http://localhost:5273/tracker/"
          : "https://acedemic.studentlife.ulisboa.pt/tracker/";
      }
    }, 300);
  };

  return (
    <div 
      className={`${styles.switcherContainer} tutorial-target-app-switcher`}
      onClick={toggleApp}
      role="switch"
      aria-checked={visualState}
    >
      <div 
        className={classNames(
          styles.pill, 
          visualState ? styles.pillTracker : styles.pillChallenge
        )} 
      />
      
      {/* ÍCONE DO TRACKER */}
      <div 
        className={styles.switcherIconContainer}
        title={visualState ? t("appbar:already_in_tracker") : t("appbar:switch_to_tracker")}
      >
        <img 
          src="assets/logos/logo_tracker.png"
          alt={t("appbar:switch_to_tracker")}
          className={classNames(
            styles.switcherLogo, 
            styles.trackerLogo,
            visualState ? styles.iconActive : styles.iconInactive
          )} 
        />
      </div>
      
      {/* ÍCONE DO CHALLENGE */}
      <div 
        className={styles.switcherIconContainer}
        title={!visualState ? t("appbar:already_in_challenge") : t("appbar:switch_to_challenge")}
      >
        <img 
          src="assets/logos/medal_icon.svg" 
          alt={t("appbar:switch_to_challenge")}
          className={classNames(
            styles.switcherLogo, 
            styles.challengeLogo,
            !visualState ? styles.iconActive : styles.iconInactive
          )} 
        />
      </div>
    </div>

    
  );
}

export function AppBar({ "aria-hidden": ariaHidden }: { "aria-hidden"?: boolean }) {
    const { appBarVariant } = useContext(AppBarContext);

    const { t } = useTranslation("appbar");

    const navigate = useNavigate();

    return (
        <header className={
            classNames(
                appBarVariant === "default" && styles.appBar,
                appBarVariant === "home" && homeAppBarStyles.appBar,
                appBarVariant === "clean" && cleanAppBarStyles.appBar
            )}
                aria-hidden={ariaHidden}
        >
            {appBarVariant !== "clean" && (
                <button
                    aria-label={t("appbar:back")}
                    className={appBarVariant === "home" ? homeAppBarStyles.backButton : styles.backButton}
                    onClick={() => navigate(-1)}
                >
                    {"<"}
                </button>
            )}
            {appBarVariant === "default" && (
                <div className={styles.homeButtonContainer}>
                    <a href={"/"}
                       aria-label={t("appbar:home")}
                       className={styles.homeButton}
                       onClick={(e) => {
                           e.preventDefault();
                           navigate("/");
                       }}>
                        <img src="icons/home_icon.svg" alt={t("appbar:home")} />
                    </a>
                </div>
            )}
            <div key="settingsButtons"
              className={`${appBarVariant === "home" ? homeAppBarStyles.settingsButtons : styles.settingsButtons} tutorial-target-preferences`}>
              <AppSwitcher />

              <LanguageButton language={t("appbar:portugueseLanguage")} languageCode={"pt-PT"} />
              <LanguageButton language={t("appbar:englishLanguage")} languageCode={"en-GB"} />
              <SettingsButton />
          </div>
            {appBarVariant === "home" && (
                <>
                    <GreetingsContainer />
                    <NavBar />
                </>
            )}
        </header>
    );
}