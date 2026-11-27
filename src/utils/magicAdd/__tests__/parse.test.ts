import { describe, expect, it } from "@jest/globals";
import { getDayJs } from "../../dayjs";
import { Weekday } from "../../week";
import { MagicContext, parseMagicTask } from "../parse";

// Thursday 2026-11-26, always: the real clock is never read.
const today = getDayJs()("2026-11-26");

const FR_KEYWORDS = {
    today: "aujourd'hui|aujourd’hui",
    tomorrow: "demain",
    next: "prochain",
    someday: "un jour|plus tard",
    this_week: "cette semaine",
    next_week: "semaine prochaine|semaine suivante",
    date: "jour",
    category: "categorie|catégorie",
};

const categories = [
    { id: "work", name: "Work" },
    { id: "deep", name: "Deep work" },
    { id: "health", name: "Santé" },
    { id: "home", name: "Maison" },
];

const ctx = (extra: Partial<MagicContext> = {}): MagicContext => ({
    today,
    weekStartsOn: 1,
    locale: "en",
    categories,
    ...extra,
});

const fr = (extra: Partial<MagicContext> = {}) => ctx({ locale: "fr", keywords: FR_KEYWORDS, ...extra });

/** `kind:day` as "weekCode/dayOfWeek", so a whole table fits on a line. */
const where = (input: string, context: MagicContext = ctx()) => {
    const { date } = parseMagicTask(input, context);

    if (!date) {
        return null;
    }

    return date.kind === "day" ? `${date.weekCode}/${date.dayOfWeek}`
        : date.kind === "thisWeek" || date.kind === "nextWeek" ? `${date.weekCode}/0` : "someday";
};

describe.each([1, 7] as Weekday[])("day names, week starting on %i", (weekStartsOn) => {
    const c = (extra: Partial<MagicContext> = {}) => ctx({ weekStartsOn, ...extra });

    it("takes the nearest occurrence, today included", () => {
        expect(where("x friday", c())).toBe("2026w48/5");
        expect(where("x thursday", c())).toBe("2026w48/4");
        expect(where("x today", c())).toBe("2026w48/4");
        expect(where("x tomorrow", c())).toBe("2026w48/5");
    });

    it("never goes into the past", () => {
        // This week's Monday has gone: it is next week's.
        expect(where("x monday", c())).toBe("2026w49/1");
        expect(where("x wednesday", c())).toBe("2026w49/3");
    });

    it("puts 'next <day>' in the following week, even when this week still has it", () => {
        expect(where("x next friday", c())).toBe("2026w49/5");
        expect(where("x next monday", c())).toBe("2026w49/1");
    });

    it("puts 'next week' in the undated bucket of the following week", () => {
        expect(where("x next week", c())).toBe("2026w49/0");
        expect(where("x nextweek", c())).toBe("2026w49/0");
        expect(where("x @next week", c())).toBe("2026w49/0");
        expect(where("x date:\"next week\"", c())).toBe("2026w49/0");
        expect(where("x date:nextweek", c())).toBe("2026w49/0");
        expect(parseMagicTask("call dentist next week", c()).title).toBe("call dentist");
        expect(parseMagicTask("call next week dentist", c()).title).toBe("call next week dentist");
        expect(where("x next monday", c())).toBe("2026w49/1");
        expect(where("x next friday", c())).toBe("2026w49/5");
        expect(where("x next week work", c())).toBe("2026w49/0");
        expect(parseMagicTask("x next week work", c())).toMatchObject({ title: "x", categoryId: "work" });
    });

    it("reads 'next week' in French, and in English there too", () => {
        expect(where("appeler semaine prochaine", fr({ weekStartsOn: weekStartsOn }))).toBe("2026w49/0");
        expect(where("appeler @semaine suivante", fr({ weekStartsOn: weekStartsOn }))).toBe("2026w49/0");
        expect(where("appeler next week", fr({ weekStartsOn: weekStartsOn }))).toBe("2026w49/0");
        expect(parseMagicTask("appeler semaine prochaine", fr({ weekStartsOn: weekStartsOn })).title).toBe("appeler");
        expect(where("appeler lundi prochain", fr({ weekStartsOn: weekStartsOn }))).toBe("2026w49/1");
    });

    it("knows someday and this week", () => {
        expect(where("x someday", c())).toBe("someday");
        expect(where("x some day", c())).toBe("someday");
        expect(where("x this week", c())).toBe("2026w48/0");
        expect(where("x thisweek", c())).toBe("2026w48/0");
    });
});

describe("a week that starts on Sunday", () => {
    it("opens next week on the Sunday", () => {
        // Sunday 29 November opens the week of Monday 30th, which is the stored week 49.
        expect(where("x next sunday", ctx({ weekStartsOn: 7 }))).toBe("2026w49/7");
        expect(where("x next sunday", ctx({ weekStartsOn: 1 }))).toBe("2026w49/7");
        expect(where("x sunday", ctx({ weekStartsOn: 7 }))).toBe("2026w49/7");
    });
});

describe("languages", () => {
    it("reads French day names, with and without accents or dots", () => {
        expect(where("appeler vendredi", fr())).toBe("2026w48/5");
        expect(where("appeler ven.", fr())).toBe("2026w48/5");
        expect(where("appeler samedi", fr())).toBe("2026w48/6");
        expect(where("appeler demain", fr())).toBe("2026w48/5");
        expect(where("appeler aujourd'hui", fr())).toBe("2026w48/4");
        expect(where("appeler un jour", fr())).toBe("someday");
        expect(where("appeler cette semaine", fr())).toBe("2026w48/0");
    });

    it("reads 'prochain' after the day, and 'next' before it", () => {
        expect(where("appeler vendredi prochain", fr())).toBe("2026w49/5");
        expect(where("appeler next friday", fr())).toBe("2026w49/5");
    });

    it("always understands English, whatever the language", () => {
        expect(where("appeler friday", fr())).toBe("2026w48/5");
        expect(where("appeler someday", fr())).toBe("someday");
    });

    it("needs no keywords from the language file to read day names", () => {
        expect(where("x vendredi", ctx({ locale: "fr" }))).toBe("2026w48/5");
        expect(where("x viernes", ctx({ locale: "es" }))).toBe("2026w48/5");
    });
});

describe("dates with a month name", () => {
    it.each([
        ["15 dec", "2026w51/2"],
        ["dec 15", "2026w51/2"],
        ["15dec", "2026w51/2"],
        ["dec15", "2026w51/2"],
        ["15 december", "2026w51/2"],
        ["december 15", "2026w51/2"],
        ["15 Dec.", "2026w51/2"],
    ])("reads %s", (phrase, expected) => {
        expect(where(`pay rent ${phrase}`)).toBe(expected);
    });

    it("reads French months in any order and spacing", () => {
        expect(where("payer 15 décembre", fr())).toBe("2026w51/2");
        expect(where("payer décembre 15", fr())).toBe("2026w51/2");
        expect(where("payer décembre15", fr())).toBe("2026w51/2");
        expect(where("payer 15déc.", fr())).toBe("2026w51/2");
        expect(where("payer 15 dec", fr())).toBe("2026w51/2");
    });

    it("takes today when the date is today", () => {
        expect(where("x nov 26")).toBe("2026w48/4");
    });

    it("rolls into next year once the date has passed", () => {
        const { date } = parseMagicTask("x 3 jan", ctx());

        expect(date?.kind === "day" && date.date.format("YYYY-MM-DD")).toBe("2027-01-03");
        expect(date?.kind === "day" && date.date.isAfter(today)).toBe(true);

        const earlier = parseMagicTask("x 25 nov", ctx()).date;

        expect(earlier?.kind === "day" && earlier.date.format("YYYY-MM-DD")).toBe("2027-11-25");
    });

    it("skips to the next leap year for 29 February", () => {
        const { date } = parseMagicTask("x feb 29", ctx());

        expect(date?.kind === "day" && date.date.format("YYYY-MM-DD")).toBe("2028-02-29");
    });

    it("does not match a date that does not exist", () => {
        const result = parseMagicTask("x feb 30", ctx());

        expect(result.date).toBeNull();
        expect(result.title).toBe("x feb 30");
        expect(parseMagicTask("x 31 apr", ctx()).date).toBeNull();
        expect(parseMagicTask("x 0 dec", ctx()).date).toBeNull();
    });

    it("does not read numeric dates", () => {
        expect(parseMagicTask("pay 12/15", ctx()).date).toBeNull();
        expect(parseMagicTask("pay 15", ctx()).date).toBeNull();
    });
});

describe("categories", () => {
    it("reads a trailing category, case and accents aside", () => {
        const result = parseMagicTask("prendre rdv SANTE", ctx());

        expect(result.categoryId).toBe("health");
        expect(result.title).toBe("prendre rdv");
        expect(parseMagicTask("x maison", ctx()).categoryId).toBe("home");
    });

    it("reads a category of several words, longest name first", () => {
        expect(parseMagicTask("write spec #deep work", ctx())).toMatchObject({ title: "write spec", categoryId: "deep" });
        expect(parseMagicTask("write spec #deep", ctx())).toMatchObject({ categoryId: null, title: "write spec #deep" });
        expect(parseMagicTask("write spec cat:\"deep work\"", ctx())).toMatchObject({ title: "write spec", categoryId: "deep" });
        expect(parseMagicTask("write spec cat:deep work", ctx())).toMatchObject({ title: "write spec", categoryId: "deep" });
        expect(parseMagicTask("write spec deep work", ctx())).toMatchObject({ title: "write spec", categoryId: "deep" });
        expect(parseMagicTask("write spec work", ctx())).toMatchObject({ title: "write spec", categoryId: "work" });
    });

    it("reads either order of day and category at the end", () => {
        const a = parseMagicTask("call dentist friday work", ctx());
        const b = parseMagicTask("call dentist work friday", ctx());

        expect(a.title).toBe("call dentist");
        expect(b.title).toBe("call dentist");
        expect(a.categoryId).toBe("work");
        expect(b.categoryId).toBe("work");
        expect(where("call dentist friday work")).toBe("2026w48/5");
        expect(where("call dentist work friday")).toBe("2026w48/5");
    });

    it("leaves an unknown category in the title", () => {
        const result = parseMagicTask("buy milk #unknown", ctx());

        expect(result.title).toBe("buy milk #unknown");
        expect(result.categoryId).toBeNull();
        expect(result.chips).toEqual([]);
    });
});

describe("what is left alone", () => {
    it("reads natural words only at the end", () => {
        expect(parseMagicTask("dinner with Mark", ctx())).toMatchObject({ title: "dinner with Mark", date: null, categoryId: null });
        expect(parseMagicTask("work on report", ctx())).toMatchObject({ title: "work on report", categoryId: null });
        expect(parseMagicTask("friday drinks with Sam", ctx())).toMatchObject({ title: "friday drinks with Sam", date: null });
    });

    it("never strips the whole title", () => {
        expect(parseMagicTask("friday", ctx())).toMatchObject({ title: "friday", date: null });
        expect(parseMagicTask("work", ctx())).toMatchObject({ title: "work", categoryId: null });
        expect(parseMagicTask("friday work", ctx())).toMatchObject({ title: "friday", categoryId: "work", date: null });
        expect(parseMagicTask("@friday", ctx())).toMatchObject({ title: "@friday", date: null });
        expect(parseMagicTask("@friday #work", ctx())).toMatchObject({ title: "@friday #work", date: null, categoryId: null });
    });

    it("reads at most one day and one category", () => {
        const result = parseMagicTask("plan trip monday friday", ctx());

        expect(result.title).toBe("plan trip monday");
        expect(where("plan trip monday friday")).toBe("2026w48/5");
    });
});

describe("explicit tokens", () => {
    it("reads @day and #category anywhere", () => {
        const result = parseMagicTask("call @friday dentist #work", ctx());

        expect(result.title).toBe("call dentist");
        expect(result.categoryId).toBe("work");
        expect(where("call @friday dentist #work")).toBe("2026w48/5");
        expect(where("@next monday x")).toBe("2026w49/1");
        expect(where("@dec 15 x")).toBe("2026w51/2");
        expect(where("x @15dec")).toBe("2026w51/2");
    });

    it("reads date: and cat:, quoted or not", () => {
        expect(where("x date:friday")).toBe("2026w48/5");
        expect(where("x date:\"next monday\"")).toBe("2026w49/1");
        expect(where("x date:dec 15")).toBe("2026w51/2");
        expect(parseMagicTask("x cat:work", ctx()).categoryId).toBe("work");
        expect(parseMagicTask("x category:work", ctx()).categoryId).toBe("work");
        expect(parseMagicTask("x CAT:Work", ctx()).categoryId).toBe("work");
    });

    it("reads the keyword names of the language, and the English ones too", () => {
        expect(where("x jour:vendredi", fr())).toBe("2026w48/5");
        expect(parseMagicTask("x catégorie:santé", fr()).categoryId).toBe("health");
        expect(parseMagicTask("x categorie:\"deep work\"", fr()).categoryId).toBe("deep");
        expect(where("x date:friday", fr())).toBe("2026w48/5");
        expect(parseMagicTask("x cat:work", fr()).categoryId).toBe("work");
    });

    it("wins over natural words", () => {
        const result = parseMagicTask("call dentist monday @friday", ctx());

        expect(where("call dentist monday @friday")).toBe("2026w48/5");
        expect(result.title).toBe("call dentist monday");

        const category = parseMagicTask("call dentist home #work", ctx());

        expect(category.categoryId).toBe("work");
        expect(category.title).toBe("call dentist home");
    });
});

describe("dismissed chips", () => {
    it("gives the words back and stops reading them", () => {
        const first = parseMagicTask("call dentist friday work", ctx());
        const date = first.chips.find((chip) => chip.kind === "date");

        expect(date?.source).toBe("friday");

        const second = parseMagicTask("call dentist friday work", ctx({ ignored: [date?.source ?? ""] }));

        expect(second.date).toBeNull();
        expect(second.title).toBe("call dentist friday");
        expect(second.categoryId).toBe("work");
    });

    it("works for explicit tokens", () => {
        const input = "call @friday dentist";
        const chip = parseMagicTask(input, ctx()).chips[0];
        const second = parseMagicTask(input, ctx({ ignored: [chip.source] }));

        expect(chip.source).toBe("@friday");
        expect(second.title).toBe("call @friday dentist");
        expect(second.date).toBeNull();
    });
});
