import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { act, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { DataProvider, useData } from "../DataContext";
import BaseStore from "../../store/BaseStore";
import TaskStore from "../../store/TaskStore";
import EventStore from "../../store/EventStore";
import Event from "../../data/event";
import { WeeklyTask } from "../../data/task";
import { ITaskAdapter } from "../../types";
import { isReachable } from "../../utils/connectivity";
import Task from "../../data/task";

jest.mock("../../utils/env", () => ({ getEnvConfig: () => ({ dataSource: "api" }) }));
jest.mock("../../utils/connectivity", () => {
    const isReachable = jest.fn(() => true);

    return {
        isReachable,
        subscribeToConnectivity: (listener: (reachable: boolean) => void) => {
            listener(isReachable());
            connectivityListeners.add(listener);

            return () => connectivityListeners.delete(listener);
        },
    };
});
jest.mock("../../utils/tabLeader", () => ({
    ...jest.requireActual<object>("../../utils/tabLeader"),
    subscribeToTabMessages: (listener: (message: { kind: string }) => void) => {
        tabListeners.add(listener);

        return () => tabListeners.delete(listener);
    },
}));
jest.mock("../../utils/calendarFence", () => ({
    ...jest.requireActual<object>("../../utils/calendarFence"),
    subscribeToCalendarChanges: (listener: () => void) => {
        calendarListeners.add(listener);

        return () => calendarListeners.delete(listener);
    },
}));
jest.mock("../../utils/monitoring", () => ({ setOutboxReader: jest.fn() }));
jest.mock("../../utils/resumeWatch", () => ({ watchForReturn: () => () => undefined }));

const connectivityListeners = new Set<(reachable: boolean) => void>();
const tabListeners = new Set<(message: { kind: string }) => void>();
const calendarListeners = new Set<() => void>();

const calendar = { currentWeek: "2026w10", thisWeek: "2026w10", layout: "compressed" };

jest.mock("../CalendarContext", () => ({ useCalendar: () => calendar }));
jest.mock("../SettingsContext", () => ({ useSettings: () => ({ settings: {} }) }));

type WeekReply = { tasks: WeeklyTask[]; events: Event[] };

/** A pull that lands when the test says so, one per week asked for. */
const pending: Record<string, { resolve: (reply: WeekReply) => void; reject: (error: Error) => void }> = {};

const getWeek = jest.fn((week: string) => new Promise<WeekReply>((resolve, reject) => {
    pending[week] = { resolve, reject };
}));

const adapter = {
    getWeek,
    leftovers: jest.fn(async () => ({ tasks: [], since: "" })),
    weekSummary: jest.fn(async () => null),
} as unknown as ITaskAdapter;

const task = (id: string, weekCode: string) => new WeeklyTask({ id, title: id, weekCode, dayOfWeek: "1" });
const event = (id: string, weekCode: string) => new Event({ id, title: id, weekCode, dayOfWeek: "1" });

const Probe: React.FC = () => {
    const { tasks, events, weekLoading, weekUnavailable, reloadBoard } = useData();

    return (
        <div>
            <p data-testid="tasks">{tasks.map((row) => row.id).join(",")}</p>
            <p data-testid="events">{events.map((row) => row.id).join(",")}</p>
            <p data-testid="loading">{String(weekLoading)}</p>
            <p data-testid="unavailable">{String(weekUnavailable)}</p>
            <button onClick={() => { void reloadBoard(); }}>reload</button>
        </div>
    );
};

const board = (taskAdapter: ITaskAdapter | null = adapter) => (
    <DataProvider taskAdapter={taskAdapter}><Probe /></DataProvider>
);

const text = (id: string) => screen.getByTestId(id).textContent;

/** Rows already on this device, written as a past pull would have. */
const seed = async (tasks: WeeklyTask[], events: Event[] = []) => {
    const store = new TaskStore(null);
    const db = (store as unknown as { db: { weeklyTasks: { bulkPut(r: WeeklyTask[]): Promise<unknown> }; events: { bulkPut(r: Event[]): Promise<unknown> } } }).db;

    await db.weeklyTasks.bulkPut(tasks);
    await db.events.bulkPut(events);
};

/** Long enough for anything already landing to have landed. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

/** Holds the first call a store makes for a week, and hands back a stale answer when let go. */
const holdFirst = <T,>(target: object, method: string, week: string, stale: T[]) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const original = (target as Record<string, (...args: unknown[]) => Promise<T[]>>)[method];
    let first = true;

    jest.spyOn(target as never, method as never).mockImplementation(function (this: unknown, asked: string) {
        if (first && asked === week) {
            first = false;

            return held.then(() => stale);
        }

        return original.call(this, asked);
    } as never);

    return () => act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 20)); });
};

const remember = (...weeks: string[]) => localStorage.setItem("tasks-pulled-weeks", JSON.stringify(weeks));

beforeEach(async () => {
    connectivityListeners.clear();
    tabListeners.clear();
    calendarListeners.clear();
    localStorage.clear();
    BaseStore.resetShared();
    jest.clearAllMocks();
    (isReachable as jest.Mock).mockReturnValue(true);
    calendar.currentWeek = "2026w10";
    Object.keys(pending).forEach((week) => delete pending[week]);
    await Promise.all((new TaskStore(null) as unknown as { db: { tables: { clear(): Promise<void> }[] } }).db.tables.map((table) => table.clear()));
    BaseStore.resetShared();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
    BaseStore.resetShared();
    jest.restoreAllMocks();
});

describe("opening a week", () => {
    it("shows a cached week's rows and events before the pull lands, then updates silently", async () => {
        await seed([task("cached", "2026w10")], [event("cached-event", "2026w10")]);
        remember("2026w10");

        render(board());

        await waitFor(() => expect(text("tasks")).toBe("cached"));
        await waitFor(() => expect(text("events")).toBe("cached-event"));
        expect(pending["2026w10"]).toBeTruthy();
        expect(text("loading")).toBe("false");

        await act(async () => {
            pending["2026w10"].resolve({ tasks: [task("fresh", "2026w10")], events: [event("fresh-event", "2026w10")] });
        });

        await waitFor(() => expect(text("tasks")).toBe("fresh"));
        await waitFor(() => expect(text("events")).toBe("fresh-event"));
        expect(text("unavailable")).toBe("false");
    });

    it("keeps a cached week's rows, quietly, when the pull fails", async () => {
        await seed([task("cached", "2026w10")]);
        remember("2026w10");

        render(board());
        await waitFor(() => expect(text("tasks")).toBe("cached"));

        await act(async () => { pending["2026w10"].reject(new Error("down")); });

        await waitFor(() => expect(getWeek).toHaveBeenCalled());
        expect(text("tasks")).toBe("cached");
        expect(text("loading")).toBe("false");
        expect(text("unavailable")).toBe("false");
    });

    it("loads a never-opened week, and stops loading when the pull lands", async () => {
        render(board());

        await waitFor(() => expect(text("loading")).toBe("true"));
        expect(text("unavailable")).toBe("false");

        await act(async () => {
            pending["2026w10"].resolve({ tasks: [task("pulled", "2026w10")], events: [] });
        });

        await waitFor(() => expect(text("tasks")).toBe("pulled"));
        expect(text("loading")).toBe("false");
        expect(text("unavailable")).toBe("false");
    });

    it("gives a never-opened week a notice when the pull fails, which a later success clears", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        await act(async () => { pending["2026w10"].reject(new Error("down")); });

        await waitFor(() => expect(text("unavailable")).toBe("true"));
        expect(text("loading")).toBe("false");

        delete pending["2026w10"];
        await act(async () => { screen.getByText("reload").click(); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [], events: [] }); });

        await waitFor(() => expect(text("unavailable")).toBe("false"));
    });

    it("says a never-opened week is not here when offline, with no skeleton and no request", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        render(board());

        await waitFor(() => expect(text("unavailable")).toBe("true"));
        expect(text("loading")).toBe("false");
        expect(getWeek).not.toHaveBeenCalled();
    });

    it("stays quiet offline when local rows stand in for an unrecorded week", async () => {
        // Cached before the record existed, or fallen off the end of it.
        (isReachable as jest.Mock).mockReturnValue(false);
        await seed([task("cached", "2026w10")]);

        render(board());

        await waitFor(() => expect(text("tasks")).toBe("cached"));
        await waitFor(() => expect(getWeek).not.toHaveBeenCalled());
        expect(text("unavailable")).toBe("false");
    });

    it("shows an offline cached week with no skeleton and no notice", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);
        await seed([task("cached", "2026w10")]);
        remember("2026w10");

        render(board());

        await waitFor(() => expect(text("tasks")).toBe("cached"));
        expect(text("loading")).toBe("false");
        expect(text("unavailable")).toBe("false");
    });

    it("treats a week pulled before with no tasks as empty", async () => {
        remember("2026w10");

        render(board());

        await waitFor(() => expect(getWeek).toHaveBeenCalled());
        expect(text("loading")).toBe("false");
        expect(text("unavailable")).toBe("false");
    });

    it("never loads or gives notice on a board with no adapters", async () => {
        const seen: string[] = [];
        const Watch: React.FC = () => {
            const { weekLoading, weekUnavailable } = useData();
            seen.push(`${weekLoading}/${weekUnavailable}`);

            return null;
        };

        (isReachable as jest.Mock).mockReturnValue(false);
        render(<DataProvider><Watch /><Probe /></DataProvider>);

        await waitFor(() => expect(text("tasks")).toBe(""));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(new Set(seen)).toEqual(new Set(["false/false"]));
    });
});

describe("moving on before a pull lands", () => {
    it("keeps the new week when the old week's pull lands late", async () => {
        await seed([task("a-cached", "2026w10"), task("b-cached", "2026w11")]);
        remember("2026w10", "2026w11");

        const view = render(board());
        await waitFor(() => expect(text("tasks")).toBe("a-cached"));

        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(text("tasks")).toBe("b-cached"));

        await act(async () => {
            pending["2026w10"].resolve({ tasks: [task("a-fresh", "2026w10")], events: [event("a-event", "2026w10")] });
        });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(text("tasks")).toBe("b-cached");
        expect(text("events")).toBe("");

        await act(async () => {
            pending["2026w11"].resolve({ tasks: [task("b-fresh", "2026w11")], events: [event("b-event", "2026w11")] });
        });

        await waitFor(() => expect(text("tasks")).toBe("b-fresh"));
        await waitFor(() => expect(text("events")).toBe("b-event"));
    });

    it("drops the old week's refresh too", async () => {
        await seed([task("a-cached", "2026w10"), task("b-cached", "2026w11")]);
        remember("2026w10", "2026w11");

        const view = render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [task("a-cached", "2026w10")], events: [] }); });
        // On what the first pull writes: the rows are already there from the local read, so they
        // say nothing about whether the pull has finished.
        await waitFor(() => expect(JSON.parse(localStorage.getItem("tasks-pulled-weeks") as string).at(-1)).toBe("2026w10"));
        await settle();
        expect(text("tasks")).toBe("a-cached");

        // The refresh button, on week A, with its pull outstanding as the week changes.
        delete pending["2026w10"];
        await act(async () => { screen.getByText("reload").click(); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(text("tasks")).toBe("b-cached"));

        await act(async () => { pending["2026w10"].resolve({ tasks: [task("a-fresh", "2026w10")], events: [] }); });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(text("tasks")).toBe("b-cached");
    });

    it("does not let a failure from the old week put the notice on the new one", async () => {
        const view = render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(pending["2026w11"]).toBeTruthy());

        await act(async () => { pending["2026w10"].reject(new Error("down")); });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(text("unavailable")).toBe("false");
        expect(text("loading")).toBe("true");
    });
});

describe("the unavailable notice", () => {
    it("still shows when the only local rows are Some day's, which every week has", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);
        await (new TaskStore(null) as unknown as { db: { somedayTasks: { bulkPut(r: SomedayTask[]): Promise<unknown> } } }).db.somedayTasks
            .bulkPut([Task.createFromApiData({ id: "someday", title: "someday", created_at: "2020-01-01T00:00:00Z" }) as SomedayTask]);

        render(board());

        await waitFor(() => expect(text("tasks")).toBe("someday"));
        await waitFor(() => expect(text("unavailable")).toBe("true"));
    });

    it("clears on moving to a week that is on its way", async () => {
        const view = render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].reject(new Error("down")); });
        await waitFor(() => expect(text("unavailable")).toBe("true"));

        calendar.currentWeek = "2026w11";
        view.rerender(board());

        await waitFor(() => expect(pending["2026w11"]).toBeTruthy());
        expect(text("unavailable")).toBe("false");
        expect(text("loading")).toBe("true");
    });

    it("clears after a changed message from another tab", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].reject(new Error("down")); });
        await waitFor(() => expect(text("unavailable")).toBe("true"));

        delete pending["2026w10"];
        act(() => { tabListeners.forEach((listener) => listener({ kind: "changed" })); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [], events: [] }); });

        await waitFor(() => expect(text("unavailable")).toBe("false"));
    });

    it("clears after a calendar change", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].reject(new Error("down")); });
        await waitFor(() => expect(text("unavailable")).toBe("true"));

        delete pending["2026w10"];
        act(() => { calendarListeners.forEach((listener) => listener()); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [], events: [] }); });

        await waitFor(() => expect(text("unavailable")).toBe("false"));
    });

    it("clears by itself when the connection comes back", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);
        render(board());
        await waitFor(() => expect(text("unavailable")).toBe("true"));
        expect(getWeek).not.toHaveBeenCalled();

        (isReachable as jest.Mock).mockReturnValue(true);
        act(() => { connectivityListeners.forEach((listener) => listener(true)); });

        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [task("pulled", "2026w10")], events: [] }); });

        await waitFor(() => expect(text("tasks")).toBe("pulled"));
        expect(text("unavailable")).toBe("false");
    });

    it("does not retry on the spot just because it went up while reachable", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].reject(new Error("down")); });
        await waitFor(() => expect(text("unavailable")).toBe("true"));
        await settle();

        expect(getWeek).toHaveBeenCalledTimes(1);
    });

    it("stops listening once the week is here", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [], events: [] }); });
        await settle();

        expect(connectivityListeners.size).toBe(0);
    });
});

describe("overlapping reads of one week", () => {
    it("does not let the older read's failure speak over the newer read", async () => {
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        const older = pending["2026w10"];

        delete pending["2026w10"];
        await act(async () => { screen.getByText("reload").click(); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        await act(async () => { older.reject(new Error("down")); });
        await settle();

        expect(text("unavailable")).toBe("false");
        expect(text("loading")).toBe("true");

        await act(async () => { pending["2026w10"].resolve({ tasks: [task("fresh", "2026w10")], events: [] }); });

        await waitFor(() => expect(text("tasks")).toBe("fresh"));
        expect(text("loading")).toBe("false");
    });

    it("does not let the older read's rows replace the newer read's", async () => {
        remember("2026w10");
        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        const older = pending["2026w10"];

        // The older read's final local read is what lands late, with rows from before the newer pull.
        const original = TaskStore.prototype.cached;
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let first = true;

        jest.spyOn(TaskStore.prototype, "cached").mockImplementation(async function (this: TaskStore, week: string) {
            if (first) {
                first = false;
                await held;

                return [task("older", week)];
            }

            return original.call(this, week);
        });

        await act(async () => { older.resolve({ tasks: [], events: [] }); });
        await waitFor(() => expect(TaskStore.prototype.cached).toHaveBeenCalled());

        delete pending["2026w10"];
        await act(async () => { screen.getByText("reload").click(); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [task("newer", "2026w10")], events: [] }); });
        await waitFor(() => expect(text("tasks")).toBe("newer"));

        await act(async () => { release(); });
        await settle();

        expect(text("tasks")).toBe("newer");
    });

    it("clears loading when something awaiting reads a week already left", async () => {
        // A refresh awaiting on A while the board moves to B must not take the newest read number
        // from B's own read, which would then be unable to clear B's skeleton.
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });

        jest.spyOn(TaskStore.prototype, "syncPendingChanges").mockImplementation(() => held);

        const view = render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { screen.getByText("reload").click(); });

        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(pending["2026w11"]).toBeTruthy());

        await act(async () => { release(); });
        await waitFor(() => expect(getWeek.mock.calls.filter(([week]) => week === "2026w10").length).toBe(2));

        await act(async () => { pending["2026w11"].resolve({ tasks: [task("b", "2026w11")], events: [] }); });

        await waitFor(() => expect(text("tasks")).toBe("b"));
        expect(text("loading")).toBe("false");
    });
});

describe("a week already left", () => {
    it("drops its local task read landing after the move, with the new week's pull still out", async () => {
        await seed([task("b-cached", "2026w11")]);
        remember("2026w10", "2026w11");
        const release = holdFirst(TaskStore.prototype, "cached", "2026w10", [task("a-stale", "2026w10")]);

        const view = render(board());
        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(text("tasks")).toBe("b-cached"));

        await release();

        expect(text("tasks")).toBe("b-cached");
    });

    it("drops its local events read landing after the move, with the new week's pull still out", async () => {
        await seed([], [event("b-event", "2026w11")]);
        remember("2026w10", "2026w11");
        const release = holdFirst(EventStore.prototype, "list", "2026w10", [event("a-stale", "2026w10")]);

        const view = render(board());
        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(text("events")).toBe("b-event"));

        await release();

        expect(text("events")).toBe("b-event");
    });

    it("drops a calendar change's late answer", async () => {
        await seed([task("a-cached", "2026w10"), task("b-cached", "2026w11")]);
        remember("2026w10", "2026w11");

        const view = render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [task("a-cached", "2026w10")], events: [] }); });
        await waitFor(() => expect(JSON.parse(localStorage.getItem("tasks-pulled-weeks") as string).at(-1)).toBe("2026w10"));
        await settle();

        // Lift the throttle, as the calendar fence does, so the change pulls week A.
        BaseStore.resetThrottle("tasks");
        delete pending["2026w10"];
        act(() => { calendarListeners.forEach((listener) => listener()); });
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        calendar.currentWeek = "2026w11";
        view.rerender(board());
        await waitFor(() => expect(text("tasks")).toBe("b-cached"));

        await act(async () => {
            pending["2026w10"].resolve({ tasks: [task("a-fresh", "2026w10")], events: [event("a-event", "2026w10")] });
        });
        await settle();

        expect(text("tasks")).toBe("b-cached");
        expect(text("events")).toBe("");
    });
});

describe("a late local events read", () => {
    it("does not overwrite the read after the pull", async () => {
        remember("2026w10");
        const release = holdFirst(EventStore.prototype, "list", "2026w10", [event("stale", "2026w10")]);

        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());
        await act(async () => { pending["2026w10"].resolve({ tasks: [], events: [event("fresh", "2026w10")] }); });
        await waitFor(() => expect(text("events")).toBe("fresh"));

        await release();

        expect(text("events")).toBe("fresh");
    });
});

describe("a late local read", () => {
    it("does not overwrite the pull's answer", async () => {
        // A local read held back long enough for the pull to land first.
        let releaseCached: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { releaseCached = resolve; });
        const original = TaskStore.prototype.cached;
        let first = true;

        jest.spyOn(TaskStore.prototype, "cached").mockImplementation(async function (this: TaskStore, week: string) {
            const rows = await original.call(this, week);

            if (first && this.weekState(week) !== "held") {
                first = false;
                await held;

                return [task("stale", week)];
            }

            return rows;
        });

        render(board());
        await waitFor(() => expect(pending["2026w10"]).toBeTruthy());

        await act(async () => { pending["2026w10"].resolve({ tasks: [task("fresh", "2026w10")], events: [] }); });
        await waitFor(() => expect(text("tasks")).toBe("fresh"));

        await act(async () => { releaseCached(); await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(text("tasks")).toBe("fresh");
    });
});
