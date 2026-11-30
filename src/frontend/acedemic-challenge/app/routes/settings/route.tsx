import React, { useEffect, useState } from "react";
import { service, UserInfo } from "~/service/service";
import { useTranslation } from "react-i18next";
import styles from "./settingsPage.module.css";
import classNames from "classnames";
import { RiSave3Fill, RiMoonClearFill, RiRestartLine } from "react-icons/ri";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";

const CHALLENGE_LEVELS = [
  { id: 1, labelKey: "level_beginner" },
  { id: 2, labelKey: "level_intermediate" },
  { id: 3, labelKey: "level_advanced" },
] as const;

/**
 * DOCUMENTAÇÃO: Gera a lista de caminhos para os avatares disponíveis.
 */
function createAvatars(): string[] {
  const avatars: string[] = [];
  for (let u = 0; u < 12; u++) {
    avatars.push(`./avatars/avatar${u}.png`);
  }
  return avatars;
}

export default function SettingsPage() {
  const { t } = useTranslation(["common", "settings"]);
  const { notify } = useAppFeedback();

  // ESTADOS DO FORMULÁRIO
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [repeatingTutorial, setRepeatingTutorial] = useState(false);
  const [user, setUser] = useState<UserInfo | null>(null);

  const [displayName, setDisplayName] = useState<string>("");
  const [selectedChallengeLevel, setSelectedChallengeLevel] = useState<number | null>(null);
  const [levelConfirmed, setLevelConfirmed] = useState(false);
  const [selectedAvatarIndex, setSelectedAvatarIndex] = useState<number>(-1);
  const [avatars, setAvatars] = useState<string[]>([]);

  /**
   * ETAPA: Carregamento inicial de dados da API.
   */
  useEffect(() => {
    const loadedAvatars = createAvatars();
    setAvatars(loadedAvatars);

    service
      .fetchUserInfoFromApi()
      .then((data) => {
        setUser(data);
        setDisplayName(data.displayName || data.username || "");
        const latestBatch = [...data.batches].sort((a, b) => b.startDate - a.startDate)[0];
        setSelectedChallengeLevel(latestBatch?.level ?? data.currentChallengeLevel ?? 1);

        const currentAvatarIndex = loadedAvatars.findIndex((a) =>
          a.includes(data.avatarFilename),
        );
        setSelectedAvatarIndex(currentAvatarIndex !== -1 ? currentAvatarIndex : 0);
      })
      .catch(() => notify({ type: "error", message: t("settings:load_error") }))
      .finally(() => setLoading(false));
  }, []);

  const activeChallengeLevel = user
    ? [...user.batches].sort((a, b) => b.startDate - a.startDate)[0]?.level
      ?? user.currentChallengeLevel
    : null;
  const changingLevel = selectedChallengeLevel !== null
    && selectedChallengeLevel !== activeChallengeLevel;

  /**
   * ETAPA: Lógica para persistir as alterações no servidor.
   */
  const handleSave = async () => {
    if (!user) return;
    setSaving(true);

    try {
      const promises = [];

      const newAvatarFullString = avatars[selectedAvatarIndex];
      if (newAvatarFullString && !newAvatarFullString.includes(user.avatarFilename)) {
        const filename = newAvatarFullString.split("/").pop() || newAvatarFullString;
        promises.push(service.selectAvatar(filename));
      }

      promises.push(service.updateDisplayName(displayName));

      if (promises.length > 0) {
        await Promise.all(promises);
      }
      setUser(await service.fetchUserInfoFromApi());

      notify({ type: "success", message: t("settings:save_success") });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : t("settings:save_error_unknown");
      notify({ type: "error", message: t("settings:save_error", { message }) });
    } finally {
      setSaving(false);
    }
  };

  const handleStartProgram = async () => {
    if (!user || saving || !changingLevel || selectedChallengeLevel === null) return;
    if (!levelConfirmed) {
      notify({ type: "error", message: t("settings:level_confirmation_required") });
      return;
    }
    setSaving(true);
    try {
      await service.updateChallengeLevel(selectedChallengeLevel, levelConfirmed);
      setLevelConfirmed(false);
      setUser(await service.fetchUserInfoFromApi());
      notify({ type: "success", message: t("settings:program_start_success") });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : t("settings:save_error_unknown");
      notify({ type: "error", message: t("settings:save_error", { message }) });
    } finally {
      setSaving(false);
    }
  };

  const handleRepeatTutorial = async () => {
    if (!user || saving || repeatingTutorial) return;
    setRepeatingTutorial(true);
    try {
      await service.resetTutorial();
      window.location.assign("/challenge/calendar");
    } catch {
      notify({ type: "error", message: t("settings:repeat_tutorial_error") });
      setRepeatingTutorial(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.loadingContainer}>{t("common:loading")}</div>
    );
  }

  return (
    <div className={styles.settingsPage}>
      <h1 className={styles.settingTitle}>{t("settings:title")}</h1>

      <div className={styles.sectionsWrapper}>

        {/* SECÇÃO: PERFIL DO ALUNO */}
        <section className={styles.sectionCard}>
          <h2 className={styles.cardTitle}>{t("settings:profile_title")}</h2>

          <div className={styles.fieldGroup}>
            <label className={styles.label}>{t("settings:name_label")}</label>
            <input
              type="text"
              className={styles.nameInput}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.label}>{t("settings:id_label")}</span>
            <span className={styles.readOnlyValue}>{user?.username}</span>
          </div>
        </section>

        <section className={styles.sectionCard}>
          <h2 className={styles.cardTitle}>{t("settings:challenge_level_title")}</h2>
          <p className={styles.description}>{t("settings:challenge_level_description")}</p>

          <div className={styles.levelButtonGroup}>
            {CHALLENGE_LEVELS.map((level) => {
              const isSelected = selectedChallengeLevel === level.id;
              return (
                <button
                  key={level.id}
                  type="button"
                  onClick={() => {
                    setSelectedChallengeLevel(level.id);
                    setLevelConfirmed(false);
                  }}
                  disabled={saving || repeatingTutorial || !user}
                  aria-pressed={isSelected}
                  className={classNames(styles.levelBtn, isSelected && styles.levelBtnSelected)}
                >
                  {t(`settings:${level.labelKey}`)}
                </button>
              );
            })}
          </div>
          {changingLevel && (
            <div className={styles.fieldGroup}>
              <p className={styles.description} id="level-change-warning">
                {t("settings:level_change_warning")}
              </p>
              <label className={styles.label} htmlFor="level-confirmation">
                <input
                  id="level-confirmation"
                  type="checkbox"
                  checked={levelConfirmed}
                  onChange={(event) => setLevelConfirmed(event.target.checked)}
                  disabled={saving}
                  required
                  aria-describedby="level-change-warning"
                />
                {t("settings:level_confirmation_label")}
              </label>
              <button
                type="button"
                onClick={handleStartProgram}
                disabled={saving || repeatingTutorial || !levelConfirmed}
                className={styles.saveButton}
              >
                {saving ? t("common:saving") : t("settings:start_new_program")}
              </button>
            </div>
          )}
        </section>

        {/* SECÇÃO: SELEÇÃO DE AVATAR */}
        <section className={styles.sectionCard}>
          <h2 className={styles.cardTitle}>{t("settings:avatar_title")}</h2>
          <div className={styles.avatarGrid}>
            {avatars.map((avatar, index) => (
              <div
                key={index}
                className={classNames(styles.avatarItem, selectedAvatarIndex === index && styles.avatarSelected)}
                onClick={() => setSelectedAvatarIndex(index)}
              >
                <img src={avatar} alt={`avatar-${index}`} className={styles.avatarImg} />
              </div>
            ))}
          </div>
        </section>

        <section className={styles.sectionCard}>
          <h2 className={styles.cardTitle}>{t("settings:tutorial_title")}</h2>
          <button type="button" onClick={handleRepeatTutorial} disabled={saving || repeatingTutorial || !user} className={styles.saveButton}>
            <RiRestartLine /> {t(repeatingTutorial ? "settings:repeating_tutorial" : "settings:repeat_tutorial")}
          </button>
        </section>

        {/* SECÇÃO: MODO NOTURNO (VISUAL) */}
        <section className={styles.sectionCard}>
          <div className={styles.cardHeaderWithBadge}>
            <h2 className={styles.cardTitle}>
              <RiMoonClearFill /> {t("settings:dark_mode_title")}
            </h2>
            <span className={styles.comingSoonBadge}>{t("settings:coming_soon_short")}</span>
          </div>
          <div className={styles.systemRow}>
            <p className={styles.description}>{t("settings:dark_mode_description")}</p>
            <label className={styles.switchDisabled}>
              <span className={styles.slider}></span>
            </label>
          </div>
        </section>

      </div>

      {/* RODAPÉ DE AÇÕES */}
      <div className={styles.actionFooter}>
        <button
          onClick={handleSave}
          disabled={saving || repeatingTutorial || !user}
          className={styles.saveButton}
        >
          {saving ? (
            t("common:saving")
          ) : (
            <>
              <RiSave3Fill /> {t("settings:save_profile")}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
