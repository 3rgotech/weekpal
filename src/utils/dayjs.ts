import dayjs, { Dayjs } from 'dayjs';
import advancedFormat from "dayjs/plugin/advancedFormat";
import customParseFormat from "dayjs/plugin/customParseFormat";
import isoWeek from "dayjs/plugin/isoWeek";
import isSameOrAfter from "dayjs/plugin/isSameOrAfter";
import isSameOrBefore from "dayjs/plugin/isSameOrBefore";
import localizedFormat from "dayjs/plugin/localizedFormat";
import relativeTime from "dayjs/plugin/relativeTime";
import weekOfYear from "dayjs/plugin/weekOfYear";
import fr from "../dayjs/fr";
import en from "dayjs/locale/en";
import { useMemo } from 'react';

/**
 * dayjs, with the board's plugins, in `locale` when one is given.
 *
 * The locale is dayjs's one global, so a call without one leaves it alone rather than resetting it
 * to English: those calls only parse dates and name weeks, and used to undo the board's language
 * every time one ran — after a week change, the settings named the days in English.
 */
export const getDayJs = (locale?: "fr" | "en") => {
    const locales = {
        fr: fr,
        en: en,
    }
    dayjs.extend(weekOfYear); // use plugin
    dayjs.extend(isoWeek); // use plugin
    dayjs.extend(advancedFormat); // use plugin
    dayjs.extend(customParseFormat); // use plugin
    dayjs.extend(isSameOrAfter); // use plugin
    dayjs.extend(isSameOrBefore); // use plugin
    // `LL` and friends: the locale's own way of writing a date. Without it the format string
    // itself was printed, which is how "LL" ended up beside each release in the changelog.
    dayjs.extend(localizedFormat);
    // "3 hours ago" — a changelog and a note thread are read by recency, not by date.
    dayjs.extend(relativeTime); // use plugin
    if (locale) {
        dayjs.locale(locales[locale]); // use locale
    }
    // dayjs.tz.setDefault('Europe/Paris');

    return dayjs;
};

/**
 * The first letter in capitals, for a date that opens a heading or a label.
 *
 * French names come out of the locale lowercase, as they should inside a sentence; a column
 * titled « lundi » is the one place that reads wrong. English names are already capitalised.
 */
export const capitalised = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * The Monday of a `2026w30` week code.
 *
 * Not `dayjs(weekCode, "GGGG[w]WW")`, which is what this replaces everywhere: dayjs cannot parse
 * ISO week-year tokens, and rather than failing it returns **today** and reports itself valid. So
 * every week code silently resolved to the current week — a task's `date` was right only for
 * tasks in the week you happened to be looking at, and wrong, invisibly, for every other.
 *
 * ISO's own definition instead: 4 January is always in week 1, so the Monday of week 1 is the
 * start of that week, and every later week is a multiple of seven days from it. That needs no
 * reference date, which is the other half of the bug — the old form inherited today's month and
 * year and drifted with them.
 */
export const weekCodeToDate = (weekCode: string): Dayjs => {
    const [year, week] = weekCode.split('w').map((part) => parseInt(part, 10));
    const firstWeek = getDayJs()(`${year}-01-04`).startOf('isoWeek');

    return firstWeek.add(week - 1, 'week');
};

const useDayJs = (locale?: "fr" | "en") => useMemo(() => getDayJs(locale), [locale]);

export default useDayJs;
