import styles from "./statistics.module.css";
import { useEffect, useRef, useState } from "react";
import { DailyEnergyStatus, service } from "~/service/service";
import { useTranslation } from "react-i18next";
import { FaTrophy, FaDumbbell, FaWandMagicSparkles } from "react-icons/fa6";
import { energyTimeline, energyInsights } from "./calculations";

const MOOD_CONFIG: Record<
  number,
  { iconUrl: string; color: string; labelKey: string }
> = {
  5: { iconUrl: "./icons/MoodTracker/energy_very_well_icon.png", color: "#2E7D32", labelKey: "very_well" },
  4: { iconUrl: "./icons/MoodTracker/energy_well_icon.png", color: "#4CAF50", labelKey: "well" },
  3: { iconUrl: "./icons/MoodTracker/energy_container_title_icon.png", color: "#FFC107", labelKey: "neutral" },
  2: { iconUrl: "./icons/MoodTracker/energy_bad_icon.png", color: "#FF9800", labelKey: "not_very_well" },
  1: { iconUrl: "./icons/MoodTracker/energy_very_bad_icon.png", color: "#F44336", labelKey: "very_bad" },
};

function getMoodConfig(level: number | null) {
  if (level === null) return null;
  return (
    MOOD_CONFIG[level] || { iconUrl: "", color: "#9E9E9E", labelKey: "neutral" }
  );
}

export function getEnergyIconByEnergyLevel(level: number): string {
  return getMoodConfig(level)?.iconUrl ?? "";
}

export function levelToStr(level: number): string {
  return getMoodConfig(level)?.labelKey ?? "neutral";
}

const IMPACT_KEYS: Record<string, string> = {
  Estudo: "study", Trabalho: "work", Família: "family", Amigos: "friends",
  Saúde: "health", Sono: "sleep", Dinheiro: "money", Tempo: "time",
  "Auto-estima": "self_esteem", "Acontecimentos Atuais": "current_events",
};

// --- 4. PREENCHER LINHA DO TEMPO ---
// --- COMPONENTE PRINCIPAL ---
export function EnergyStats() {
  const { t, i18n } = useTranslation(["statistics"]);
  const locale = i18n.language.startsWith("en") ? "en-GB" : "pt-PT";
  const [timeline, setTimeline] = useState<DailyEnergyStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    service
      .fetchEnergyHistory()
      .then((data) => {
        const fullHistory = energyTimeline(data, new Date());
        setTimeline(fullHistory);
        setLoading(false);
        setTimeout(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
          }
        }, 100);
      })
      .catch(() => {
        setLoadError(true);
        setLoading(false);
      });
  }, []);

  const insights = energyInsights(timeline);

  if (loading || loadError) {
    return <div className={styles.statCardContainer}>
      <div className={styles.statTitle}>{t("energy_monitoring")}</div>
      <p role={loadError ? "alert" : "status"}>{t(loadError ? "statistics_load_error" : "loading")}</p>
    </div>;
  }

  return (
    <div className={styles.statsContainer}>
      <div className={styles.statTitle}>
        <img
          src="/icons/task_progress_icon.svg"
            alt={t("task_progress_icon_alt")}
          style={{ height: "1.2em" }}
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
        {t("energy_monitoring")}
      </div>

      {/* --- SCROLL HORIZONTAL --- */}
      {!loading && timeline.length > 0 ? (
        <div className={styles.energyScrollContainer} ref={scrollRef}>
          {timeline.map((status, index) => {
            const hasLog = status.level !== null;
            const config = getMoodConfig(hasLog ? status.level : null);
            const isLastItem = index === timeline.length - 1;

            return (
              <div
                key={index}
                className={`${styles.energyItem} ${
                  isLastItem ? styles.todayItem : ""
                }`}
                title={status.label === "no_record" ? t("no_record") : (config ? t(config.labelKey) : "")}
              >
                {hasLog && config ? (
                  <img
                    src={config.iconUrl}
                    alt={t(config.labelKey)}
                    style={{
                      width: isLastItem ? "56px" : "35px",
                      height: isLastItem ? "56px" : "35px",
                      objectFit: "contain",
                      filter: isLastItem
                        ? "drop-shadow(0 4px 6px rgba(0,0,0,0.2))"
                        : "grayscale(40%) opacity(0.8)",
                      cursor: "default",
                      transition: "all 0.3s ease",
                    }}
                  />
                ) : (
                  <div className={styles.emptyDayDash}>—</div>
                )}

                <div
                  style={{
                    fontSize: isLastItem ? "0.8rem" : "0.65rem",
                    color: isLastItem ? "var(--color-3)" : "#888",
                    fontWeight: "bold",
                    whiteSpace: "nowrap",
                    textTransform: "uppercase",
                  }}
                >
                  {status.date.getDate()}{" "}
                  {status.date
                    .toLocaleString(locale, { month: "short" })
                    .replace(".", "")}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={styles.noDataAvailableMessage}>
          {loading ? t("loading") : loadError ? t("statistics_load_error") : t("no_data_available")}
        </div>
      )}

      {/* --- PADRÕES DE AUTORREGULAÇÃO --- */}
      <div>
        <div className={styles.historyTitle}>{t("energy_descriptive_patterns")}</div>


        {insights && insights.hasData ? (
          <div className={styles.insightsContainer}>
            {/* 1. Facilitadores */}
            <div
              className={styles.insightCard}
            >
              <div className={styles.insightTitle}>
                {t("energy_positive_association")}
              </div>
              <div className={styles.insightContent}>
                {insights.facilitator ? (
                  <>
                    {t("energy_positive_context")} {" "}
                    <br />
                    <span
                      className={styles.insightImpactLabel}
                      style={{
                        color: "#4CAF50",
                        background: "#e8f5e9",
                        padding: "2px 8px",
                        borderRadius: "4px",
                        marginTop: "4px",
                      }}
                    >
                      <FaWandMagicSparkles aria-hidden="true" />
                      <span>{t(`impact_${IMPACT_KEYS[insights.facilitator] || "other"}`)}</span>
                    </span>
                  </>
                ) : (
                  <span className={styles.insightImpactLabel} style={{ fontSize: "0.8rem", color: "#888" }}>
                    <FaWandMagicSparkles aria-hidden="true" />
                    <span>{t("awaiting_positive_data")}</span>
                  </span>
                )}
              </div>
            </div>

            {/* 2. Barreiras */}
            <div className={styles.insightCardBarrier}>
              <div className={styles.insightTitleBarrier}>
                {t("recurring_challenge")}
              </div>
              <div className={styles.insightContent}>
                {insights.barrier ? (
                  <>
                    {t("factor_difficult_days", { impact: t(`impact_${IMPACT_KEYS[insights.barrier] || "other"}`) })}
                    <div className={styles.insightStrategyBox}>
                      <b>{t("suggested_strategy")}</b>
                      <br />
                      {t(`suggestion_${IMPACT_KEYS[insights.barrier] || "default"}`)}
                    </div>
                  </>
                ) : (
                  <span style={{ fontSize: "0.8rem", color: "#888" }}>
                    {t("awaiting_challenge_data")}
                  </span>
                )}
              </div>
            </div>

            {/* 3. Resiliência */}
            {insights.resilienceEvent && (
              <div
                className={styles.insightCard}
                style={{ borderLeftColor: "#2196F3", gridColumn: "1 / -1" }}
              >
                <div
                  className={styles.insightTitle}
                  style={{ color: "#1565C0" }}
                >
                  <FaTrophy /> {t("energy_later_positive")}
                </div>
                <div className={styles.insightContent}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <FaDumbbell style={{ fontSize: "1.5rem", color: "var(--color-1)" }} />
                    <div>
                      {t("on_day", { date: insights.resilienceEvent.date.toLocaleDateString(locale, { day: "numeric", month: "long" }) })}{" "}
                      <b>"{t(`impact_${IMPACT_KEYS[insights.resilienceEvent.impact] || "other"}`)}"</b>{" "}
                      {t("energy_positive_same_context")}
                      <br />
                      <span style={{ fontSize: "0.8rem", color: "#666" }}>
                        {t("energy_reflection")}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              marginTop: "15px",
              fontSize: "0.9rem",
              color: "#666",
              fontStyle: "italic",
              textAlign: "center",
              background: "#f9f9f9",
              padding: "10px",
              borderRadius: "8px",
            }}
          >
            {t("energy_insufficient_data")}
          </div>
        )}
      </div>
    </div>
  );
}
