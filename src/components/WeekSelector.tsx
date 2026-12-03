import React, { useMemo, useState } from "react";
import { useData } from "../contexts/DataContext";
import { useCalendar } from "../contexts/CalendarContext";
import IconButton from "./IconButton";
import { useSettings } from "../contexts/SettingsContext";
import useDayJs from "../utils/dayjs";
import { useTranslation } from "react-i18next";
import { ICON_BUTTON_CLASS, ICON_BUTTON_WRAPPER_CLASS } from "../utils/color";
import { weekHeaderLabel } from "../utils/settings";

const WeekSelector: React.FC = () => {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const { currentDate, goToPreviousWeek, goToNextWeek, goToToday } =
    useCalendar();
  const dayjs = useDayJs(settings.language);
  const { reloadBoard } = useData();
  const [refreshing, setRefreshing] = useState(false);

  // Ignored while one is running: a second press would only queue the same requests again.
  const refresh = () => {
    if (refreshing) {
      return;
    }

    setRefreshing(true);
    void reloadBoard().finally(() => setRefreshing(false));
  };

  const words = { week: t("misc.week"), of: t("misc.of") };
  const splitLabel = (date: Parameters<typeof dayjs>[0]) =>
    weekHeaderLabel(dayjs(date).format(settings.weekHeaderFormat), words).split(" - ");
  const [title1, title2] = splitLabel(currentDate);

  // The label changes width with the week ("Week 53" -> "Week 1", "May" -> "September"), and
  // the arrows and the Today button sit after it, so they would slide under the cursor while
  // someone clicks through the weeks. Every label the year can produce is laid out invisibly in
  // the same grid cell as the real one, so the cell always has the width of the longest.
  // The format is a user setting, so the sizers are built from it rather than guessed in `ch`.
  const year = dayjs(currentDate).year();
  const sizers = useMemo(() => {
    const seen = new Set<string>();
    const labels: [string, string | undefined][] = [];
    // A week apart from the 1st of the previous December to the end of the next January covers
    // week 53, week 1 and both year labels across a year boundary.
    for (let d = dayjs(`${year - 1}-12-01`); d.year() <= year + 1 && d.isBefore(`${year + 1}-02-01`); d = d.add(7, "day")) {
      const [a, b] = splitLabel(d.toDate());
      const key = `${a}|${b}`;
      if (!seen.has(key)) {
        seen.add(key);
        labels.push([a, b]);
      }
    }
    return labels;
  }, [year, settings.language, settings.weekHeaderFormat, words.week, words.of]);

  return (
    /* `data-tour` rather than a class or an id: the tour points at things by intent, and a
       selector written against styling breaks the first time the styling changes. */
    <div className="flex min-w-0 items-center gap-1" data-tour="week">
      <IconButton
        icon="chevronLeft"
        onClick={goToPreviousWeek}
        iconClass={ICON_BUTTON_CLASS}
        wrapperClass={ICON_BUTTON_WRAPPER_CLASS}
        tooltip={t("actions.previous_week")}
      />
      <div className="grid min-w-0 px-1.5 tabular-nums">
        <div className="col-start-1 row-start-1 flex min-w-0 items-baseline gap-2 truncate">
          <span className="shrink-0 text-[15px] font-bold text-wp-fg">{title1}</span>
          {title2 && <span className="truncate text-sm font-medium text-wp-fg-secondary">{title2}</span>}
        </div>
        {sizers.map(([a, b]) => (
          <div
            key={`${a}|${b}`}
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 flex items-baseline gap-2 overflow-hidden whitespace-nowrap"
          >
            <span className="shrink-0 text-[15px] font-bold">{a}</span>
            {b && <span className="text-sm font-medium">{b}</span>}
          </div>
        ))}
      </div>
      <IconButton
        icon="chevronRight"
        onClick={goToNextWeek}
        iconClass={ICON_BUTTON_CLASS}
        wrapperClass={ICON_BUTTON_WRAPPER_CLASS}
        tooltip={t("actions.next_week")}
      />
      <button
        type="button"
        onClick={goToToday}
        title={t("actions.this_week")}
        className="ml-1 shrink-0 rounded-lg border border-wp-border-strong px-3 py-1.5 text-xs font-semibold text-wp-fg cursor-pointer hover:bg-wp-track focus-visible:outline-2 focus-visible:outline-wp-accent"
      >
        {t("main.today")}
      </button>
      <IconButton
        icon="refresh"
        onClick={refresh}
        iconClass={`${ICON_BUTTON_CLASS} ${refreshing ? "animate-spin" : ""}`}
        wrapperClass={ICON_BUTTON_WRAPPER_CLASS}
        tooltip={t("actions.refresh_week")}
        aria-label={t("actions.refresh_week")}
        aria-busy={refreshing}
      />
    </div>
  );
};

export default WeekSelector;
