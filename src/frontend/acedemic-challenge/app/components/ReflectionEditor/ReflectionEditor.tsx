import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Challenge } from "~/challenges/types";
import { service } from "~/service/service";
import { useAppFeedback } from "~/components/error/GlobalErrorContainer";
import { ReflectionModal } from "~/routes/_index/Home/components/ReflectionModal/ReflectionModal";
import styles from "./reflectionEditor.module.css";

export function ReflectionEditor({ challenge, batchId, dayId, onSaved }: {
    challenge: Challenge;
    batchId: number;
    dayId: number;
    onSaved: () => void;
}) {
    const { t } = useTranslation(["dashboard"]);
    const { notify, confirmAction } = useAppFeedback();
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    if (!challenge.reflection_prompt || !challenge.completionDate) return null;

    const save = async (answer: string | null) => {
        setSaving(true);
        try {
            await service.updateChallengeReflection(batchId, dayId, challenge.id, answer);
            onSaved();
            setOpen(false);
            notify({ type: "success", message: t("dashboard:reflection_saved") });
        } catch {
            notify({ type: "error", message: t("dashboard:reflection_save_error") });
        } finally {
            setSaving(false);
        }
    };

    const deleteReflection = async () => {
        const confirmed = await confirmAction({
            title: t("dashboard:reflection_delete_title"),
            message: t("dashboard:reflection_delete_confirm"),
            confirmLabel: t("dashboard:reflection_delete"),
            cancelLabel: t("dashboard:reflection_cancel"),
            danger: true,
        });
        if (confirmed) await save(null);
    };

    return (
        <div className={styles.reflection}>
            {challenge.user_answer && (
                <blockquote className={styles.answer}>
                    <strong>{challenge.reflection_prompt}</strong>: {challenge.user_answer}
                </blockquote>
            )}
            <button type="button" className={styles.editButton} onClick={() => setOpen(true)}>
                {t(challenge.user_answer ? "dashboard:reflection_edit" : "dashboard:reflection_add")}
            </button>
            {open && (
                <ReflectionModal
                    challenge={challenge}
                    editing
                    saving={saving}
                    onClose={() => setOpen(false)}
                    onDismiss={() => setOpen(false)}
                    onSubmit={(answer) => void save(answer)}
                    onDelete={() => void deleteReflection()}
                />
            )}
        </div>
    );
}
