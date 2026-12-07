import React from "react";

import styles from "./progressBar.module.css";
import { useTranslation } from "react-i18next";

export function ProgressBar({
    progress,
    completed,
    total,
}: {
    progress: number;
    completed?: number;
    total?: number;
}) {
    const { t } = useTranslation(["common"]);
    return (
        <div className={`${styles.progressBarContainer} tutorial-target-progress`}>
            <div className={styles.progressBar}>
                <div className={styles.progressBarFillContainer}>
                    <div className={styles.progressBarFill}
                         style={
                             {
                                 "--progressBarFillWidth": `${progress}%`
                             } as React.CSSProperties}>
                    </div>
                </div>
                {total !== undefined && total > 0 && (
                    <span className={styles.progressBarLabel}>
                        {completed ?? 0}/{total} ({Math.round(progress)}%)
                    </span>
                )}
                <img src="icons/trophy_icon.svg"
                     alt={t("common:trophy")}
                     className={styles.progressBarTrophyIcon} />
            </div>
        </div>
    );
}