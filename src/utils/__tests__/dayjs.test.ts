import { afterEach, describe, expect, it } from "@jest/globals";
import { getDayJs, weekCodeToDate, capitalised } from "../dayjs";

describe("getDayJs", () => {
    afterEach(() => {
        getDayJs("en");
    });

    it("keeps the board's language when called without one", () => {
        const french = getDayJs("fr");

        // What a week change does: name the week's Monday, with no language in hand.
        weekCodeToDate("2026w43");
        getDayJs();

        expect(french().isoWeekday(1).format("dd")).toBe("lu");
    });
});

describe("French dates", () => {
    it("names months and days in lowercase, as French writes them inside a line", () => {
        const french = getDayJs("fr");

        expect(french("2026-10-26").format("dddd D MMMM YYYY")).toBe("lundi 26 octobre 2026");
        expect(french("2026-10-26").format("ddd D MMM")).toBe("lun. 26 oct.");
    });

    it("capitalises a name that opens a heading, and leaves the rest alone", () => {
        expect(capitalised("lundi")).toBe("Lundi");
        expect(capitalised("lun. 26 oct.")).toBe("Lun. 26 oct.");
        expect(capitalised("26 octobre 2026")).toBe("26 octobre 2026");
        expect(capitalised("")).toBe("");
    });
});

describe("the locale's long date", () => {
    it("is written out rather than printed as its format code", () => {
        // The changelog showed "LL" beside every release.
        expect(getDayJs("fr")("2026-10-28").format("LL")).toBe("28 octobre 2026");
        expect(getDayJs("en")("2026-10-28").format("LL")).toBe("October 28, 2026");
    });
});
