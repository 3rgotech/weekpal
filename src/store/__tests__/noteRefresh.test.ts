import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import NoteStore from "../NoteStore";
import BaseStore from "../BaseStore";
import Note from "../../data/note";
import { INoteAdapter } from "../../types";
import { isReachable } from "../../utils/connectivity";

jest.mock("../../utils/env", () => ({ getEnvConfig: () => ({ dataSource: "api" }) }));
jest.mock("../../utils/connectivity", () => ({ isReachable: jest.fn(() => true) }));
jest.mock("../../utils/monitoring", () => ({ setOutboxReader: jest.fn() }));

const list = jest.fn(async (_taskId: string): Promise<Note[]> => []);
const adapter = { list } as unknown as INoteAdapter;

const note = (id: string) => new Note({ id, taskId: "t1", body: id });

beforeEach(async () => {
    localStorage.clear();
    BaseStore.resetShared();
    (isReachable as jest.Mock).mockReturnValue(true);
    list.mockReset();
    list.mockImplementation(async () => []);
    await (new NoteStore(null) as unknown as { db: { taskNotes: { clear(): Promise<void> } } }).db.taskNotes.clear();
    BaseStore.resetShared();
});

afterEach(() => {
    BaseStore.resetShared();
});

describe("reading notes", () => {
    it("answers from the cache without pulling", async () => {
        await expect(new NoteStore(adapter).cached("t1")).resolves.toEqual([]);

        expect(list).not.toHaveBeenCalled();
    });

    it("still pulls then reads through list", async () => {
        list.mockImplementation(async () => [note("a")]);

        const rows = await new NoteStore(adapter).list("t1");

        expect(rows.map((row) => row.id)).toEqual(["a"]);
    });
});

describe("refreshing notes", () => {
    it("reports success, and brings the rows down", async () => {
        list.mockImplementation(async () => [note("a")]);
        const store = new NoteStore(adapter);

        await expect(store.refresh("t1")).resolves.toBe(true);

        expect((await store.cached("t1")).map((row) => row.id)).toEqual(["a"]);
    });

    it("reports a failed pull, and leaves the rows", async () => {
        list.mockImplementationOnce(async () => [note("a")]);
        const store = new NoteStore(adapter);
        await store.refresh("t1");

        const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
        list.mockImplementationOnce(async () => { throw new Error("down"); });

        await expect(store.refresh("t1")).resolves.toBe(false);
        spy.mockRestore();

        expect((await store.cached("t1")).map((row) => row.id)).toEqual(["a"]);
    });

    it("reports false when unreachable, without asking", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        await expect(new NoteStore(adapter).refresh("t1")).resolves.toBe(false);

        expect(list).not.toHaveBeenCalled();
    });

    it("reports true with no adapter, where the local rows are the whole truth", async () => {
        (isReachable as jest.Mock).mockReturnValue(false);

        await expect(new NoteStore(null).refresh("t1")).resolves.toBe(true);
    });
});
