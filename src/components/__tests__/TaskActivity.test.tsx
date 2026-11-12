import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import TaskActivity from "../TaskActivity";
import Category from "../../data/category";
import HistoryEntry from "../../data/history";
import Note from "../../data/note";
import Project from "../../data/project";
import { WeeklyTask } from "../../data/task";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("../../utils/dayjs", () => ({
    ...jest.requireActual<object>("../../utils/dayjs"),
    __esModule: true,
    default: () => () => ({
        fromNow: () => "now",
        isoWeekday: (day: number) => ({ format: () => ["", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][day] }),
    }),
}));

const data = {
    noteStore: {
        cached: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        refresh: jest.fn((): Promise<boolean> => Promise.resolve(true)),
        canSync: jest.fn(() => true),
        create: jest.fn(async () => undefined),
        delete: jest.fn(async () => undefined),
    },
    setNotesCount: jest.fn(),
    historyAdapter: {
        list: () => Promise.resolve([
            new HistoryEntry({
                id: "h1",
                event: "updated",
                changes: {
                    category_id: { from: "work", to: "gone" },
                    project_id: { from: null, to: "weekpal" },
                    day_of_week: { from: 0, to: 4 },
                    subtasks: {
                        from: [{ title: "Buy cement", completed: false }, { title: "Mix it", completed: false }],
                        to: [{ title: "Buy cement", completed: true }, { title: "Mix it", completed: false }, { title: "Pour", completed: false }],
                    },
                },
            }),
        ]),
    },
    categories: [new Category({ id: "work", name: "Work", color: "blue" })],
    projects: [new Project({ id: "weekpal", name: "Weekpal", categoryId: null })],
};

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));

beforeEach(() => {
    data.setNotesCount.mockClear();
    data.noteStore.cached = jest.fn(() => Promise.resolve([]));
    data.noteStore.refresh = jest.fn(() => Promise.resolve(true));
    data.noteStore.canSync = jest.fn(() => true);
});

describe("a task's history", () => {
    it("names categories and projects rather than printing their ids", async () => {
        render(<TaskActivity task={new WeeklyTask({ title: "Fix it", weekCode: "2026w01", dayOfWeek: "1" })} />);

        fireEvent.click(screen.getByRole("tab", { name: /task.history/ }));

        expect(await screen.findByText(/Work/)).toBeTruthy();
        expect(screen.getByText(/task.history.removed/)).toBeTruthy();
        expect(screen.getByText(/Weekpal/)).toBeTruthy();
        expect(screen.queryByText(/weekpal|gone/)).toBeNull();
    });

    it("names days rather than printing their numbers", async () => {
        render(<TaskActivity task={new WeeklyTask({ title: "Fix it", weekCode: "2026w01", dayOfWeek: "1" })} />);

        fireEvent.click(screen.getByRole("tab", { name: /task.history/ }));

        expect(await screen.findByText(/main\.this_week → Thursday/)).toBeTruthy();
    });

    it("says what happened to which subtask rather than printing the stored arrays", async () => {
        render(<TaskActivity task={new WeeklyTask({ title: "Fix it", weekCode: "2026w01", dayOfWeek: "1" })} />);

        fireEvent.click(screen.getByRole("tab", { name: /task.history/ }));

        expect((await screen.findByText(/Buy cement/)).textContent).toBe("task.history.subtask.ticked: Buy cement");
        expect(screen.getByText(/Pour/).textContent).toBe("task.history.subtask.added: Pour");
        expect(screen.queryByText(/Mix it|completed|\{/)).toBeNull();
    });

    it("corrects the card's notes count from the notes it reads", async () => {
        data.noteStore.cached = jest.fn(() => Promise.resolve([{ id: "n1" }, { id: "n2" }]));
        const task = new WeeklyTask({ title: "Fix it", weekCode: "2026w01", dayOfWeek: "1" });

        render(<TaskActivity task={task} />);

        await waitFor(() => expect(data.setNotesCount).toHaveBeenCalledWith(task, 2));
    });
});

describe("a task's notes", () => {
    const counted = (notesCount: number) => new WeeklyTask({ title: "Fix it", weekCode: "2026w01", dayOfWeek: "1", notesCount });
    const note = (id: string) => new Note({ id, taskId: "t1", body: `note ${id}` });

    /** A pull that lands when the test says so. */
    const heldPull = () => {
        let land: (outcome: boolean) => void = () => undefined;

        data.noteStore.refresh = jest.fn(() => new Promise<boolean>((resolve) => { land = resolve; }));

        return (outcome: boolean) => act(async () => { land(outcome); });
    };

    it("shows local notes before the pull lands, then updates them", async () => {
        const land = heldPull();
        data.noteStore.cached = jest.fn()
            .mockResolvedValueOnce([note("a")])
            .mockResolvedValue([note("a"), note("b")]) as never;

        render(<TaskActivity task={counted(2)} />);

        expect(await screen.findByText("note a")).toBeTruthy();
        expect(screen.queryByText("note b")).toBeNull();
        expect(screen.queryByTestId("note-skeleton")).toBeNull();

        await land(true);

        expect(await screen.findByText("note b")).toBeTruthy();
    });

    it("keeps local notes, quietly, when the pull fails", async () => {
        const land = heldPull();
        data.noteStore.cached = jest.fn(() => Promise.resolve([note("a")])) as never;

        render(<TaskActivity task={counted(1)} />);
        await screen.findByText("note a");

        await land(false);

        expect(screen.getByText("note a")).toBeTruthy();
        expect(screen.queryByText("task.notes.unavailable")).toBeNull();
    });

    it("shows a skeleton, never \"No notes\", while a counted thread is on its way", async () => {
        const land = heldPull();

        render(<TaskActivity task={counted(5)} />);

        expect(screen.queryByText("task.notes.empty")).toBeNull();
        expect(await screen.findAllByTestId("note-skeleton")).toHaveLength(3);
        expect(screen.queryByText("task.notes.empty")).toBeNull();

        await land(true);
    });

    it("says it failed and leaves the count alone when nothing local and the pull fails", async () => {
        const land = heldPull();
        const task = counted(5);

        render(<TaskActivity task={task} />);
        await screen.findAllByTestId("note-skeleton");

        await land(false);

        expect(await screen.findByText("task.notes.unavailable")).toBeTruthy();
        expect(screen.queryByText("task.notes.empty")).toBeNull();
        expect(screen.queryByTestId("note-skeleton")).toBeNull();
        expect(data.setNotesCount).not.toHaveBeenCalled();
    });

    it("says it failed without a skeleton when offline", async () => {
        data.noteStore.canSync = jest.fn(() => false);
        data.noteStore.refresh = jest.fn(() => Promise.resolve(false));

        render(<TaskActivity task={counted(5)} />);

        expect(await screen.findByText("task.notes.unavailable")).toBeTruthy();
        expect(data.noteStore.canSync).toHaveBeenCalled();
        expect(screen.queryByTestId("note-skeleton")).toBeNull();
    });

    it("zeroes the count when a pull really does find none", async () => {
        const task = counted(5);

        render(<TaskActivity task={task} />);

        await waitFor(() => expect(data.setNotesCount).toHaveBeenCalledWith(task, 0));
        expect(await screen.findByText("task.notes.empty")).toBeTruthy();
    });

    it("says \"No notes\" at once for a count of 0, with no skeleton", async () => {
        const land = heldPull();

        render(<TaskActivity task={counted(0)} />);

        expect(screen.getByText("task.notes.empty")).toBeTruthy();
        await waitFor(() => expect(data.noteStore.refresh).toHaveBeenCalled());
        expect(screen.queryByTestId("note-skeleton")).toBeNull();

        await land(true);
    });

    it("never shows a skeleton with no server to wait for", async () => {
        data.noteStore.canSync = jest.fn(() => false);

        render(<TaskActivity task={counted(5)} />);

        expect(await screen.findByText("task.notes.empty")).toBeTruthy();
        expect(screen.queryByTestId("note-skeleton")).toBeNull();
    });

    it("leaves the card alone until a pull answers, however few notes are local", async () => {
        const land = heldPull();
        data.noteStore.cached = jest.fn()
            .mockResolvedValueOnce([note("a"), note("b")])
            .mockResolvedValue([note("a"), note("b"), note("c"), note("d"), note("e")]) as never;
        const task = counted(5);

        render(<TaskActivity task={task} />);
        await screen.findByText("note a");

        expect(data.setNotesCount).not.toHaveBeenCalled();

        await land(true);
        await screen.findByText("note e");

        // Agrees with what the card already says.
        expect(data.setNotesCount).not.toHaveBeenCalled();
    });

    it("moves the card by the write, not to the local rows, before any pull has answered", async () => {
        // Offline, a thread of 5 with none here. One note written and removed is still 5.
        data.noteStore.canSync = jest.fn(() => false);
        data.noteStore.refresh = jest.fn(() => Promise.resolve(false));
        data.noteStore.cached = jest.fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([note("new")])
            .mockResolvedValue([]) as never;
        data.noteStore.create = jest.fn(async () => undefined);
        const task = counted(5);

        render(<TaskActivity task={task} />);
        await screen.findByText("task.notes.unavailable");

        fireEvent.change(screen.getByRole("textbox", { name: "task.notes.add" }), { target: { value: "new" } });
        fireEvent.click(screen.getByText("task.notes.add"));

        await screen.findByText("note new");
        expect(data.setNotesCount).toHaveBeenLastCalledWith(task, 6);

        fireEvent.click(screen.getByLabelText("task.notes.delete"));

        // Back to 5, though the copy of the task in hand has said 5 all along.
        await waitFor(() => expect(data.setNotesCount).toHaveBeenLastCalledWith(task, 5));
        expect(await screen.findByText("task.notes.unavailable")).toBeTruthy();
        expect(screen.queryByText("task.notes.empty")).toBeNull();
    });

    it("sets the card to the local rows after a write once a pull has answered", async () => {
        data.noteStore.cached = jest.fn()
            .mockResolvedValueOnce([note("a"), note("b")])
            .mockResolvedValueOnce([note("a"), note("b")])
            .mockResolvedValue([note("b")]) as never;
        const task = counted(2);

        render(<TaskActivity task={task} />);
        await screen.findByText("note a");
        await waitFor(() => expect(data.noteStore.cached).toHaveBeenCalledTimes(2));
        await act(async () => { await Promise.resolve(); });

        data.noteStore.refresh = jest.fn(() => Promise.resolve(false));
        fireEvent.click(screen.getAllByLabelText("task.notes.delete")[0]);

        await waitFor(() => expect(data.setNotesCount).toHaveBeenLastCalledWith(task, 1));
        expect(screen.queryByText("note a")).toBeNull();
    });

    it("keeps one task's answers from another when the modal swaps the task", async () => {
        // The modal renders this with no key, and can open a different task over the top.
        const lands: Record<string, (outcome: boolean) => void> = {};
        const rows: Record<string, Note[]> = { t1: [], t2: [] };
        data.noteStore.cached = jest.fn((id: string) => Promise.resolve(rows[id])) as never;
        data.noteStore.refresh = jest.fn((id: string) => new Promise<boolean>((resolve) => { lands[id] = resolve; })) as never;

        const first = new WeeklyTask({ id: "t1", title: "A", weekCode: "2026w01", dayOfWeek: "1", notesCount: 3 });
        const second = new WeeklyTask({ id: "t2", title: "B", weekCode: "2026w01", dayOfWeek: "1", notesCount: 2 });

        const view = render(<TaskActivity task={first} />);
        await waitFor(() => expect(lands.t1).toBeTruthy());
        expect(await screen.findAllByTestId("note-skeleton")).toHaveLength(3);

        view.rerender(<TaskActivity task={second} />);
        await waitFor(() => expect(lands.t2).toBeTruthy());
        expect(await screen.findAllByTestId("note-skeleton")).toHaveLength(2);

        // A's pull lands, a failure and then a success, while B's is out.
        rows.t1 = [new Note({ id: "from-a", taskId: "t1", body: "from A" })];
        await act(async () => { lands.t1(true); });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

        expect(screen.queryByText("from A")).toBeNull();
        expect(screen.getAllByTestId("note-skeleton")).toHaveLength(2);
        expect(data.setNotesCount).not.toHaveBeenCalled();

        rows.t2 = [new Note({ id: "from-b", taskId: "t2", body: "from B" })];
        await act(async () => { lands.t2(true); });

        expect(await screen.findByText("from B")).toBeTruthy();
        expect(data.setNotesCount).toHaveBeenLastCalledWith(second, 1);
    });

    it("does not carry one task's failure or empty answer over to the next", async () => {
        data.noteStore.canSync = jest.fn(() => false);
        data.noteStore.refresh = jest.fn(() => Promise.resolve(false));
        const first = new WeeklyTask({ id: "t1", title: "A", weekCode: "2026w01", dayOfWeek: "1", notesCount: 3 });
        const second = new WeeklyTask({ id: "t2", title: "B", weekCode: "2026w01", dayOfWeek: "1", notesCount: 0 });

        const view = render(<TaskActivity task={first} />);
        await screen.findByText("task.notes.unavailable");

        view.rerender(<TaskActivity task={second} />);

        expect(await screen.findByText("task.notes.empty")).toBeTruthy();
        expect(screen.queryByText("task.notes.unavailable")).toBeNull();
    });

    it("believes the local rows after deleting the last note offline", async () => {
        // The count on the prop is still 1 and the pull cannot answer. Saying the notes failed to
        // load, or leaving the card at 1, would be wrong about a delete made a moment ago.
        data.noteStore.canSync = jest.fn(() => false);
        data.noteStore.refresh = jest.fn(() => Promise.resolve(false));
        data.noteStore.cached = jest.fn()
            .mockResolvedValueOnce([note("a")])
            .mockResolvedValue([]) as never;
        const task = counted(1);

        render(<TaskActivity task={task} />);
        await screen.findByText("note a");

        fireEvent.click(screen.getByLabelText("task.notes.delete"));

        expect(await screen.findByText("task.notes.empty")).toBeTruthy();
        expect(screen.queryByText("task.notes.unavailable")).toBeNull();
        expect(data.setNotesCount).toHaveBeenLastCalledWith(task, 0);
    });
});
