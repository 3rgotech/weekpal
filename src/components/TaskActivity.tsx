import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Spinner, Tabs, TextArea, TextField } from "@heroui/react";
import { useTranslation } from "react-i18next";
import Task from "../data/task";
import Note from "../data/note";
import HistoryEntry from "../data/history";
import { useData } from "../contexts/DataContext";
import useDayJs, { capitalised } from "../utils/dayjs";
import { subtaskChanges } from "../utils/subtaskHistory";
import IconButton from "./IconButton";
import { Skeleton, SkeletonGroup } from "./Skeleton";

/**
 * The notes thread and the changelog for one task.
 *
 * The two halves behave differently on purpose. Notes are the user's own writing, so they are
 * local-first and queue like any other write — one can be typed offline. History is derived by
 * the server from the writes it has received, so there is nothing to write and nothing worth
 * caching; it simply says so when there is no connection.
 */
const TaskActivity: React.FC<{ task: Task }> = ({ task }) => {
    const { t } = useTranslation();
    const dayjs = useDayJs();
    const { noteStore, historyAdapter, categories, projects, setNotesCount } = useData();

    const [notes, setNotes] = useState<Note[]>([]);
    // Whether a pull has answered for this thread, since when the local rows are the whole of it.
    const notesKnown = useRef(false);
    // What the card says now. Not `task.notesCount`: that is the copy the modal opened with.
    const cardCount = useRef(task.notesCount);
    const [notesPhase, setNotesPhase] = useState<"reading" | "refreshing" | "settled" | "failed">("reading");
    const notesRead = useRef(0);
    const [history, setHistory] = useState<HistoryEntry[] | null>(null);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [historyFailed, setHistoryFailed] = useState(false);

    const [draft, setDraft] = useState("");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingBody, setEditingBody] = useState("");

    const correctCard = (count: number) => {
        if (cardCount.current !== count) {
            cardCount.current = count;
            setNotesCount(task, count);
        }
    };

    /**
     * What is held goes on screen at once, then the pull refreshes it behind that.
     *
     * The card's count is corrected from a pull that answered, never from the local rows before
     * one: those may be 2 of 5, and a count of 5 with nothing local and no answer means the notes
     * are somewhere else, not that there are none.
     *
     * @param delta a note was just written here: how many it added or removed. Until a pull has
     *              answered the card moves by that much, as the local rows do not speak for the
     *              thread; after one, they do.
     */
    const refreshNotes = useCallback(async (delta: number | null = null) => {
        if (!noteStore) {
            return;
        }

        const read = ++notesRead.current;

        if (delta !== null && !notesKnown.current) {
            correctCard(Math.max(0, cardCount.current + delta));
        }

        const local = await noteStore.cached(task.id);

        if (read !== notesRead.current) {
            return;
        }

        setNotes(local);

        if (delta !== null && notesKnown.current) {
            correctCard(local.length);
        }

        if (noteStore.canSync("note")) {
            setNotesPhase("refreshing");
        }

        if (!(await noteStore.refresh(task.id))) {
            if (read === notesRead.current) {
                setNotesPhase("failed");
            }

            return;
        }

        const refreshed = await noteStore.cached(task.id);

        if (read === notesRead.current) {
            notesKnown.current = true;
            setNotes(refreshed);
            setNotesPhase("settled");
            correctCard(refreshed.length);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the task's id is what matters
    }, [noteStore, task.id]);

    useEffect(() => {
        notesKnown.current = false;
        cardCount.current = task.notesCount;
        setNotes([]);
        setNotesPhase("reading");
        void refreshNotes();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the task's id is what matters
    }, [refreshNotes]);

    /** Fetched when the tab is opened rather than with the modal: most task edits never look. */
    const loadHistory = useCallback(async () => {
        if (!historyAdapter || history !== null || loadingHistory) {
            return;
        }

        setLoadingHistory(true);
        setHistoryFailed(false);
        try {
            setHistory(await historyAdapter.list(task.id));
        } catch (error) {
            console.error(`Could not load history for task ${task.id}:`, error);
            setHistoryFailed(true);
        } finally {
            setLoadingHistory(false);
        }
    }, [historyAdapter, history, loadingHistory, task.id]);

    const addNote = async () => {
        const body = draft.trim();
        if (!body || !noteStore) {
            return;
        }

        setDraft("");
        await noteStore.create(new Note({ taskId: task.id, body }));
        await refreshNotes(1);
    };

    const saveEdit = async (note: Note) => {
        const body = editingBody.trim();
        if (!body || !noteStore) {
            return;
        }

        note.body = body;
        setEditingId(null);
        await noteStore.update(note);
        await refreshNotes(0);
    };

    const removeNote = async (note: Note) => {
        if (!noteStore) {
            return;
        }

        await noteStore.delete(note);
        await refreshNotes(-1);
    };

    // Nothing here, and the card says there should be. Until something settles that, "No notes"
    // would be a claim nobody can back.
    const notesExpected = notes.length === 0 && !notesKnown.current && cardCount.current > 0;

    const notesTab = (
        <div className="flex flex-col gap-2.5">
            {notes.length === 0 && !notesExpected && (
                <p className="text-xs text-wp-muted">{t("task.notes.empty")}</p>
            )}

            {notesExpected && notesPhase === "refreshing" && (
                <SkeletonGroup className="flex flex-col gap-2.5">
                    {Array.from({ length: Math.min(cardCount.current, 3) }, (_, index) => (
                        <div
                            key={index}
                            aria-hidden="true"
                            data-testid="note-skeleton"
                            className="flex flex-col gap-2 rounded-lg border border-wp-border bg-wp-card p-3"
                        >
                            <Skeleton className="h-3 w-3/4" />
                            <Skeleton className="h-2.5 w-1/4" />
                        </div>
                    ))}
                </SkeletonGroup>
            )}

            {notesExpected && notesPhase === "failed" && (
                <p className="text-xs text-wp-muted">{t("task.notes.unavailable")}</p>
            )}

            {notes.map((note) => (
                <div
                    key={note.id}
                    className="rounded-lg border border-wp-border bg-wp-card p-3"
                >
                    {editingId === note.id ? (
                        <div className="flex flex-col gap-2">
                            <TextField
                                aria-label={t("task.notes.edit")}
                                value={editingBody}
                                onChange={setEditingBody}
                            >
                                <TextArea rows={2} />
                            </TextField>
                            <div className="flex flex-row gap-2 justify-end">
                                <Button size="sm" variant="secondary" onPress={() => setEditingId(null)}>
                                    {t("actions.cancel")}
                                </Button>
                                <Button size="sm" variant="primary" onPress={() => saveEdit(note)}>
                                    {t("actions.save")}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-row justify-between items-start gap-2">
                                {/* Notes are plain text, rendered as text — `whitespace-pre-wrap`
                                    keeps the line breaks someone typed without interpreting
                                    anything in the body as markup. */}
                                <p className="text-[13px] leading-normal whitespace-pre-wrap break-words text-wp-fg">
                                    {note.body}
                                </p>
                                <div className="flex flex-row gap-1 shrink-0">
                                    <IconButton
                                        icon="edit"
                                        size="xs"
                                        tooltip={t("task.notes.edit")}
                                        onClick={() => {
                                            setEditingId(note.id);
                                            setEditingBody(note.body);
                                        }}
                                    />
                                    <IconButton
                                        icon="trash"
                                        size="xs"
                                        tooltip={t("task.notes.delete")}
                                        onClick={() => {
                                            removeNote(note);
                                        }}
                                    />
                                </div>
                            </div>
                            <p className="mt-1 text-[11px] font-medium text-wp-muted">
                                {note.createdAt ? dayjs(note.createdAt).fromNow() : ""}
                                {note.updatedAt ? ` · ${t("task.notes.edited")}` : ""}
                            </p>
                        </>
                    )}
                </div>
            ))}

            <div className="flex flex-col gap-2">
                <TextField
                    aria-label={t("task.notes.add")}
                    value={draft}
                    onChange={setDraft}
                >
                    <TextArea rows={2} placeholder={t("task.notes.placeholder")} />
                </TextField>
                <div className="flex justify-end">
                    <Button size="sm" variant="primary" isDisabled={draft.trim() === ""} onPress={addNote}>
                        {t("task.notes.add")}
                    </Button>
                </div>
            </div>
        </div>
    );

    /**
     * A recorded value as a person would name it. The changelog stores what the row held, which
     * for a category or a project is an id — readable to the database and to nobody else. One
     * that has since been deleted has no name left to show, and says so.
     */
    const describe = (field: string, value: unknown): string => {
        if (value === null || value === undefined || value === "") {
            return t("task.history.nothing");
        }
        if (field === "day_of_week") {
            // 1 to 7 are ISO weekdays, Monday first; 0 is the undated bucket for the week.
            const day = Number(value);

            if (day === 0) {
                return t("main.this_week");
            }
            if (Number.isInteger(day) && day >= 1 && day <= 7) {
                return capitalised(dayjs().isoWeekday(day).format("dddd"));
            }
        }
        if (field === "category_id" || field === "project_id") {
            const named = field === "category_id" ? categories : projects;

            return named.find((candidate) => candidate.id === value)?.name ?? t("task.history.removed");
        }
        if (typeof value === "object") {
            return JSON.stringify(value);
        }
        return String(value);
    };

    const historyTab = (
        <div className="flex flex-col gap-2.5">
            {loadingHistory && <Spinner size="sm" />}

            {!loadingHistory && historyFailed && (
                <p className="text-xs text-wp-muted">
                    {t("task.history.unavailable")}
                </p>
            )}

            {!loadingHistory && !historyFailed && history?.length === 0 && (
                <p className="text-xs text-wp-muted">{t("task.history.empty")}</p>
            )}

            {!loadingHistory &&
                (history ?? []).map((entry) => (
                    <div key={entry.id} className="flex flex-col gap-1">
                        <div className="flex flex-row justify-between items-baseline gap-2">
                            <span className="text-[13px] font-semibold text-wp-fg">
                                {t(`task.history.event.${entry.event}`)}
                            </span>
                            <span className="text-[11px] font-medium text-wp-muted shrink-0">
                                {entry.createdAt ? dayjs(entry.createdAt).fromNow() : ""}
                            </span>
                        </div>

                        {entry.changedFields().length > 0 && (
                            <ul className="text-xs text-wp-fg-secondary flex flex-col gap-0.5">
                                {entry.changedFields().map((field) => field === "subtasks" ? (
                                    // A checklist is two whole arrays in the changelog. What
                                    // reads is what happened to which subtask.
                                    subtaskChanges(entry.changes?.[field]?.from, entry.changes?.[field]?.to).map((change, index) => (
                                        <li key={`${field}-${index}`} className="break-words">
                                            <span className="font-medium">
                                                {t(`task.history.subtask.${change.kind}`)}
                                            </span>
                                            {": "}
                                            {change.title}
                                            {change.kind === "renamed" && ` → ${change.to}`}
                                        </li>
                                    ))
                                ) : (
                                    <li key={field}>
                                        <span className="font-medium">
                                            {t(`task.history.field.${field}`, { defaultValue: field })}
                                        </span>
                                        {": "}
                                        {describe(field, entry.changes?.[field]?.from)}
                                        {" → "}
                                        {describe(field, entry.changes?.[field]?.to)}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                ))}
        </div>
    );

    return (
        <Tabs
            aria-label={t("task.activity")}
            variant="secondary"
            onSelectionChange={(key) => {
                if (key === "history") {
                    loadHistory();
                }
            }}
        >
            {/* The tab strip and the panels are separate in v3: a `Tabs.Tab` carries only the
                label, and its content lives in the `Tabs.Panel` sharing its id. */}
            <Tabs.List aria-label={t("task.activity")}>
                <Tabs.Tab id="notes">{t("task.notes.title")}</Tabs.Tab>
                <Tabs.Tab id="history">{t("task.history.title")}</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel id="notes" className="mt-0 px-0 pt-2.5 pb-0">{notesTab}</Tabs.Panel>
            <Tabs.Panel id="history" className="mt-0 px-0 pt-2.5 pb-0">{historyTab}</Tabs.Panel>
        </Tabs>
    );
};

export default TaskActivity;
