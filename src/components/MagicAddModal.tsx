import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@heroui/react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { useData } from "../contexts/DataContext";
import { useSettings } from "../contexts/SettingsContext";
import { useCalendar } from "../contexts/CalendarContext";
import { useTaskModal } from "../contexts/TaskModalContext";
import Task from "../data/task";
import { DayOfWeek } from "../types";
import { tagStyle } from "../utils/color";
import { getDayJs } from "../utils/dayjs";
import useVisualViewportHeight from "../utils/useVisualViewportHeight";
import { DayTarget, MagicChip, MagicKeywords, normaliseName, parseMagicTask } from "../utils/magicAdd";

interface MagicAddModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

const DIALOG_MARGIN = 16;
const KEYWORDS = ["today", "tomorrow", "next", "someday", "this_week", "next_week", "date", "category"] as const;

/**
 * The language file's words for the parser. A missing key comes back as the key itself, which is
 * not a word anybody typed, so it is dropped.
 */
function keywordsFrom(t: (key: string) => string): MagicKeywords {
    return Object.fromEntries(KEYWORDS.map((name) => {
        const key = `magic.keywords.${name}`;
        const value = t(key);

        return [name, value === key ? "" : value];
    }));
}

/** The `#partial` being typed at the end of the text, if there is one. */
const categoryQuery = (text: string): string | null => {
    const match = /(?:^|\s)#([^#@]*)$/.exec(text);

    return match && match[1].trim().split(/\s+/).length <= 5 ? match[1] : null;
};

/**
 * Add a task by typing one line: "call the dentist friday work".
 *
 * The line is read as you type, and what was read shows as chips under it — a day and a category —
 * so nothing is a surprise at Enter. A chip's cross gives its words back to the title.
 */
const MagicAddModal: React.FC<MagicAddModalProps> = ({ isOpen, onOpenChange }) => {
    const { t } = useTranslation();
    const { addTask, categories } = useData();
    const { settings } = useSettings();
    const { currentWeek } = useCalendar();
    const { open: openTask } = useTaskModal();
    const visualViewportHeight = useVisualViewportHeight();
    const inputRef = useRef<HTMLInputElement>(null);

    const [text, setText] = useState("");
    const [ignored, setIgnored] = useState<string[]>([]);
    const [highlight, setHighlight] = useState(0);

    useEffect(() => {
        if (isOpen) {
            setText("");
            setIgnored([]);
            setHighlight(0);
        }
    }, [isOpen]);

    const locale = settings.language;
    const keywords = useMemo(() => keywordsFrom(t), [t]);
    const dayjs = useMemo(() => getDayJs(), []);

    const parsed = useMemo(() => parseMagicTask(text, {
        today: dayjs().startOf("day"),
        weekStartsOn: settings.weekStartsOn,
        locale,
        categories,
        keywords,
        ignored,
    }), [text, ignored, settings.weekStartsOn, locale, categories, keywords, dayjs]);

    const query = categoryQuery(text);
    const suggestions = useMemo(() => {
        if (query === null) {
            return [];
        }

        const wanted = normaliseName(query);
        const matching = categories.filter((category) => normaliseName(category.name).includes(wanted));
        const starting = matching.filter((category) => normaliseName(category.name).startsWith(wanted));
        const list = [...starting, ...matching.filter((category) => !starting.includes(category))];

        // Nothing left to complete once the name is whole.
        return list.length === 1 && normaliseName(list[0].name) === wanted ? [] : list;
    }, [query, categories]);

    const category = categories.find((candidate) => candidate.id === parsed.categoryId) ?? null;
    const dateChip = parsed.chips.find((chip) => chip.kind === "date");

    const dayLabel = (target: DayTarget): string => {
        if (target.kind === "someday") {
            return t("main.some_day");
        }

        if (target.kind === "nextWeek") {
            return t("magic.next_week");
        }

        if (target.kind === "thisWeek") {
            return t("main.this_week");
        }

        return target.date.locale(locale).format("ddd D MMM");
    };

    const pick = (index: number) => {
        const chosen = suggestions[index];

        if (!chosen) {
            return;
        }

        setText(text.replace(/#[^#@]*$/, `#${chosen.name} `));
        setHighlight(0);
        inputRef.current?.focus();
    };

    const create = () => {
        const title = parsed.title.trim();

        if (!title) {
            return;
        }

        const target = parsed.date;
        const fields = { title, categoryId: parsed.categoryId };
        const task = target?.kind === "someday"
            ? Task.create("someday", fields)
            : Task.create("weekly", {
                ...fields,
                weekCode: target?.kind === "day" || target?.kind === "thisWeek" || target?.kind === "nextWeek" ? target.weekCode : currentWeek,
                dayOfWeek: (target?.kind === "day" ? target.dayOfWeek : "0") as DayOfWeek,
            });

        if (!task) {
            return;
        }

        // Same as the inline row: when the limit dialog is up, the editor would fight it for the screen.
        const limitPrompted = addTask(task);

        onOpenChange(false);

        if (settings.openEditorOnCreate && !limitPrompted) {
            openTask(task);
        }
    };

    const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (suggestions.length > 0) {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;

                setHighlight((highlight + step + suggestions.length) % suggestions.length);

                return;
            }

            if (event.key === "Enter" || event.key === "Tab") {
                event.preventDefault();
                pick(Math.min(highlight, suggestions.length - 1));

                return;
            }
        }

        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            create();
        }
    };

    const dismiss = (chip: MagicChip) => setIgnored((previous) => [...previous, chip.source]);

    return (
        <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
            <Modal.Backdrop>
                <Modal.Container size="md">
                    <Modal.Dialog
                        className="flex flex-col"
                        aria-label={t("magic.title")}
                        style={visualViewportHeight ? { maxHeight: visualViewportHeight - DIALOG_MARGIN } : undefined}
                    >
                        <Modal.Body className="flex flex-col gap-3 overflow-y-auto min-h-0 p-4">
                            <input
                                ref={inputRef}
                                autoFocus
                                type="text"
                                value={text}
                                onChange={(event) => {
                                    setText(event.target.value);
                                    setHighlight(0);
                                }}
                                onKeyDown={onKeyDown}
                                placeholder={t("magic.placeholder")}
                                aria-label={t("magic.title")}
                                autoComplete="off"
                                autoCorrect="off"
                                enterKeyHint="done"
                                // 16px: iOS zooms the page in on any smaller field.
                                className="w-full bg-transparent text-base font-medium text-wp-fg outline-hidden placeholder:text-wp-muted"
                            />

                            {suggestions.length > 0 && (
                                <ul role="listbox" aria-label={t("magic.categories")} className="flex flex-col rounded-lg border border-wp-border overflow-hidden">
                                    {suggestions.map((suggestion, index) => (
                                        <li
                                            key={suggestion.id}
                                            role="option"
                                            aria-selected={index === highlight}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={() => pick(index)}
                                            className={clsx(
                                                "flex items-center gap-2 px-3 py-2 text-sm cursor-pointer",
                                                index === highlight ? "bg-wp-track" : "hover:bg-wp-card-hover",
                                            )}
                                        >
                                            <span className="size-2.5 rounded-full shrink-0" style={{ background: suggestion.hex }} aria-hidden="true" />
                                            {suggestion.name}
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <div className="flex flex-wrap items-center gap-2 min-h-6" data-testid="magic-chips">
                                {dateChip?.kind === "date" ? (
                                    <Chip label={dayLabel(dateChip.target)} onRemove={() => dismiss(dateChip)} removeLabel={t("magic.remove", { label: dayLabel(dateChip.target) })} />
                                ) : (
                                    <Chip muted label={t("magic.default_target")} />
                                )}
                                {category && (
                                    <Chip
                                        label={category.name}
                                        hex={category.hex}
                                        onRemove={() => {
                                            const chip = parsed.chips.find((candidate) => candidate.kind === "category");

                                            if (chip) {
                                                dismiss(chip);
                                            }
                                        }}
                                        removeLabel={t("magic.remove", { label: category.name })}
                                    />
                                )}
                            </div>

                            <p className="text-xs text-wp-muted">{t("magic.hint")}</p>
                        </Modal.Body>
                    </Modal.Dialog>
                </Modal.Container>
            </Modal.Backdrop>
        </Modal>
    );
};

interface ChipProps {
    label: string;
    hex?: string;
    muted?: boolean;
    onRemove?: () => void;
    removeLabel?: string;
}

/** A thing the line was read as. Category chips take the category's tint; the default is muted. */
const Chip: React.FC<ChipProps> = ({ label, hex, muted = false, onRemove, removeLabel }) => (
    <span
        className={clsx(
            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold",
            hex && "wp-tag",
            !hex && (muted ? "bg-wp-track text-wp-muted" : "bg-wp-track text-wp-fg"),
        )}
        style={hex ? tagStyle(hex) : undefined}
    >
        {label}
        {onRemove && (
            <button
                type="button"
                onClick={onRemove}
                aria-label={removeLabel}
                className="inline-flex items-center justify-center rounded-sm opacity-70 hover:opacity-100"
            >
                <X size={12} />
            </button>
        )}
    </span>
);

export default MagicAddModal;
