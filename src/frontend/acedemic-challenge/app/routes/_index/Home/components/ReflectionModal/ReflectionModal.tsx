import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Challenge } from "~/challenges/types";
import styles from "./ReflectionModal.module.css";

interface ReflectionModalProps {
    challenge: Challenge;
    onClose: () => void;
    /** Closes without completing or saving (the "X"). */
    onDismiss: () => void;
    onSubmit: (userAnswer: string) => void;
    editing?: boolean;
    onDelete?: () => void;
    saving?: boolean;
}

export function ReflectionModal({
    challenge,
    onClose,
    onDismiss,
    onSubmit,
    editing = false,
    onDelete,
    saving = false,
}: ReflectionModalProps) {
    const { t } = useTranslation(["dashboard"]);
    const [answer, setAnswer] = useState(editing ? challenge.user_answer ?? "" : "");

    const handleSubmit = () => {
        onSubmit(answer);
    };

    if (typeof document === "undefined") return null;
    return createPortal(
        // Stop clicks from bubbling through the portal into React parents (e.g. the "complete" button).
        <div className={styles.modalOverlay} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalContent} role="dialog" aria-modal="true" aria-labelledby="reflection-title">
                <button
                    type="button"
                    className={styles.closeIcon}
                    onClick={onDismiss}
                    disabled={saving}
                    aria-label={t("dashboard:reflection_close")}
                    title={t("dashboard:reflection_close")}
                >
                    ×
                </button>
                <h2 id="reflection-title">{challenge.title}</h2>

                <label
                    htmlFor="reflection-answer"
                    className={styles.reflectionPrompt}
                >
                    {challenge.reflection_prompt}
                </label>

                <textarea
                    id="reflection-answer"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    rows={4}
                    className={styles.reflectionTextarea}
                    placeholder={t("dashboard:reflection_placeholder")}
                    maxLength={300}
                    disabled={saving}
                />
                <div className={styles.charCounter}>{answer.length} / 300</div>

                <div className={styles.modalActions}>
                    {editing && challenge.user_answer && onDelete && (
                        <button type="button" onClick={onDelete} disabled={saving} className={styles.buttonSecondary}>
                            {t("dashboard:reflection_delete")}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className={styles.buttonSecondary}
                    >
                        {t(editing ? "dashboard:reflection_cancel" : "dashboard:skip_button")}
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={saving}
                        className={styles.buttonPrimary}
                    >
                        {t("dashboard:save_and_complete_button")}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
