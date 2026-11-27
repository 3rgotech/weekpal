import { Weekday } from "../week";

/** The words the parser needs from the language files: each a "|"-separated list of forms. */
export type MagicKeywords = Partial<Record<
    "today" | "tomorrow" | "next" | "someday" | "this_week" | "next_week" | "date" | "category",
    string
>>;

/**
 * Lowercase, without diacritics, one space between words.
 *
 * Dots go too, so "dec.", "déc." and "dec" are one word. Category names are compared with
 * {@link normaliseName} instead, which leaves dots alone: "R&D v2.0" should stay itself.
 */
export function normaliseWord(text: string): string {
    return normaliseName(text).replace(/\./g, "").replace(/[,;!?]+$/, "").trim();
}

export function normaliseName(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

export interface Lexicon {
    weekdays: Map<string, Weekday>;
    months: Map<string, number>;
    today: Set<string>;
    tomorrow: Set<string>;
    next: Set<string>;
    someday: Set<string>;
    thisWeek: Set<string>;
    nextWeek: Set<string>;
    date: Set<string>;
    category: Set<string>;
}

/** English is always understood, whatever the language: it is the fallback every list starts from. */
const ENGLISH: Required<MagicKeywords> = {
    today: "today",
    tomorrow: "tomorrow",
    next: "next",
    someday: "someday|some day",
    this_week: "this week|thisweek",
    next_week: "next week|nextweek",
    date: "date",
    category: "cat|category",
};

const forms = (...lists: Array<string | undefined>): Set<string> => new Set(
    lists
        .flatMap((list) => (list ?? "").split("|"))
        .map(normaliseWord)
        .filter(Boolean),
);

/** Names of the seven weekdays (long and short) and twelve months, as `locale` writes them. */
function intlNames(locale: string, weekdays: Map<string, Weekday>, months: Map<string, number>) {
    try {
        for (const style of ["long", "short"] as const) {
            const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" });
            const monthFormat = new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" });

            for (let index = 0; index < 7; index++) {
                // 1 January 2024 is a Monday.
                const name = normaliseWord(weekdayFormat.format(new Date(Date.UTC(2024, 0, 1 + index))));
                if (!weekdays.has(name)) {
                    weekdays.set(name, (index + 1) as Weekday);
                }
            }

            for (let index = 0; index < 12; index++) {
                const name = normaliseWord(monthFormat.format(new Date(Date.UTC(2024, index, 1))));
                if (!months.has(name)) {
                    months.set(name, index);
                }
            }
        }
    } catch {
        // An unknown locale tag: the English names below still work.
    }
}

const cache = new Map<string, Lexicon>();

export function buildLexicon(locale: string, keywords: MagicKeywords = {}): Lexicon {
    const key = `${locale}|${JSON.stringify(keywords)}`;
    const hit = cache.get(key);

    if (hit) {
        return hit;
    }

    const weekdays = new Map<string, Weekday>();
    const months = new Map<string, number>();

    intlNames(locale, weekdays, months);
    intlNames("en", weekdays, months);

    const lexicon: Lexicon = {
        weekdays,
        months,
        today: forms(keywords.today, ENGLISH.today),
        tomorrow: forms(keywords.tomorrow, ENGLISH.tomorrow),
        next: forms(keywords.next, ENGLISH.next),
        someday: forms(keywords.someday, ENGLISH.someday),
        thisWeek: forms(keywords.this_week, ENGLISH.this_week),
        nextWeek: forms(keywords.next_week, ENGLISH.next_week),
        date: forms(keywords.date, ENGLISH.date),
        category: forms(keywords.category, ENGLISH.category),
    };

    cache.set(key, lexicon);

    return lexicon;
}
