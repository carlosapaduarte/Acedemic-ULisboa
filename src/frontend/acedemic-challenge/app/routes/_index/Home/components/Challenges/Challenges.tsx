import { BatchDay, Challenge } from "~/challenges/types";
import React from "react";
import { useRef, useState } from "react";
import { ReflectionModal } from "~/routes/_index/Home/components/ReflectionModal/ReflectionModal";
import styles from "./challenges.module.css";
import { useTranslation } from "react-i18next";
import { ReflectionEditor } from "~/components/ReflectionEditor/ReflectionEditor";

export default function Challenges({
    currentBatchDay,
    onMarkComplete,
    onViewNotesButtonClick,
    batchId,
    onReflectionSaved,
}: {
    currentBatchDay: BatchDay;
    onMarkComplete: (challenge: Challenge, userAnswer: string | null) => void | Promise<void>;
    onViewNotesButtonClick: () => void;
    batchId: number;
    onReflectionSaved: () => void;
}) {
    const { t } = useTranslation(["dashboard"]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedChallenge, setSelectedChallenge] =
        useState<Challenge | null>(null);

    const currentDayNumber = currentBatchDay.id;
    const challenges = currentBatchDay.challenges;

    // Blocks a second completion (and a re-opened modal) while one is in flight.
    const completingRef = useRef(false);

    const handleCompleteClick = (challenge: Challenge) => {
        if (completingRef.current || challenge.completionDate) return;
        // Se o desafio tem uma pergunta, abre o modal
        if (challenge.reflection_prompt) {
            setSelectedChallenge(challenge);
            setIsModalOpen(true);
        } else {
            void complete(challenge, null);
        }
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setSelectedChallenge(null);
    };

    async function complete(challenge: Challenge, userAnswer: string | null) {
        if (completingRef.current) return;
        completingRef.current = true;
        try {
            await onMarkComplete(challenge, userAnswer);
        } finally {
            completingRef.current = false;
        }
    }

    const handleModalSubmit = (userAnswer: string) => {
        const challenge = selectedChallenge;
        closeModal();
        if (challenge) void complete(challenge, userAnswer);
    };

    // "Saltar": completes the challenge without a reflection.
    const handleModalSkip = () => {
        const challenge = selectedChallenge;
        closeModal();
        if (challenge) void complete(challenge, null);
    };

    // Per challenge, there is a "Mark Complete" button
    return (
        <div className={styles.challengeWrapper}>
            {/* Rendered once, outside any button: portal clicks still bubble through React parents. */}
            {isModalOpen && selectedChallenge && (
                <ReflectionModal
                    key={`reflection-${selectedChallenge.id}`}
                    challenge={selectedChallenge}
                    onSubmit={handleModalSubmit}
                    onClose={handleModalSkip}
                    onDismiss={closeModal}
                />
            )}
            {currentBatchDay.level == 1 || currentBatchDay.level == 2 ? (
                <div
                    key={challenges[0].id}
                    className={styles.challengeContentContainer}
                >
                    <div className={styles.challengeContentScrollWrapper}>
                        <h1 className={styles.currentDayText}>
                            {t("dashboard:day_title", {
                                day: currentDayNumber,
                                title: challenges[0].title,
                            })}
                        </h1>
                        <div className={styles.challengeTitleContainer}>
                            {challenges[0].completionDate != null ? (
                                <div className={styles.challengeCompleteTag}>
                                    {t("dashboard:challenge_completed")}
                                </div>
                            ) : (
                                <div className={styles.challengeIncompleteTag}>
                                    {t("dashboard:challenge_incomplete")}
                                </div>
                            )}
                        </div>
                        <p className={styles.challengeDescription}>
                            {challenges[0].description}
                        </p>
                        <ReflectionEditor challenge={challenges[0]} batchId={batchId} dayId={currentBatchDay.id} onSaved={onReflectionSaved} />
                        <p className={styles.batchDayNotes}>
                            {currentBatchDay.notes != null &&
                            currentBatchDay.notes !== ""
                                ? `${t("dashboard:notes")}: ${currentBatchDay.notes}`
                                : t("dashboard:no_notes")}
                        </p>
                    </div>
                    <div className={styles.buttonsContainer}>
                        <button
                            className={`${styles.viewEditNotesButton} tutorial-target-home-notes`}
                            onClick={() => onViewNotesButtonClick()}
                        >
                            {t("dashboard:view_edit_notes")}
                        </button>
                        {challenges[0].completionDate != null ? (
                            <></>
                        ) : (
                            <button
                                className={styles.completeChallengeButton}
                                onClick={() =>
                                    handleCompleteClick(challenges[0])
                                }
                            >
                                {t("dashboard:mark_complete")}
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <>
                    {
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                overflow: "auto",
                            }}
                        >
                            <div className={styles.dayContentContainer}>
                                <div className={styles.dayContentScrollWrapper}>
                                    {challenges.map((challenge: Challenge, index) => {
                                        return (
                                            <div
                                                key={challenge.id}
                                                className={
                                                    styles.challengeContentContainer
                                                }
                                            >
                                                <div
                                                    className={
                                                        styles.challengeContentScrollWrapper
                                                    }
                                                >
                                                    <div
                                                        className={
                                                            styles.challengeTitleContainer
                                                        }
                                                    >
                                                        <h2
                                                            className={
                                                                styles.challengeTitle
                                                            }
                                                        >
                                                            {index === 0
                                                                ? t("dashboard:day_title", {
                                                                      day: currentDayNumber,
                                                                      title: challenge.title,
                                                                  })
                                                                : challenge.title}
                                                        </h2>
                                                        {challenge.completionDate !=
                                                        null ? (
                                                            <div
                                                                className={
                                                                    styles.challengeCompleteTag
                                                                }
                                                            >
                                                                {t(
                                                                    "dashboard:challenge_completed",
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div
                                                                className={
                                                                    styles.challengeIncompleteTag
                                                                }
                                                            >
                                                                {t(
                                                                    "dashboard:challenge_incomplete",
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <p
                                                        className={
                                                            styles.challengeDescription
                                                        }
                                                    >
                                                        {challenge.description}
                                                    </p>
                                                    <ReflectionEditor challenge={challenge} batchId={batchId} dayId={currentBatchDay.id} onSaved={onReflectionSaved} />
                                                    {challenge.completionDate !=
                                                    null ? (
                                                        <></>
                                                    ) : (
                                                        <div
                                                            className={
                                                                styles.buttonsContainer
                                                            }
                                                        >
                                                            <button
                                                                className={
                                                                    styles.completeChallengeButton
                                                                }
                                                                onClick={() =>
                                                                    handleCompleteClick(
                                                                        challenge,
                                                                    )
                                                                }
                                                            >
                                                                {t(
                                                                    "dashboard:mark_complete",
                                                                )}
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className={styles.buttonsContainer}>
                                <button
                                    className={`${styles.viewEditNotesButton} tutorial-target-home-notes`}
                                    onClick={() => onViewNotesButtonClick()}
                                >
                                    {t("dashboard:view_edit_notes")}
                                </button>
                            </div>
                        </div>
                    }
                </>
            )}
        </div>
    );
}
