import { Subtask } from "../types";

export type SubtaskChange =
    | { kind: "added" | "removed" | "ticked" | "unticked"; title: string }
    | { kind: "renamed"; title: string; to: string };

/** Whatever the changelog recorded, as a list of subtasks. An older row may hold it as JSON text. */
const asSubtasks = (value: unknown): Subtask[] => {
    let list = value;

    if (typeof list === "string") {
        try {
            list = JSON.parse(list);
        } catch {
            return [];
        }
    }

    if (!Array.isArray(list)) {
        return [];
    }

    return list
        .filter((item) => item !== null && typeof item === "object")
        .map((item) => ({ title: `${item.title ?? ""}`, completed: item.completed === true }));
};

/**
 * What happened to a checklist between two recorded states, one line per subtask it touched.
 *
 * The changelog holds the whole array before and after, which is the storage format and not
 * something to read. Subtasks have no ids, so they are matched by title; one whose title changed
 * in place — same position, same length of list — is a rename rather than a removal and an
 * addition.
 */
export function subtaskChanges(from: unknown, to: unknown): SubtaskChange[] {
    const before = asSubtasks(from);
    const after = asSubtasks(to);
    const changes: SubtaskChange[] = [];

    const unmatchedBefore = [...before];
    const unmatchedAfter: Array<{ subtask: Subtask; index: number }> = [];

    after.forEach((subtask, index) => {
        const match = unmatchedBefore.findIndex((candidate) => candidate.title === subtask.title);

        if (match === -1) {
            unmatchedAfter.push({ subtask, index });
            return;
        }

        const [previous] = unmatchedBefore.splice(match, 1);

        if (previous.completed !== subtask.completed) {
            changes.push({ kind: subtask.completed ? "ticked" : "unticked", title: subtask.title });
        }
    });

    for (const { subtask, index } of unmatchedAfter) {
        const previous = before.length === after.length ? before[index] : undefined;
        const renamed = previous !== undefined ? unmatchedBefore.indexOf(previous) : -1;

        if (previous !== undefined && renamed !== -1) {
            unmatchedBefore.splice(renamed, 1);
            changes.push({ kind: "renamed", title: previous.title, to: subtask.title });

            if (previous.completed !== subtask.completed) {
                changes.push({ kind: subtask.completed ? "ticked" : "unticked", title: subtask.title });
            }
        } else {
            changes.push({ kind: "added", title: subtask.title });
        }
    }

    for (const subtask of unmatchedBefore) {
        changes.push({ kind: "removed", title: subtask.title });
    }

    return changes;
}
