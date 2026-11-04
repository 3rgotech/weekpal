import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import TaskStore from "../TaskStore";
import BaseStore from "../BaseStore";
import { ITaskAdapter } from "../../types";
import { WeeklyTask } from "../../data/task";
import { isReachable } from "../../utils/connectivity";

jest.mock("../../utils/env", () => ({ getEnvConfig: () => ({ dataSource: "api" }) }));
jest.mock("../../utils/connectivity", () => ({ isReachable: jest.fn(() => true) }));
jest.mock("../../utils/monitoring", () => ({ setOutboxReader: jest.fn() }));

const getWeek = jest.fn(async (_weekCode: string) => ({ tasks: [], events: [] }));
const adapter = { getWeek } as unknown as ITaskAdapter;

beforeEach(() => {
    localStorage.clear();
    BaseStore.resetShared();
    getWeek.mockClear();
});

afterEach(() => {
    BaseStore.resetShared();
});

describe("the week pull throttle", () => {
    it("answers the same week from the cache within five minutes", async () => {
        const store = new TaskStore(adapter);

        await store.list("2026w43");
        await store.list("2026w43");

        expect(getWeek).toHaveBeenCalledTimes(1);
    });

    it("still pulls a different week, which the last pull said nothing about", async () => {
        // Tasks put in next week on another device never reached a phone that had just pulled
        // this week: the throttle answered for the table, not for the week asked about.
        const store = new TaskStore(adapter);

        await store.list("2026w43");
        await store.list("2026w44");

        expect(getWeek.mock.calls.map(([week]) => week)).toEqual(["2026w43", "2026w44"]);
    });
});

describe("reading a week without going anywhere", () => {
    it("answers from the cache and never pulls", async () => {
        const store = new TaskStore(adapter);

        await expect(store.cached("2026w43")).resolves.toEqual([]);

        expect(getWeek).not.toHaveBeenCalled();
    });

    it("holds what list holds", async () => {
        getWeek.mockImplementationOnce(async () => ({
            tasks: [new WeeklyTask({ id: "t1", title: "Ship", weekCode: "2026w43", dayOfWeek: "1" })],
            events: [],
        }) as never);
        const store = new TaskStore(adapter);

        const listed = await store.list("2026w43");
        const cached = await store.cached("2026w43");

        expect(cached.map((task) => task.id)).toEqual(listed.map((task) => task.id));
        expect(cached.map((task) => task.id)).toEqual(["t1"]);
    });
});

describe("whether a week's empty columns can be believed", () => {
    afterEach(() => {
        (isReachable as jest.Mock).mockReturnValue(true);
    });

    it("has nothing to wait for without an adapter, reachable or not", () => {
        const store = new TaskStore(null);

        expect(store.weekState("2026w43")).toBe("held");

        (isReachable as jest.Mock).mockReturnValue(false);

        expect(store.weekState("2026w43")).toBe("held");
    });

    it("is fetching when never pulled and a pull can be made", () => {
        expect(new TaskStore(adapter).weekState("2026w43")).toBe("fetching");
    });

    it("is unavailable when never pulled and none can be", () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        expect(new TaskStore(adapter).weekState("2026w43")).toBe("unavailable");
    });

    it("is held once a pull has answered, including after moving to another week", async () => {
        const store = new TaskStore(adapter);

        await store.list("2026w43");
        await store.list("2026w44");

        expect(store.weekState("2026w43")).toBe("held");
        expect(store.weekState("2026w44")).toBe("held");
        expect(store.weekState("2026w45")).toBe("fetching");
    });

    it("stays held offline for a week pulled before", async () => {
        const store = new TaskStore(adapter);

        await store.list("2026w43");
        (isReachable as jest.Mock).mockReturnValue(false);

        expect(store.weekState("2026w43")).toBe("held");
    });

    it("is not held on the strength of a pull that failed", async () => {
        getWeek.mockImplementationOnce(async () => { throw new Error("down"); });
        const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const store = new TaskStore(adapter);

        await store.list("2026w43");

        expect(store.weekState("2026w43")).toBe("fetching");
        spy.mockRestore();
    });

    it("is held once the server has refused the week, since retrying will not change that", async () => {
        getWeek.mockImplementationOnce(async () => { throw Object.assign(new Error("gone"), { status: 403 }); });
        const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const store = new TaskStore(adapter);

        await store.list("2026w43");

        expect(store.weekState("2026w43")).toBe("held");
        expect(store.weekState("2026w44")).toBe("fetching");
        spy.mockRestore();
    });

    it("counts the throttle's own week, which a browser from before the record still answers from", () => {
        // Within the throttle `list` does not pull, so nothing would ever write the record, and the
        // board would call a week it holds unavailable.
        localStorage.setItem("tasks-last-sync-week", "2026w43");

        expect(new TaskStore(adapter).weekState("2026w43")).toBe("held");
    });

    it("keeps about two years of weeks, dropping the oldest", async () => {
        localStorage.setItem("tasks-pulled-weeks", JSON.stringify(Array.from({ length: 104 }, (_, index) => `w${index}`)));
        const store = new TaskStore(adapter);

        await store.list("2026w43");

        const kept = JSON.parse(localStorage.getItem("tasks-pulled-weeks") as string);

        expect(kept).toHaveLength(104);
        expect(kept).not.toContain("w0");
        expect(kept[103]).toBe("2026w43");
    });

    it("treats an unreadable record as no record", () => {
        localStorage.setItem("tasks-pulled-weeks", "not json");

        expect(new TaskStore(adapter).weekState("2026w43")).toBe("fetching");
    });
});
