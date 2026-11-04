import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import MobileTask from "../MobileTask";
import Category from "../../data/category";
import { WeeklyTask } from "../../data/task";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";
import { fakeCalendar } from "../../test-support/calendar";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const now = getDayJs()();
const settings = { ...DEFAULT_SETTINGS };
const work = new Category({ id: "work", name: "Work", color: "sky" });
const data = {
    categories: [work],
    projects: [] as unknown[],
    focusedCategory: null,
    toggleFocusCategory: jest.fn(),
    completeTask: jest.fn(),
    uncompleteTask: jest.fn(),
    relocateTask: jest.fn(),
    duplicateTask: jest.fn(),
    deleteTask: jest.fn(),
    openEscape: jest.fn(),
};
const modal = { open: jest.fn() };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/TaskModalContext", () => ({ useTaskModal: () => modal }));
jest.mock("../../contexts/SettingsContext", () => ({
    useSettings: () => ({ settings, updateSettings: jest.fn() }),
}));
jest.mock("../../contexts/CalendarContext", () => ({
    useCalendar: () => fakeCalendar(now, settings),
}));
jest.mock("../../contexts/ShortcutsContext", () => ({
    useShortcuts: () => ({ activeTaskId: null, setActiveTaskId: jest.fn() }),
}));

const task = new WeeklyTask({
    title: "Ring the plumber",
    weekCode: now.format("GGGG[w]WW"),
    dayOfWeek: "3",
    categoryId: "work",
});

let clock = 1_000_000;

/** A tap on an element, this long after the previous one. */
const tapAfter = (gap: number, element: HTMLElement) => {
    clock += gap;
    fireEvent.click(element);
};

const row = () => {
    render(<ul><MobileTask task={task} /></ul>);

    return screen.getByText("Ring the plumber");
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockImplementation(() => clock);
});

afterEach(() => {
    jest.restoreAllMocks();
});

describe("double-tapping a task", () => {
    it("opens the editor for that task", () => {
        const title = row();

        tapAfter(0, title);
        tapAfter(200, title);

        expect(modal.open).toHaveBeenCalledTimes(1);
        expect(modal.open).toHaveBeenCalledWith(task);
    });

    it("does nothing on a single tap", () => {
        tapAfter(0, row());

        expect(modal.open).not.toHaveBeenCalled();
    });

    it("does not count two taps too far apart", () => {
        const title = row();

        tapAfter(0, title);
        tapAfter(600, title);

        expect(modal.open).not.toHaveBeenCalled();
    });

    it("opens once however many quick taps follow", () => {
        const title = row();

        tapAfter(0, title);
        tapAfter(100, title);
        tapAfter(100, title);

        expect(modal.open).toHaveBeenCalledTimes(1);
    });

    it("leaves the controls in the content to their own action", () => {
        row();
        const tag = screen.getByRole("button", { name: "category.focus" });

        tapAfter(0, tag);
        tapAfter(100, tag);

        expect(data.toggleFocusCategory).toHaveBeenCalledTimes(2);
        expect(modal.open).not.toHaveBeenCalled();
    });

    it("does not treat the row's own buttons as taps on the content", () => {
        const title = row();
        const complete = screen.getByRole("button", { name: "actions.complete_task" });

        tapAfter(0, complete);
        tapAfter(100, complete);
        expect(modal.open).not.toHaveBeenCalled();

        // One tap on the content after them is still only one.
        tapAfter(100, title);
        expect(modal.open).not.toHaveBeenCalled();
    });

    it("tells the browser not to zoom on the gesture", () => {
        const title = row();

        expect(title.closest("li")?.className).toContain("touch-manipulation");
    });
});
