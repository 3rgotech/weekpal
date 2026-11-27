import { describe, expect, it } from "@jest/globals";
import { isBacklogTask } from "../backlog";
import { WeeklyTask, SomedayTask } from "../../data/task";

const projectId = "01930000-0000-7000-8000-0000000000aa";
const base = { id: "01930000-0000-7000-8000-000000000001", title: "T", order: 1, subtasks: [] };

describe("a project's backlog task", () => {
    it("is an unscheduled task held by a project", () => {
        expect(isBacklogTask(new SomedayTask({ ...base, projectId }) as any)).toBe(true);
    });

    it("is not a project task scheduled on a day", () => {
        expect(isBacklogTask(new WeeklyTask({ ...base, weekCode: "2026w37", dayOfWeek: "2", projectId }) as any)).toBe(false);
    });

    it("is not a plain Some day task", () => {
        expect(isBacklogTask(new SomedayTask({ ...base }) as any)).toBe(false);
    });
});
