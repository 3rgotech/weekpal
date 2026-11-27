import { DateContext, DayTarget, resolveDate } from "./dates";
import { Lexicon, MagicKeywords, buildLexicon, normaliseName } from "./lexicon";

export interface MagicCategory {
    id: string;
    name: string;
}

export interface MagicContext extends DateContext {
    locale: string;
    categories: MagicCategory[];
    keywords?: MagicKeywords;
    /** Source texts of chips the user dismissed. They stay in the title and are not parsed again. */
    ignored?: string[];
}

export type MagicChip =
    | { kind: "date"; source: string; target: DayTarget }
    | { kind: "category"; source: string; categoryId: string };

export interface MagicResult {
    title: string;
    date: DayTarget | null;
    categoryId: string | null;
    /** What was read from the text, in the order it was found, each with the words to give back. */
    chips: MagicChip[];
}

/** The most words a date phrase or a category name may span. */
const MAX_WORDS = 5;

interface Word {
    text: string;
    start: number;
    end: number;
}

type Kind = "date" | "category";

/**
 * Reads a task as typed: a title with an optional day and an optional category in it.
 *
 * Explicit tokens (`@day`, `#category`, `date:day`, `cat:category`) are found anywhere. Natural
 * words count only at the very end, so "dinner with Mark" stays a title. Explicit tokens win over
 * natural words, and nothing is read when it would leave the title empty.
 */
export function parseMagicTask(input: string, context: MagicContext): MagicResult {
    const lexicon: Lexicon = buildLexicon(context.locale, context.keywords);
    const ignored = new Set((context.ignored ?? []).map((source) => source.toLowerCase()));
    const names = new Map<string, string>();

    for (const category of context.categories) {
        const key = normaliseName(category.name);

        if (key && !names.has(key)) {
            names.set(key, category.id);
        }
    }

    const resolve = (kind: Kind, phrase: string): { date?: DayTarget; categoryId?: string } | null => {
        if (kind === "date") {
            const date = resolveDate(phrase, lexicon, context);

            return date ? { date } : null;
        }

        const categoryId = names.get(normaliseName(phrase));

        return categoryId ? { categoryId } : null;
    };

    const words: Word[] = [...input.matchAll(/\S+/g)]
        .map((match) => ({ text: match[0], start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));

    const found: Partial<Record<Kind, { chip: MagicChip }>> = {};
    const consumed = new Set<number>();

    // Explicit tokens, anywhere.
    for (let index = 0; index < words.length; index++) {
        const word = words[index];
        let kind: Kind | null = null;
        let prefixLength = 0;

        if (word.text[0] === "@") {
            kind = "date";
            prefixLength = 1;
        } else if (word.text[0] === "#") {
            kind = "category";
            prefixLength = 1;
        } else {
            const keyword = /^([^\s:@#"]+):/.exec(word.text);
            const name = keyword ? normaliseName(keyword[1]) : null;

            if (keyword && name && lexicon.date.has(name)) {
                kind = "date";
                prefixLength = keyword[0].length;
            } else if (keyword && name && lexicon.category.has(name)) {
                kind = "category";
                prefixLength = keyword[0].length;
            }
        }

        if (kind === null || found[kind]) {
            continue;
        }

        const valueStart = word.start + prefixLength;
        const rest = input.slice(valueStart);
        let spanEnd = -1;
        let value: { date?: DayTarget; categoryId?: string } | null = null;

        if (rest.startsWith("\"")) {
            const quoted = /^"([^"]*)"(?=\s|$)/.exec(rest);

            if (quoted) {
                value = resolve(kind, quoted[1]);
                spanEnd = valueStart + quoted[0].length;
            }
        } else {
            // Longest run of words first, so "#deep work" is one category and not "#deep".
            for (let count = Math.min(MAX_WORDS, words.length - index); count >= 1; count--) {
                const end = words[index + count - 1].end;

                value = resolve(kind, input.slice(valueStart, end));

                if (value) {
                    spanEnd = end;
                    break;
                }
            }
        }

        const source = spanEnd > 0 ? input.slice(word.start, spanEnd) : "";

        if (!value || ignored.has(source.toLowerCase())) {
            continue;
        }

        found[kind] = {
            chip: kind === "date"
                ? { kind, source, target: value.date as DayTarget }
                : { kind, source, categoryId: value.categoryId as string },
        };

        for (let next = index; next < words.length && words[next].start < spanEnd; next++) {
            consumed.add(next);
        }
    }

    let rest = words.filter((_, index) => !consumed.has(index));

    // A title made of nothing but tokens is not a task yet: they are left in it, unread.
    if (rest.length === 0) {
        delete found.date;
        delete found.category;
        rest = words;
    }

    // Natural words, only at the end, in either order, one date and one category at most.
    let progress = true;

    while (progress) {
        progress = false;

        for (const kind of ["date", "category"] as const) {
            if (found[kind]) {
                continue;
            }

            for (let count = Math.min(MAX_WORDS, rest.length - 1); count >= 1; count--) {
                const tail = rest.slice(rest.length - count);
                const source = tail.map((word) => word.text).join(" ");
                const value = ignored.has(source.toLowerCase()) ? null : resolve(kind, source);

                if (value) {
                    found[kind] = {
                        chip: kind === "date"
                            ? { kind, source, target: value.date as DayTarget }
                            : { kind, source, categoryId: value.categoryId as string },
                    };
                    rest = rest.slice(0, rest.length - count);
                    progress = true;
                    break;
                }
            }
        }
    }

    const chips = [found.date?.chip, found.category?.chip].filter((chip): chip is MagicChip => !!chip);
    const date = found.date?.chip.kind === "date" ? found.date.chip.target : null;
    const category = found.category?.chip;

    return {
        title: rest.map((word) => word.text).join(" "),
        date,
        categoryId: category?.kind === "category" ? category.categoryId : null,
        chips,
    };
}
