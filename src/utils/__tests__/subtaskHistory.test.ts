import { describe, expect, it } from "@jest/globals";
import { subtaskChanges } from "../subtaskHistory";

const s = (title: string, completed = false) => ({ title, completed });

describe("subtaskChanges", () => {
    it("reports a tick and an untick by title", () => {
        expect(subtaskChanges([s("A"), s("B", true)], [s("A", true), s("B")])).toEqual([
            { kind: "ticked", title: "A" },
            { kind: "unticked", title: "B" },
        ]);
    });

    it("reports additions and removals", () => {
        expect(subtaskChanges([s("A"), s("B")], [s("B"), s("C"), s("D")])).toEqual([
            { kind: "added", title: "C" },
            { kind: "added", title: "D" },
            { kind: "removed", title: "A" },
        ]);
    });

    it("reads a title changed in place as a rename", () => {
        expect(subtaskChanges([s("A"), s("Bee")], [s("A"), s("Bee hive")])).toEqual([
            { kind: "renamed", title: "Bee", to: "Bee hive" },
        ]);
    });

    it("tells two subtasks of the same title apart", () => {
        expect(subtaskChanges([s("A"), s("A")], [s("A")])).toEqual([{ kind: "removed", title: "A" }]);
    });

    it("takes a first checklist from nothing, and one stored as JSON text", () => {
        expect(subtaskChanges(null, JSON.stringify([s("A")]))).toEqual([{ kind: "added", title: "A" }]);
    });

    it("says nothing for anything it cannot read", () => {
        expect(subtaskChanges("not json", { a: 1 })).toEqual([]);
    });
});
