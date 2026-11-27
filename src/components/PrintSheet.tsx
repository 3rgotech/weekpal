import React, { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { DayOfWeek } from "../types";
import Task from "../data/task";
import Event from "../data/event";
import { useData } from "../contexts/DataContext";
import { useCalendar } from "../contexts/CalendarContext";
import { useSettings } from "../contexts/SettingsContext";
import useDayJs, { capitalised } from "../utils/dayjs";
import { weekHeaderLabel } from "../utils/settings";
import { Weekday, columnTemplate, dateOfDay } from "../utils/week";
import iconDark from "../assets/icon_dark.svg";
import { isBacklogTask } from "../utils/backlog";

/**
 * How many tasks one column puts on the paper.
 *
 * The sheet is a week to pin up, laid out to fit a page — so a column has to stop somewhere, and
 * the only question is whether it says so. It used to stop wherever the page ran out, with
 * nothing printed to suggest anything was missing: an imported Some day list of a hundred and
 * twenty showed ten and looked complete. Past this it prints how many it left.
 */
const PRINT_COLUMN_LIMIT = 18;

/**
 * The week as a sheet of A4, landscape.
 *
 * Built when printing begins, not on every page load.
 *
 * It used to render always and hide behind the print stylesheet, because printing is a browser
 * gesture — ⌘P as much as the toolbar button — and a sheet that only existed after a click would
 * print blank for anyone using the shortcut. The cost of that was invisible until it was not: the
 * sheet lays out the *whole week*, so every task on the board was rendered twice, and a Some day
 * list of a thousand tasks measured two thousand rendered rows.
 *
 * `beforeprint` is the answer to both. The browser fires it and waits for the handler before it
 * captures the page, so the sheet exists in time — and `flushSync` is what makes that true rather
 * than merely likely, since an ordinary `setState` would be scheduled and the snapshot taken
 * without it. The print media query is listened to as well: Safari has historically fired that
 * and not the event.
 *
 * Deliberately its own markup rather than a print stylesheet over the board. The board is a
 * fixed-height flex layout whose day columns scroll independently — on paper that prints the
 * first few tasks of each day and silently drops the rest, and it has no idea what to do with the
 * vertical layout, which shows one day at a time. This lays the whole week out flowing instead.
 *
 * Black on white whatever the theme: no `dark:` variant appears below, and the print rules in
 * index.css force the page white. A planner printed from dark mode should not come out of the
 * printer as a black rectangle.
 */
const PrintSheet: React.FC = () => {
    const [printing, setPrinting] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }

        // `flushSync`, so the sheet is in the document before the browser captures the page.
        // A scheduled render would land after the snapshot and print an empty page.
        const start = () => flushSync(() => setPrinting(true));
        const stop = () => setPrinting(false);

        window.addEventListener("beforeprint", start);
        window.addEventListener("afterprint", stop);

        const query = window.matchMedia?.("print");
        const change = (event: MediaQueryListEvent) => (event.matches ? start() : stop());

        query?.addEventListener?.("change", change);

        // Already printing at mount — a print started before this had a chance to listen.
        if (query?.matches) {
            setPrinting(true);
        }

        return () => {
            window.removeEventListener("beforeprint", start);
            window.removeEventListener("afterprint", stop);
            query?.removeEventListener?.("change", change);
        };
    }, []);

    const { t } = useTranslation();
    const { settings } = useSettings();
    const dayjs = useDayJs(settings.language);
    const { tasks, events, categories } = useData();
    const { currentDate, firstDayOfWeek, layout } = useCalendar();

    const visible = (task: Task) => settings.showCompletedTasks || !task.completed;

    const categoryName = (id: string): string =>
        categories.find((category) => category.id === id)?.name ?? "";

    // `isBacklogTask` is checked here as well as upstream: the board's someday list already
    // excludes backlogs, but "no projects on the sheet" is a property of the sheet, and it should
    // not quietly become false if that list ever widens.
    const tasksOf = (day: DayOfWeek) => tasks.filter(
        (task) => task.dayOfWeek === day && visible(task) && !isBacklogTask(task),
    );
    const eventsOf = (day: DayOfWeek) => events.filter((event) => event.dayOfWeek === day);

    const taskLine = (task: Task) => (
        <li key={task.id} className="flex items-baseline gap-1.5 py-[3px] text-[11px] leading-snug break-inside-avoid">
            <span className={clsx("min-w-0", task.completed && "line-through text-neutral-500")}>
                {task.title}
            </span>
            {task.categoryId && (
                <span className="shrink-0 text-[9px] uppercase tracking-wide text-neutral-500">
                    {categoryName(task.categoryId)}
                </span>
            )}
        </li>
    );

    const eventLine = (event: Event) => (
        <li key={event.id} className="py-[2px] text-[10px] leading-snug text-neutral-600">
            {event.hours && <span className="mr-1 tabular-nums">{event.hours}</span>}
            {event.title}
        </li>
    );

    /**
     * A day, or one of the two undated buckets — the same shape either way.
     *
     * The height is an inline style rather than a Tailwind arbitrary value: how tall a stacked
     * cell should be depends on how many are stacked, and a class name built at runtime is one
     * Tailwind never sees and so never generates.
     */
    const column = (heading: React.ReactNode, day: DayOfWeek, minHeight: string, flowColumns = 1) => {
        const all = tasksOf(day);
        const shown = all.slice(0, PRINT_COLUMN_LIMIT);
        const hidden = all.length - shown.length;

        return (
            <section className="flex flex-col" style={{ minHeight }}>
                {heading}
                {/* A full-width *Some day* (the two-row layouts) flows its list into several
                    columns, as it does on screen, rather than one long list down the left. */}
                <ul className="mt-1 gap-x-5" style={flowColumns > 1 ? { columnCount: flowColumns } : undefined}>
                    {eventsOf(day).map(eventLine)}
                    {shown.map(taskLine)}

                    {/* Said out loud rather than left to the page edge. A printed list that stops
                        silently cannot be told from a complete one. */}
                    {hidden > 0 && (
                        <li className="py-[3px] text-[10px] italic text-neutral-500">
                            {t("print.and_more", { n: hidden })}
                        </li>
                    )}
                </ul>
            </section>
        );
    };

    const dayHeading = (date: ReturnType<typeof dayjs>) => (
        <header
            className={clsx(
                "flex items-baseline justify-between pb-1 border-black",
                // Today is marked with weight rather than colour, which is all that survives a
                // black-and-white print — the app marks it in sky blue.
                date.isSame(dayjs(), "day") ? "border-b-2" : "border-b",
            )}
        >
            <span className="text-[13px] font-bold">{date.format("D MMM")}</span>
            <span className="text-[11px] text-neutral-500">{capitalised(date.format("ddd"))}</span>
        </header>
    );

    /**
     * A heading for one of the undated buckets, carrying how much is in it.
     *
     * The count is the point. These lists can run to hundreds after an import, and a printed page
     * that quietly stops at whatever fitted looks exactly like a complete one — there is nothing
     * on paper to say otherwise.
     */
    const bucketHeading = (label: string, day: DayOfWeek) => {
        const total = tasksOf(day).length;

        return (
            <header className="flex items-baseline justify-between border-b border-black pb-1">
                <span className="text-[13px] font-bold">{label}</span>
                {total > 0 && <span className="text-[11px] text-neutral-500">{total}</span>}
            </header>
        );
    };

    const dateOfColumn = (day: Weekday) =>
        dateOfDay(firstDayOfWeek, day, settings.weekStartsOn);

    /** A working day, printed at full height. */
    const dayColumn = (day: Weekday, minHeight: string) =>
        column(dayHeading(dateOfColumn(day)), `${day}` as DayOfWeek, minHeight);

    // The board's own shape, column for column — a printout that rearranges the week teaches you
    // to read it twice. A column's cells split its height between them, so a stacked pair of
    // weekend days is half-height each and a lone day fills the column.
    const columnHeight = 112;

    if (!printing) {
        return null;
    }

    return (
        <div className="hidden print:block bg-white text-black">
            <header className="flex items-start justify-between mb-6">
                <h1 className="text-2xl font-bold">
                    {weekHeaderLabel(
                        dayjs(currentDate).format(settings.weekHeaderFormat),
                        { week: t("misc.week"), of: t("misc.of") },
                    )}
                </h1>
                <img src={iconDark} alt="" className="w-8 h-8 grayscale" />
            </header>

            {layout.grid ? (
                <>
                    {/* The two-row layouts: the same grid, in the same reading order, with
                        *this week* in its cell and *Some day* the full width underneath. */}
                    <div
                        className="grid gap-x-5 gap-y-5"
                        style={{
                            gridTemplateColumns: `repeat(${layout.grid.columnCount}, minmax(0, 1fr))`,
                            gridTemplateRows: "repeat(2, auto)",
                            gridAutoFlow: layout.grid.flow,
                        }}
                        data-print-grid={layout.grid.flow}
                    >
                        {layout.grid.cells.map((cell) => (
                            <React.Fragment key={cell}>
                                {cell === "0"
                                    ? column(bucketHeading(t("main.this_week"), "0"), "0", `${columnHeight / 2}mm`)
                                    : dayColumn(parseInt(cell, 10) as Weekday, `${columnHeight / 2}mm`)}
                            </React.Fragment>
                        ))}
                    </div>

                    <div className="mt-6">
                        {column(bucketHeading(t("main.some_day"), "someday"), "someday", "42mm", layout.grid.columnCount)}
                    </div>
                </>
            ) : (
                <>
                    <div
                        className="grid gap-x-5"
                        style={{ gridTemplateColumns: columnTemplate(layout) }}
                    >
                        {layout.columns.map((column) => (
                            <div className="flex flex-col gap-5" key={column.days[0]}>
                                {column.days.map((day) => (
                                    <React.Fragment key={day}>
                                        {dayColumn(day, `${Math.floor(columnHeight / column.days.length)}mm`)}
                                    </React.Fragment>
                                ))}
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-2 gap-x-5 mt-6">
                        {column(bucketHeading(t("main.this_week"), "0"), "0", "42mm")}
                        {column(bucketHeading(t("main.some_day"), "someday"), "someday", "42mm")}
                    </div>
                </>
            )}
        </div>
    );
};

export default PrintSheet;
