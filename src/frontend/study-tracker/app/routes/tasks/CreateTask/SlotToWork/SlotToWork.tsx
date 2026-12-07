import React, { useContext, useEffect, useState } from "react";
import { Button, Dialog, Input, Label, TextField } from "react-aria-components";
import styles from "./slotToWork.module.css";
import classNames from "classnames";
import { SecondModalContext } from "~/routes/tasks/CreateTask/SecondModalContext";
import { useTranslation } from "react-i18next";
import { FaXmark } from "react-icons/fa6";
import { SlotToWorkDto } from "~/service/output_dtos";
import { endsNextDay, formatSlotDuration, isTimeRangeInvalid, localDateFromInput } from "~/routes/tasks/CreateTask/slotValidation";

const formatDate = (
  dateString: string | undefined,
  locale: string = "en-US",
  t: any
) => {
  if (!dateString) return t("task:unset_date", "Sem data");
  const date = localDateFromInput(dateString);
  return date.toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

const formatTime = (
  timeString: string | undefined,
  locale: string = "en-US"
) => {
  if (!timeString) return "";
  const [hours, minutes] = timeString.split(":");
  const date = new Date();
  date.setHours(parseInt(hours, 10));
  date.setMinutes(parseInt(minutes, 10));
  return date.toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "numeric",
  });
};

const formatTimes = (
  startTimeString: string | undefined,
  endTimeString: string | undefined,
  locale: string = "en-US",
  t: any
) => {
  if (!startTimeString || !endTimeString) return t("task:unset_time_range", "Sem horas");
  return t("task:time_range", {
    startTime: formatTime(startTimeString, locale),
    endTime: formatTime(endTimeString, locale),
    defaultValue: `${formatTime(startTimeString, locale)} - ${formatTime(endTimeString, locale)}`
  });
};

export function ModalContent({
  index,
  initialDate,
  initialStartTime,
  initialEndTime,
  onConfirm,
  onCancel,
}: {
  index: number;
  initialDate: string | undefined;
  initialStartTime: string | undefined;
  initialEndTime: string | undefined;
  onConfirm: (data: { date: string; start: string; end: string }) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation(["task"]);

  const [tempDate, setTempDate] = useState<string>(initialDate || "");
  const [tempStartTime, setTempStartTime] = useState<string>(
    initialStartTime || ""
  );
  const [tempEndTime, setTempEndTime] = useState<string>(initialEndTime || "");

  const [showError, setShowError] = useState(false);

  const handleSave = (closeDialog: () => void) => {
    if (!tempDate || !tempStartTime || !tempEndTime) {
      setShowError(true);
      return;
    }
    if (isTimeRangeInvalid(tempStartTime, tempEndTime)) {
      setShowError(true);
      return;
    }

    onConfirm({
      date: tempDate,
      start: tempStartTime,
      end: tempEndTime,
    });

    closeDialog();
  };

  const handleCancel = (closeDialog: () => void) => {
    onCancel();
    closeDialog();
  };

  const isInvalid = (value: string | undefined) => showError && !value;
  const isEndBeforeStart = isTimeRangeInvalid(tempStartTime, tempEndTime);

  return (
    <Dialog
      id={`secondModal-slotWork-${index}`}
      aria-labelledby={`slotToWork-button-${index}`}
    >
      {({ close }) => (
        <div className={styles.modalContainer}>
          <Button
            className={classNames(styles.closeButton)}
            onPress={() => handleCancel(close)}
            aria-label={t("task:cancel", "Cancelar")}
          >
            <FaXmark aria-hidden="true" />
          </Button>

          <h1 className={styles.mainFormModalTitleText}>
            {t("task:slot_to_work", { number: index + 1, defaultValue: `Sessão de Trabalho ${index + 1}` })}
          </h1>

          {(showError || isEndBeforeStart) && (
            <p className={styles.errorText} role="alert">
              {isEndBeforeStart
                ? t(
                    "task:slot_end_equals_start",
                    "A hora de fim deve ser diferente da hora de início.",
                  )
                : t(
                    "task:fill_all_fields",
                    "Preencha todos os campos obrigatórios.",
                  )}
            </p>
          )}
          {!isEndBeforeStart && endsNextDay(tempStartTime, tempEndTime) && (
            <p className={styles.warningText} role="status">
              {t("task:slot_ends_next_day", {
                duration: formatSlotDuration(tempStartTime, tempEndTime),
                defaultValue: "Atenção: esta sessão termina no dia seguinte ({{duration}}). Confirma se está correto.",
              })}
            </p>
          )}

          <div className={styles.slotFormContainer}>
            <TextField autoFocus>
              <Label className={styles.formSectionTitle}>
                {t("task:slot_date_to_work", "Data da Sessão")}
              </Label>
              <Input
                type="date"
                value={tempDate}
                onChange={(e) => {
                  setTempDate(e.target.value);
                  if (e.target.value) setShowError(false);
                }}
                className={classNames(styles.dateInput, {
                  [styles.inputError]: isInvalid(tempDate),
                })}
              />
            </TextField>
            <TextField>
              <Label className={styles.formSectionTitle}>
                {t("task:slot_starting_time", "Hora de Início")}
              </Label>
              <Input
                type="time"
                value={tempStartTime}
                onChange={(e) => {
                  setTempStartTime(e.target.value);
                  if (e.target.value) setShowError(false);
                }}
                className={classNames(styles.timeInput, {
                  [styles.inputError]: isInvalid(tempStartTime),
                })}
              />
            </TextField>
            <TextField>
              <Label className={styles.formSectionTitle}>
                {t("task:slot_ending_time", "Hora de Fim")}
              </Label>
              <Input
                type="time"
                value={tempEndTime}
                onChange={(e) => {
                  setTempEndTime(e.target.value);
                  if (e.target.value) setShowError(false);
                }}
                className={classNames(styles.timeInput, {
                  [styles.inputError]:
                    isInvalid(tempEndTime) || isEndBeforeStart,
                })}
              />
            </TextField>
          </div>

          <div
            style={{
              marginTop: "1.5rem",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Button
              className={styles.confirmButton}
              isDisabled={isEndBeforeStart}
              onPress={() => handleSave(close)}
            >
              {t("task:confirm", "Confirmar")}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function SlotToWork({
  index,
  initialData,
  onClosePressed,
}: {
  index: number;
  initialData: SlotToWorkDto | undefined;
  onClosePressed: (slot: SlotToWorkDto | undefined) => void;
}) {
  const { t } = useTranslation(["task"]);
  const {
    setIsSecondModalOpen,
    setSecondModalContent,
    setSecondModalClass,
  } = useContext(SecondModalContext);

  const [date, setDate] = useState<string | undefined>(undefined);
  const [startTime, setStartTime] = useState<string | undefined>(undefined);
  const [endTime, setEndTime] = useState<string | undefined>(undefined);

  const [userLocale, setUserLocale] = useState<string>("en-US");
  useEffect(() => {
    setUserLocale(navigator.language || "en-US");
  }, []);

  // Preencher os dados quando o componente recebe uma sessão que já existe
  useEffect(() => {
    if (initialData) {
      const d = new Date(initialData.start);
      const e = new Date(initialData.end);
      
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      setDate(`${year}-${month}-${day}`);
      
      const startH = String(d.getHours()).padStart(2, "0");
      const startM = String(d.getMinutes()).padStart(2, "0");
      setStartTime(`${startH}:${startM}`);
      
      const endH = String(e.getHours()).padStart(2, "0");
      const endM = String(e.getMinutes()).padStart(2, "0");
      setEndTime(`${endH}:${endM}`);
    }
  }, [initialData]);

  const handleConfirm = (data: {
    date: string;
    start: string;
    end: string;
  }) => {
    setDate(data.date);
    setStartTime(data.start);
    setEndTime(data.end);

    const createValidDate = (dateStr: string, timeStr: string) => {
      const [year, month, day] = dateStr.split("-").map(Number);
      const [hours, minutes] = timeStr.split(":").map(Number);
      const newDate = new Date(year, month - 1, day, hours, minutes);
      return isNaN(newDate.getTime()) ? undefined : newDate;
    };

    const startObj = createValidDate(data.date, data.start);
    const endObj = createValidDate(data.date, data.end);
    if (endObj && endsNextDay(data.start, data.end)) {
      endObj.setDate(endObj.getDate() + 1);
    }

    if (startObj && endObj) {
      onClosePressed({ start: startObj, end: endObj });
    }
  };

  const handleCancel = () => {
    onClosePressed(undefined);
    setIsSecondModalOpen(false);
  };

  const openModal = () => {
    setIsSecondModalOpen(true);
    setSecondModalClass(styles.slotToWorkModal);
    setSecondModalContent(
      <ModalContent
        index={index}
        initialDate={date}
        initialStartTime={startTime}
        initialEndTime={endTime}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );
  };

  const formattedDate = formatDate(date, userLocale, t);
  const formattedTimes = formatTimes(startTime, endTime, userLocale, t);

  return (
    <Button
      className={styles.slotToWorkButton}
      id={`slotToWork-button-${index}`}
      aria-label={`${t("task:slot_to_work", {
        number: index + 1,
        defaultValue: `Sessão de Trabalho ${index + 1}`
      })} - ${formattedDate}, ${formattedTimes}`}
      onPress={openModal}
    >
      <div className={styles.slotToWorkText}>
        <span style={{ textWrap: "nowrap" }}>
          {date ? (
            <span>{formattedDate}</span>
          ) : (
            <span style={{ opacity: "0.7" }}>{t("task:unset_date", "Sem data")}</span>
          )}
          {", "}
        </span>
        <span style={{ textWrap: "nowrap" }}>
          {startTime && endTime ? (
            <span>{formattedTimes}</span>
          ) : (
            <span style={{ opacity: "0.7" }}>{t("task:unset_time_range", "Sem horas")}</span>
          )}
        </span>
      </div>
    </Button>
  );
}
