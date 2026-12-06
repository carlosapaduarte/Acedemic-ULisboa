import { Link } from "@remix-run/react";
import { IconContext } from "react-icons";
import classNames from "classnames";
import styles from "./settingsButton.module.css";
import { RiCustomerService2Line, RiHome4Line, RiLogoutBoxRLine, RiSettings5Fill, RiSettings5Line } from "react-icons/ri";
import React, { useEffect, useState, useTransition } from "react";
import { AppBarVariant } from "~/components/AppBar/AppBarProvider";
import { useTranslation } from "react-i18next";
import { useLogOut } from "~/components/auth/Authn";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { service } from "~/service/service";

function Dropdown({ trigger }: { trigger: JSX.Element }) {
  const { t } = useTranslation("appbar");
  const logout = useLogOut();
  const [, startTransition] = useTransition();
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    service.fetchUserInfoFromApi()
      .then((info) => setIsLoggedIn(Boolean(info)))
      .catch(() => setIsLoggedIn(false));
  }, []);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} align="end" sideOffset={10} collisionPadding={12}>
          <DropdownMenu.Label className={styles.menuLabel}>{t("appbar:settings")}</DropdownMenu.Label>
          <DropdownMenu.Item asChild>
            <a href="/" className={styles.menuItem}>
              <RiHome4Line aria-hidden="true" />
              <span>{t("appbar:acedemic_home")}</span>
            </a>
          </DropdownMenu.Item>
          {isLoggedIn && (
            <DropdownMenu.Item asChild>
              <Link to="/settings" className={styles.menuItem}>
                <RiSettings5Line aria-hidden="true" />
                <span>{t("appbar:settings")}</span>
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item asChild>
            <a
              href="mailto:ateixeira@lasige.di.fc.ul.pt?subject=Suporte%20Study%20Tracker"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.menuItem}
            >
              <RiCustomerService2Line aria-hidden="true" />
              <span>{t("appbar:contact_support")}</span>
            </a>
          </DropdownMenu.Item>
          {isLoggedIn && (
            <>
              <DropdownMenu.Separator className={styles.separator} />
              <DropdownMenu.Item className={classNames(styles.menuItem, styles.logoutItem)} onSelect={() => startTransition(() => {
                // Explicit logout: the "start your next session" warning must not survive it.
                localStorage.removeItem("streak_deadline");
                logout();
              })}>
                <RiLogoutBoxRLine aria-hidden="true" />
                <span>{t("appbar:logout")}</span>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function SettingsButton({ variant = "default" }: { variant?: AppBarVariant }) {
  const { t } = useTranslation("appbar");
  return (
    <Dropdown trigger={
      <button type="button" aria-label={t("appbar:settings")} className={styles.settingsButton}>
        <IconContext.Provider value={{ className: classNames(styles.settingsButtonIcon, styles[variant]) }}>
          <RiSettings5Fill />
        </IconContext.Provider>
      </button>
    } />
  );
}
