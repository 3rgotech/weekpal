import React, { useEffect, useRef, useState } from "react";
import { Button, Description, Input, Label, Modal, TextField } from "@heroui/react";
import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { useData } from "../contexts/DataContext";
import { useAccount } from "../contexts/AccountContext";
import Category from "../data/category";
import { CategoryColor } from "../types";
import { COLORS } from "../utils/color";
import { newId } from "../utils/id";
import { useVerticalLayout } from "../utils/layout";
import IconButton from "./IconButton";

interface CategoryModalProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

const COLOR_NAMES = Object.keys(COLORS) as CategoryColor[];

/** One row's worth of edits, held locally until it is saved. */
interface Draft {
    id: string;
    name: string;
    color: CategoryColor;
    /** Tasks in this category one day may hold before the column warns. Null for no limit. */
    dayLimit: number | null;
    /** Never included in a shared week. Free on every plan — a privacy control behind a paywall is not one. */
    isPrivate: boolean;
    /**
     * Event keywords as typed, comma-separated (#36). Null when the board was never told what the
     * server holds — then the field stays untouched and nothing about keywords is sent.
     */
    keywords: string | null;
    /** True for a row added here that has never been saved. */
    isNew: boolean;
}

const toDraft = (category: Category): Draft => ({
    id: category.id,
    name: category.name,
    color: category.color,
    dayLimit: category.dayLimit,
    isPrivate: category.isPrivate,
    keywords: category.eventKeywords === null ? null : category.eventKeywords.join(", "),
    isNew: false,
});

/**
 * The rows after the categories changed underneath an open dialog: a sync, or a row deleted here.
 *
 * Three-way, field by field, against what each row was seeded from. What the user has edited
 * stands, and everything they have not follows the server, so a colour changed here survives a
 * rename arriving from another device and neither is lost when Save writes the whole row. A
 * category that is gone takes its row with it, and rows never saved stay at the bottom.
 */
const mergeDrafts = (held: Draft[], seededFrom: Map<string, Draft>, fresh: Draft[]): Draft[] => {
    const merged = fresh.map((incoming) => {
        const draft = held.find((row) => row.id === incoming.id);
        const base = seededFrom.get(incoming.id);

        if (!draft) {
            return incoming;
        }

        // A new row, just stored by the save loop: it has no seed to compare against.
        if (!base) {
            return { ...draft, isNew: false };
        }

        const keep = <K extends keyof Draft>(field: K): Draft[K] => (
            draft[field] !== base[field] ? draft[field] : incoming[field]
        );

        return {
            ...incoming,
            name: keep("name"),
            color: keep("color"),
            dayLimit: keep("dayLimit"),
            isPrivate: keep("isPrivate"),
            keywords: keep("keywords"),
        };
    });

    const stored = new Set(fresh.map((incoming) => incoming.id));

    return [...merged, ...held.filter((row) => row.isNew && !stored.has(row.id))];
};

/** "standup, 1:1 , gym" → ["standup", "1:1", "gym"]. */
const parseKeywords = (text: string | null): string[] | null =>
    text === null ? null : text.split(",").map((word) => word.trim()).filter((word) => word !== "");

type EditDraft = (id: string, changes: Partial<Draft>) => void;

interface FieldProps {
    draft: Draft;
    onEdit: EditDraft;
}

/*
 * The fields of one row, shared by both layouts. Declared here rather than inside the modal: a
 * component declared in a parent's body is a new one on every render, and the input being typed
 * into would lose focus on each keystroke.
 */

/**
 * The picker is the sixteen colours themselves. A dropdown would name them, and nobody picks a
 * category colour by reading the word "fuchsia". `className` sets the columns: four by four on a
 * wide card, so every row is full and each reads as a band of the wheel — warm, green, blue, then
 * purple to pink — and however many fit across a phone, where `swatchClass` makes them bigger for
 * a thumb. Drawn bigger rather than given a wider invisible target: packed this tight, the targets
 * would overlap.
 */
const ColorField: React.FC<FieldProps & { className: string; swatchClass?: string }> = ({
    draft, onEdit, className, swatchClass = "size-6",
}) => {
    const { t } = useTranslation();

    return (
        <div className={clsx("grid", className)} role="radiogroup" aria-label={t("category.color")}>
            {COLOR_NAMES.map((color) => (
                <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={draft.color === color}
                    aria-label={color}
                    onClick={() => onEdit(draft.id, { color })}
                    className={clsx(
                        "rounded-full flex items-center justify-center cursor-pointer transition",
                        swatchClass,
                        COLORS[color].bg,
                        draft.color === color
                            ? "ring-2 ring-offset-2 ring-wp-accent ring-offset-wp-card"
                            // Full strength: faded, the swatches showed a
                            // pastel palette that no tag is drawn in.
                            : "hover:scale-110",
                    )}
                >
                    {draft.color === color && (
                        <Check size={14} className="text-white" aria-hidden="true" />
                    )}
                </button>
            ))}
        </div>
    );
};

const NameField: React.FC<FieldProps> = ({ draft, onEdit }) => {
    const { t } = useTranslation();

    return (
        <TextField
            aria-label={t("category.name")}
            value={draft.name}
            onChange={(name: string) => onEdit(draft.id, { name })}
            className="flex-1 min-w-0"
        >
            <Input placeholder={t("category.placeholder")} />
        </TextField>
    );
};

/**
 * Disabled rather than hidden without a plan: a control you can see and cannot use says the
 * feature exists, where an absent one says nothing at all. The server refuses a limit from an
 * unpaid account either way.
 */
const DayLimitField: React.FC<FieldProps & { subscribed: boolean }> = ({ draft, onEdit, subscribed }) => {
    const { t } = useTranslation();

    return (
        <TextField
            aria-label={t("category.day_limit")}
            value={draft.dayLimit === null ? "" : `${draft.dayLimit}`}
            onChange={(value: string) => {
                const parsed = parseInt(value, 10);

                onEdit(draft.id, {
                    dayLimit: Number.isInteger(parsed) && parsed > 0
                        ? Math.min(parsed, 50)
                        : null,
                });
            }}
            isDisabled={!subscribed}
            className="w-24 shrink-0"
        >
            <Input
                type="number"
                min={1}
                max={50}
                placeholder={t("category.no_limit")}
                title={subscribed ? undefined : t("category.day_limit_paid")}
            />
        </TextField>
    );
};

/**
 * Free on every plan, unlike the limit beside it. A privacy control behind a paywall is not a
 * privacy control — and this one is the whole reason someone can share a week without reading it
 * through first.
 */
const PrivateField: React.FC<FieldProps> = ({ draft, onEdit }) => {
    const { t } = useTranslation();

    return (
        <input
            type="checkbox"
            checked={draft.isPrivate}
            onChange={(event) => onEdit(draft.id, { isPrivate: event.target.checked })}
            aria-label={`${t("category.private")}: ${draft.name}`}
            title={t("category.private_hint")}
            className="size-4 accent-wp-accent"
        />
    );
};

/**
 * #36, under the name, inside the card: a list of words needs the width, and it has to read as
 * this category's. Labelled in words, because a placeholder alone did not say what the field was
 * for. Hidden for an older copy that never loaded the keywords.
 */
const KeywordsField: React.FC<FieldProps & { className: string }> = ({ draft, onEdit, className }) => {
    const { t } = useTranslation();

    if (draft.keywords === null) {
        return null;
    }

    return (
        <TextField
            value={draft.keywords}
            onChange={(keywords: string) => onEdit(draft.id, { keywords })}
            className={className}
        >
            <Label className="text-xs font-semibold text-wp-fg-secondary">
                {t("category.event_keywords_label")}
            </Label>
            {/* Named after the category as well: six fields all
                called the same thing are one field to a screen reader. */}
            <Input
                aria-label={`${t("category.event_keywords")}: ${draft.name}`}
                placeholder={t("category.event_keywords_placeholder")}
            />
            <Description className="text-xs text-wp-muted">
                {t("category.event_keywords_hint")}
            </Description>
        </TextField>
    );
};

const DeleteButton: React.FC<{ draft: Draft; onRemove: (draft: Draft) => Promise<void> }> = ({ draft, onRemove }) => {
    const { t } = useTranslation();

    return (
        <IconButton
            icon="trash"
            size="sm"
            tooltip={t("category.delete")}
            onClick={() => { void onRemove(draft); }}
            iconClass="text-wp-danger"
        />
    );
};

/** A field's name, drawn above it where the wide layout's column headings have no room. */
const FieldCaption: React.FC<{ text: string; className?: string; children: React.ReactNode }> = ({ text, className, children }) => (
    <div className={clsx("flex flex-col gap-1 min-w-0", className)}>
        <span aria-hidden="true" className="text-xs font-semibold text-wp-fg-secondary">{text}</span>
        {children}
    </div>
);

interface AccordionRowProps extends FieldProps {
    subscribed: boolean;
    isExpanded: boolean;
    onToggle: () => void;
    onRemove: (draft: Draft) => Promise<void>;
    /** The row just added, which can land below the fold of the dialog's scroll. */
    reveal: boolean;
}

/**
 * One category on the vertical layout: a line saying what it holds, opening onto its fields.
 *
 * The wide card's four fixed columns overlap at phone width, and one under the other they make a
 * list too long to compare colours in. The summary is drawn from the draft, so edits to a row
 * still show once it is closed. They are saved by the dialog's Save, as on the wide layout.
 */
const AccordionRow: React.FC<AccordionRowProps> = ({ draft, onEdit, subscribed, isExpanded, onToggle, onRemove, reveal }) => {
    const { t } = useTranslation();
    const name = draft.name.trim();
    const rowRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (reveal) {
            rowRef.current?.scrollIntoView({ block: "nearest" });
        }
    }, [reveal]);

    // A limit only counts with the plan: the save drops it otherwise, so the summary does too.
    const details = [
        subscribed && draft.dayLimit !== null ? t("category.summary_limit", { count: draft.dayLimit }) : null,
        draft.isPrivate ? t("category.private") : null,
        draft.keywords?.trim() || null,
    ].filter((detail) => detail !== null);

    return (
        <div ref={rowRef} className="rounded-xl border border-wp-border bg-wp-card">
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={isExpanded}
                className="flex w-full min-w-0 items-center gap-2.5 p-3 text-left cursor-pointer"
            >
                {isExpanded
                    ? <ChevronDown size={16} className="shrink-0 text-wp-muted" aria-hidden="true" />
                    : <ChevronRight size={16} className="shrink-0 text-wp-muted" aria-hidden="true" />}
                <span className={clsx("size-4 shrink-0 rounded-full", COLORS[draft.color]?.bg ?? "bg-slate-400")} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className={clsx("truncate text-sm font-semibold", name === "" ? "text-wp-muted" : "text-wp-fg")}>
                        {name === "" ? t("category.placeholder") : name}
                    </span>
                    {details.length > 0 && (
                        <span className="truncate text-xs text-wp-muted">{details.join(" · ")}</span>
                    )}
                </span>
            </button>

            {isExpanded && (
                <div className="flex flex-col gap-3 border-t border-wp-border p-3">
                    <FieldCaption text={t("category.name")}>
                        <NameField draft={draft} onEdit={onEdit} />
                    </FieldCaption>

                    <FieldCaption text={t("category.color")}>
                        <ColorField
                            draft={draft}
                            onEdit={onEdit}
                            className="grid-cols-[repeat(auto-fill,minmax(2rem,1fr))] gap-2 justify-items-center py-1"
                            swatchClass="size-8"
                        />
                    </FieldCaption>

                    {/* The hints are written out: the wide layout's `title`s never show on touch. */}
                    <FieldCaption text={t("category.day_limit")}>
                        <DayLimitField draft={draft} onEdit={onEdit} subscribed={subscribed} />
                        {!subscribed && (
                            <p className="text-xs text-wp-muted">{t("category.day_limit_paid")}</p>
                        )}
                    </FieldCaption>

                    <div className="flex flex-col gap-1">
                        <label className="flex items-center gap-2 text-sm text-wp-fg">
                            <PrivateField draft={draft} onEdit={onEdit} />
                            <span aria-hidden="true">{t("category.private")}</span>
                        </label>
                        <p className="text-xs text-wp-muted">{t("category.private_hint")}</p>
                    </div>

                    <KeywordsField draft={draft} onEdit={onEdit} className="gap-1" />

                    <div className="flex items-center justify-end gap-1.5">
                        <DeleteButton draft={draft} onRemove={onRemove} />
                    </div>
                </div>
            )}
        </div>
    );
};

/**
 * Where categories are created, renamed, recoloured and deleted.
 *
 * Until now there was nowhere: `DataContext` only ever listed categories, so a category could be
 * created by the seed or the API and then never touched again from the board.
 *
 * Every row at once rather than a dialog per category. Categories are a short list that is read
 * as a set — the colours have to be told apart from each other — and renaming three of them
 * should not be three trips through a modal.
 *
 * Edits are local until saved. A name is a text field being typed into, and writing every
 * keystroke through the store would queue a sync per character and repaint the board under the
 * cursor.
 *
 * On the vertical layout the rows are an accordion, one open at a time: see `AccordionRow`.
 */
const CategoryModal: React.FC<CategoryModalProps> = ({ isOpen, onOpenChange }) => {
    const { t } = useTranslation();
    const { categories, saveCategory, deleteCategory } = useData();
    const { subscribed } = useAccount();

    const [drafts, setDrafts] = useState<Draft[]>([]);
    const [busy, setBusy] = useState(false);
    const vertical = useVerticalLayout();
    /** The row open on the vertical layout. The wide one shows every row's fields. */
    const [expanded, setExpanded] = useState<string | null>(null);
    const [added, setAdded] = useState<string | null>(null);

    const seededFrom = useRef(new Map<string, Draft>());
    const wasOpen = useRef(false);

    // Re-seeded each time it opens, so a modal closed on half-finished edits does not reopen
    // holding them. A category changed while it is open is merged in instead: it shows up rather
    // than being overwritten by a stale row, without costing the edits in the other rows.
    useEffect(() => {
        if (!isOpen) {
            wasOpen.current = false;

            return;
        }

        const opening = !wasOpen.current;
        const fresh = categories.map(toDraft);
        const previous = seededFrom.current;

        wasOpen.current = true;
        seededFrom.current = new Map(fresh.map((draft) => [draft.id, draft]));
        setDrafts((current) => (opening ? fresh : mergeDrafts(current, previous, fresh)));
    }, [isOpen, categories]);

    // On opening only: a category synced in from elsewhere should not close the row in use.
    useEffect(() => {
        if (isOpen) {
            setExpanded(null);
        }
    }, [isOpen]);

    const edit = (id: string, changes: Partial<Draft>) => {
        setDrafts((current) => current.map(
            (draft) => (draft.id === id ? { ...draft, ...changes } : draft),
        ));
    };

    const add = () => {
        const id = newId();

        setExpanded(id);
        setAdded(id);
        setDrafts((current) => [
            ...current,
            {
                id,
                name: "",
                color: COLOR_NAMES[current.length % COLOR_NAMES.length],
                dayLimit: null,
                isPrivate: false,
                keywords: "",
                isNew: true,
            },
        ]);
    };

    const remove = async (draft: Draft) => {
        // A row that was never saved is only in this component; there is nothing to delete.
        if (draft.isNew) {
            setDrafts((current) => current.filter((held) => held.id !== draft.id));

            return;
        }

        const existing = categories.find((category) => category.id === draft.id);

        if (!existing) {
            return;
        }

        setBusy(true);
        await deleteCategory(existing);
        setBusy(false);
    };

    /**
     * Saves every row that has something to save, then closes.
     *
     * Rows with an empty name are dropped rather than stored: an unnamed category is
     * indistinguishable from every other unnamed one on a board that identifies them by name.
     */
    const save = async () => {
        setBusy(true);

        for (const draft of drafts) {
            const name = draft.name.trim();

            if (name === "") {
                continue;
            }

            const before = categories.find((category) => category.id === draft.id);

            // Without the plan the limit is not editable, so it is not part of what changed —
            // and the server clears it on the way through, which is the same answer.
            const dayLimit = subscribed ? draft.dayLimit : null;

            const eventKeywords = parseKeywords(draft.keywords);

            if (before
                && before.name === name
                && before.color === draft.color
                && before.dayLimit === dayLimit
                && before.isPrivate === draft.isPrivate
                && (eventKeywords === null || (before.eventKeywords ?? []).join("\n") === eventKeywords.join("\n"))) {
                continue;
            }

            await saveCategory(new Category({
                id: draft.id, name, color: draft.color, dayLimit, isPrivate: draft.isPrivate, eventKeywords,
            }));
        }

        setBusy(false);
        onOpenChange(false);
    };

    return (
        <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
            <Modal.Backdrop variant="blur">
                <Modal.Container size="lg" scroll="inside">
                    <Modal.Dialog>
                        <Modal.Header>
                            <Modal.Heading>{t("category.edit_categories")}</Modal.Heading>
                        </Modal.Header>

                        <Modal.Body className="flex flex-col gap-3">
                            {drafts.length > 0 && !vertical && (
                                // Inset by the cards' padding and border, so each heading sits
                                // over the column it names.
                                <div className="flex items-center gap-3 px-[13px] text-xs uppercase tracking-wide text-wp-muted">
                                    <span className="w-40 shrink-0">{t("category.color")}</span>
                                    <span className="flex-1 min-w-0">{t("category.name")}</span>
                                    <span className="w-24 shrink-0">{t("category.day_limit")}</span>
                                    <span className="w-16 shrink-0 text-center">{t("category.private")}</span>
                                    {/* Matches the delete button's width, so the headings sit over
                                        the columns they name. */}
                                    <span className="w-8 shrink-0" aria-hidden="true" />
                                </div>
                            )}

                            {drafts.length === 0 && (
                                <p className="text-sm text-wp-muted">
                                    {t("category.empty")}
                                </p>
                            )}

                            {/* One card per category. The swatches stand four rows tall, so
                                rows that were only spaced apart ran together: the keyword field
                                at the bottom of one read as the top of the next. */}
                            {drafts.map((draft) => (vertical ? (
                                <AccordionRow
                                    key={draft.id}
                                    draft={draft}
                                    subscribed={subscribed}
                                    isExpanded={expanded === draft.id}
                                    onToggle={() => setExpanded(expanded === draft.id ? null : draft.id)}
                                    onEdit={edit}
                                    onRemove={remove}
                                    reveal={added === draft.id}
                                />
                            ) : (
                                <div key={draft.id} className="flex items-start gap-3 rounded-xl border border-wp-border bg-wp-card p-3">
                                    <ColorField draft={draft} onEdit={edit} className="grid-cols-4 gap-1 shrink-0" />

                                    <div className="flex flex-1 min-w-0 flex-col gap-3">
                                    <div className="flex items-start gap-3">
                                    <NameField draft={draft} onEdit={edit} />

                                    <DayLimitField draft={draft} onEdit={edit} subscribed={subscribed} />

                                    <div className="w-16 shrink-0 flex justify-center">
                                        <PrivateField draft={draft} onEdit={edit} />
                                    </div>

                                    <DeleteButton draft={draft} onRemove={remove} />
                                    </div>

                                    <KeywordsField draft={draft} onEdit={edit} className="mr-11 gap-1" />
                                    </div>
                                </div>
                            )))}

                            <div>
                                <Button variant="secondary" size="sm" onPress={add}>
                                    <Plus size={14} />
                                    {t("category.add")}
                                </Button>
                            </div>
                        </Modal.Body>

                        <Modal.Footer className="flex items-center justify-end gap-2">
                            <Button variant="secondary" onPress={() => onOpenChange(false)}>
                                {t("actions.cancel")}
                            </Button>
                            <Button variant="primary" isDisabled={busy} onPress={() => { void save(); }}>
                                {t("actions.save")}
                            </Button>
                        </Modal.Footer>
                    </Modal.Dialog>
                </Modal.Container>
            </Modal.Backdrop>
        </Modal>
    );
};

export default CategoryModal;
