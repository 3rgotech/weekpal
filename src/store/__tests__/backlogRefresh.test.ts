import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import ProjectStore from "../ProjectStore";
import BaseStore from "../BaseStore";
import { SomedayTask } from "../../data/task";
import { IProjectAdapter } from "../../types";
import { isReachable } from "../../utils/connectivity";

jest.mock("../../utils/env", () => ({ getEnvConfig: () => ({ dataSource: "api" }) }));
jest.mock("../../utils/connectivity", () => ({ isReachable: jest.fn(() => true) }));
jest.mock("../../utils/monitoring", () => ({ setOutboxReader: jest.fn() }));

const backlog = jest.fn(async (_projectId: string): Promise<SomedayTask[]> => []);
const adapter = { backlog } as unknown as IProjectAdapter;

const row = (id: string, order = 0) => new SomedayTask({ id, title: id, projectId: "p1", order });

beforeEach(async () => {
    localStorage.clear();
    BaseStore.resetShared();
    (isReachable as jest.Mock).mockReturnValue(true);
    backlog.mockReset();
    backlog.mockImplementation(async () => []);
    await (new ProjectStore(null) as unknown as { db: { somedayTasks: { clear(): Promise<void> } } }).db.somedayTasks.clear();
    BaseStore.resetShared();
});

afterEach(() => {
    BaseStore.resetShared();
});

describe("reading a backlog", () => {
    it("answers from the cache without pulling, in order", async () => {
        const store = new ProjectStore(adapter);
        await store.refreshBacklog("p1");
        backlog.mockClear();

        await (store as unknown as { db: { somedayTasks: { bulkPut(r: SomedayTask[]): Promise<unknown> } } }).db.somedayTasks
            .bulkPut([row("b", 2), row("a", 1)]);

        expect((await store.cachedBacklog("p1")).map((task) => task.id)).toEqual(["a", "b"]);
        expect(backlog).not.toHaveBeenCalled();
    });

    it("still pulls then reads through backlog", async () => {
        backlog.mockImplementation(async () => [row("a")]);

        const rows = await new ProjectStore(adapter).backlog("p1");

        expect(rows.map((task) => task.id)).toEqual(["a"]);
    });

    it("still answers from the cache through backlog when the pull fails", async () => {
        backlog.mockImplementationOnce(async () => [row("a")]);
        const store = new ProjectStore(adapter);
        await store.refreshBacklog("p1");

        const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
        backlog.mockImplementationOnce(async () => { throw new Error("down"); });

        expect((await store.backlog("p1")).map((task) => task.id)).toEqual(["a"]);
        spy.mockRestore();
    });
});

describe("refreshing a backlog", () => {
    it("reports success, and brings the rows down", async () => {
        backlog.mockImplementation(async () => [row("a")]);
        const store = new ProjectStore(adapter);

        await expect(store.refreshBacklog("p1")).resolves.toBe(true);

        expect((await store.cachedBacklog("p1")).map((task) => task.id)).toEqual(["a"]);
    });

    it("reports a failed pull", async () => {
        const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
        backlog.mockImplementationOnce(async () => { throw new Error("down"); });

        await expect(new ProjectStore(adapter).refreshBacklog("p1")).resolves.toBe(false);
        spy.mockRestore();
    });

    it("reports false when unreachable, without asking", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        await expect(new ProjectStore(adapter).refreshBacklog("p1")).resolves.toBe(false);

        expect(backlog).not.toHaveBeenCalled();
    });

    it("reports true with no adapter", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        await expect(new ProjectStore(null).refreshBacklog("p1")).resolves.toBe(true);
    });
});
