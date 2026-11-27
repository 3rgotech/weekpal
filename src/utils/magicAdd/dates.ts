import { Dayjs } from "dayjs";
import { DayOfWeek } from "../../types";
import { Weekday, dayOffset, weekCodeOf, weekStart } from "../week";
import { Lexicon, normaliseWord } from "./lexicon";

/** Where a task lands. A concrete day, the undated bucket of a week, or Some day. */
export type DayTarget =
    | { kind: "day"; weekCode: string; dayOfWeek: DayOfWeek; date: Dayjs }
    | { kind: "thisWeek"; weekCode: string }
    /** The undated bucket of the week after today's. */
    | { kind: "nextWeek"; weekCode: string }
    | { kind: "someday" };

export interface DateContext {
    today: Dayjs;
    weekStartsOn: Weekday;
}

const dayTarget = (date: Dayjs, weekStartsOn: Weekday): DayTarget => ({
    kind: "day",
    weekCode: weekCodeOf(date, weekStartsOn),
    dayOfWeek: `${date.isoWeekday()}` as DayOfWeek,
    date,
});

/** The next `day` of the month in `month`, today or later, or null when no such date exists soon. */
function nextOccurrence(today: Dayjs, month: number, day: number): Dayjs | null {
    const from = today.startOf("day");

    // Eight years covers a 29 February from any starting point, including across a skipped century.
    for (let year = from.year(); year <= from.year() + 8; year++) {
        const first = from.startOf("year").year(year).month(month).startOf("month");

        if (day < 1 || day > first.daysInMonth()) {
            continue;
        }

        const candidate = first.date(day);

        if (!candidate.isBefore(from)) {
            return candidate;
        }
    }

    return null;
}

/**
 * What a phrase means as a day, or null when it is not a date at all.
 *
 * The whole phrase has to be a date: callers hand over candidate word runs and take the longest
 * that resolves. Never a past date, and never a numeric form such as 12/15.
 */
export function resolveDate(phrase: string, lexicon: Lexicon, context: DateContext): DayTarget | null {
    const { today, weekStartsOn } = context;
    const text = normaliseWord(phrase);

    if (!text) {
        return null;
    }

    const squashed = text.replace(/ /g, "");
    const isOne = (set: Set<string>) => set.has(text) || set.has(squashed)
        || [...set].some((form) => form.replace(/ /g, "") === squashed);

    if (isOne(lexicon.someday)) {
        return { kind: "someday" };
    }

    // Before the weekday forms, so "next week" is never read as "next" plus something.
    if (isOne(lexicon.nextWeek)) {
        return { kind: "nextWeek", weekCode: weekCodeOf(today.add(1, "week"), weekStartsOn) };
    }

    if (isOne(lexicon.thisWeek)) {
        return { kind: "thisWeek", weekCode: weekCodeOf(today, weekStartsOn) };
    }

    if (isOne(lexicon.today)) {
        return dayTarget(today.startOf("day"), weekStartsOn);
    }

    if (isOne(lexicon.tomorrow)) {
        return dayTarget(today.startOf("day").add(1, "day"), weekStartsOn);
    }

    // The weekday, alone or with a "next" before it or after it ("next friday", "vendredi prochain").
    const parts = text.split(" ");
    let weekday = lexicon.weekdays.get(text);

    if (weekday) {
        const offset = (weekday - today.isoWeekday() + 7) % 7;

        return dayTarget(today.startOf("day").add(offset, "day"), weekStartsOn);
    }

    if (parts.length >= 2) {
        const leading = lexicon.next.has(parts[0]);
        const trailing = lexicon.next.has(parts[parts.length - 1]);

        if (leading || trailing) {
            weekday = lexicon.weekdays.get(parts.slice(leading ? 1 : 0, leading ? undefined : -1).join(" "));

            if (weekday) {
                const nextWeek = weekStart(today.startOf("day"), weekStartsOn).add(7, "day");

                return dayTarget(nextWeek.add(dayOffset(weekday, weekStartsOn), "day"), weekStartsOn);
            }
        }
    }

    // A day number and a month name, either way round and with or without a space.
    const numberFirst = /^(\d{1,2})\s*([^\d\s]+)$/.exec(text);
    const monthFirst = /^([^\d\s]+)\s*(\d{1,2})$/.exec(text);
    const [dayText, monthText] = numberFirst ? [numberFirst[1], numberFirst[2]]
        : monthFirst ? [monthFirst[2], monthFirst[1]] : [null, null];

    if (dayText !== null && monthText !== null && lexicon.months.has(monthText)) {
        const date = nextOccurrence(today, lexicon.months.get(monthText) as number, parseInt(dayText, 10));

        return date ? dayTarget(date, weekStartsOn) : null;
    }

    return null;
}
