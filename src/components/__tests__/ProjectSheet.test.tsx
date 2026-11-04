import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import ProjectSheet from "../ProjectSheet";
import Project from "../../data/project";
import { SomedayTask } from "../../data/task";
import { TaskModalProvider } from "../../contexts/TaskModalContext";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";
import { weekCodeOf } from "../../utils/week";
import { fakeCalendar } from "../../test-support/calendar";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

// A droppable outside a `DndContext` has nothing to register with.
jest.mock("@dnd-kit/core", () => ({
    useDroppable: () => ({ setNodeRef: () => { }, isOver: false }),
}));
jest.mock("@dnd-kit/sortable", () => ({
    SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("../DraggableTask", () => ({
    __esModule: true,
    default: () => <li>draggable</li>,
}));

const now = getDayJs()();
const settings = { ...DEFAULT_SETTINGS };
const kitchen = new Project({ id: "p1", name: "Kitchen", categoryId: null });
const tile = new SomedayTask({ title: "Tile the wall", projectId: "p1" });

const data = {
    projects: [kitchen],
    backlogs: {} as Record<string, unknown[]>,
    backlogLoading: {} as Record<string, boolean>,
    backlogFailed: {} as Record<string, boolean>,
    backlogUnconfirmed: {} as Record<string, boolean>,
    loadBacklog: jest.fn(async () => undefined),
    categories: [] as unknown[],
    focusedCategory: null as string | null,
    addTask: jest.fn(),
    updateTask: jest.fn(),
    saveProject: jest.fn(async () => undefined),
    deleteProject: jest.fn(async () => undefined),
    completeTask: jest.fn(),
    uncompleteTask: jest.fn(),
    relocateTask: jest.fn(async () => undefined),
    duplicateTask: jest.fn(async () => undefined),
    deleteTask: jest.fn(),
    openEscape: jest.fn(),
    toggleFocusCategory: jest.fn(),
};

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/SettingsContext", () => ({
    useSettings: () => ({ settings, updateSettings: jest.fn() }),
}));
jest.mock("../../contexts/CalendarContext", () => ({
    useCalendar: () => ({ ...fakeCalendar(now, settings), currentWeek: "2026w10" }),
}));
jest.mock("../../contexts/ShortcutsContext", () => ({
    useShortcuts: () => ({ activeTaskId: null, setActiveTaskId: jest.fn() }),
}));
jest.mock("../../utils/layout", () => ({ useVerticalLayout: () => true }));

// Stand-ins for the parts of the editor that are tested on their own.
jest.mock("../TaskActivity", () => ({ __esModule: true, default: () => null }));
jest.mock("../SubtaskEditor", () => ({ __esModule: true, default: () => null }));
jest.mock("../EstimatePicker", () => ({ __esModule: true, default: () => null }));
jest.mock("../ReminderPicker", () => ({ __esModule: true, default: () => null }));
jest.mock("../DescriptionEditor", () => ({ __esModule: true, default: () => null }));

const onOpenChange = jest.fn();

const sheet = (isOpen = true) => render(
    <TaskModalProvider>
        <ProjectSheet isOpen={isOpen} onOpenChange={onOpenChange} />
    </TaskModalProvider>,
);

const expandKitchen = () => fireEvent.click(screen.getByRole("button", { name: /Kitchen/ }));

beforeEach(() => {
    jest.clearAllMocks();
    data.projects = [kitchen];
    data.backlogs = {};
    data.backlogLoading = {};
    data.backlogFailed = {};
    data.backlogUnconfirmed = {};
    data.focusedCategory = null;
});

describe("the projects panel", () => {
    it("draws nothing until it is opened", () => {
        sheet(false);

        expect(screen.queryByText("projects.title")).toBeNull();
    });

    it("says so when there are no projects", () => {
        data.projects = [];
        sheet();

        expect(screen.getByText("projects.empty")).toBeTruthy();
    });

    it("leaves out a project of a category that is not the focused one", () => {
        data.projects = [new Project({ id: "p2", name: "Garden", categoryId: "green" })];
        data.focusedCategory = "work";
        sheet();

        expect(screen.queryByText("Garden")).toBeNull();
        expect(screen.getByText("projects.none_in_focus")).toBeTruthy();
        expect(screen.queryByText("projects.empty")).toBeNull();
    });

    it("loads and lists a backlog when a project is expanded, with touch rows rather than draggable ones", () => {
        data.backlogs = { p1: [tile] };
        sheet();

        expect(screen.queryByText("Tile the wall")).toBeNull();
        expandKitchen();

        expect(data.loadBacklog).toHaveBeenCalledWith("p1");
        expect(screen.getByText("Tile the wall")).toBeTruthy();
        expect(screen.queryByText("draggable")).toBeNull();
        expect(screen.getByRole("button", { name: "actions.edit_task" })).toBeTruthy();
    });

    it("does not repeat the project's name on its backlog rows", () => {
        data.backlogs = { p1: [tile] };
        sheet();
        expandKitchen();

        const row = screen.getByText("Tile the wall").closest("li") as HTMLElement;
        expect(within(row).queryByText("Kitchen")).toBeNull();
    });

    it("adds and edits projects through the project dialog", () => {
        sheet();

        expect(screen.queryByRole("heading", { name: "projects.add" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "projects.add" }));
        expect(screen.getByRole("heading", { name: "projects.add" })).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "projects.edit" }));
        expect(screen.getByRole("heading", { name: "projects.edit" })).toBeTruthy();
    });

    it("closes from its own button", () => {
        sheet();

        fireEvent.click(screen.getByRole("button", { name: "actions.close" }));

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("moves a backlog task into the week through its menu", async () => {
        data.backlogs = { p1: [tile] };
        sheet();
        expandKitchen();

        fireEvent.click(screen.getByText("task.menu.today"));

        await waitFor(() => expect(data.relocateTask).toHaveBeenCalledTimes(1));
        expect(data.relocateTask).toHaveBeenCalledWith(tile, {
            weekCode: weekCodeOf(getDayJs()(), settings.weekStartsOn),
            dayOfWeek: `${getDayJs()().isoWeekday()}`,
        });
    });

    it("is still open once the task editor opened over it has closed", () => {
        data.backlogs = { p1: [tile] };
        sheet();
        expandKitchen();

        fireEvent.click(screen.getByRole("button", { name: "actions.edit_task" }));
        expect(screen.getByRole("heading", { name: "actions.edit_task" })).toBeTruthy();

        // The editor renders after the panel, so its close button comes last.
        const closes = screen.getAllByRole("button", { name: "actions.close" });
        fireEvent.click(closes[closes.length - 1]);

        expect(screen.queryByRole("heading", { name: "actions.edit_task" })).toBeNull();
        expect(screen.getByRole("heading", { name: "projects.title" })).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});

describe("a backlog that has not arrived", () => {
    it("loads and fails the same way as in the drawer, since they share a row", () => {
        data.projects = [new Project({ id: "p1", name: "Kitchen", categoryId: null, backlogCount: 2 })];
        data.backlogLoading = { p1: true };
        sheet();
        expandKitchen();

        expect(screen.getAllByTestId("task-row-skeleton")).toHaveLength(2);
        expect(screen.queryByText("projects.no_tasks")).toBeNull();
    });
});
