import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import ProjectDrawer from "../ProjectDrawer";
import Project from "../../data/project";
import { SomedayTask } from "../../data/task";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

// The board's drag context is not what this file is about, and `useSortable` needs one.
jest.mock("../DraggableTask", () => ({
    __esModule: true,
    default: ({ task }: { task: { title: string } }) => <li>{task.title}</li>,
}));

// A droppable outside a `DndContext` has nothing to register with.
jest.mock("@dnd-kit/core", () => ({
    useDroppable: () => ({ setNodeRef: () => { }, isOver: false }),
}));
jest.mock("@dnd-kit/sortable", () => ({
    SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const work = new Project({ id: "p1", name: "Kitchen", categoryId: null });

const data = {
    projects: [work],
    backlogs: {} as Record<string, unknown[]>,
    backlogLoading: {} as Record<string, boolean>,
    backlogFailed: {} as Record<string, boolean>,
    backlogUnconfirmed: {} as Record<string, boolean>,
    loadBacklog: jest.fn(async (_projectId: string) => undefined),
    categories: [] as unknown[],
    focusedCategory: null as string | null,
    addTask: jest.fn(),
    saveProject: jest.fn(async () => undefined),
    deleteProject: jest.fn(async () => undefined),
};

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));

// The drawer's open state lives in the shortcuts context, whose module graph reaches the API
// adapters — which jsdom cannot load. The state itself is what matters here.
let projectsOpen = false;
jest.mock("../../contexts/ShortcutsContext", () => ({
    useShortcuts: () => ({
        projectsOpen,
        setProjectsOpen: (open: boolean) => { projectsOpen = open; },
    }),
}));
jest.mock("../../contexts/CalendarContext", () => ({ useCalendar: () => ({ currentWeek: "2026w10" }) }));
// `NewTask` reads both; neither is what this file is about.
jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings: { openEditorOnCreate: false } }) }));
jest.mock("../../contexts/TaskModalContext", () => ({ useTaskModal: () => ({ open: jest.fn() }) }));

const openDrawer = () => {
    const view = render(<ProjectDrawer />);
    fireEvent.click(screen.getByLabelText("projects.show"));
    view.rerender(<ProjectDrawer />);
};

beforeEach(() => {
    jest.clearAllMocks();
    projectsOpen = false;
    data.projects = [work];
    data.backlogs = {};
    data.backlogLoading = {};
    data.backlogFailed = {};
    data.backlogUnconfirmed = {};
    data.focusedCategory = null;
});

describe("the count beside a project", () => {
    const count = () => screen.queryByTitle("projects.waiting");

    it("shows how many tasks the list arrived with, before its backlog is opened", () => {
        data.projects = [new Project({ id: "p1", name: "Kitchen", categoryId: null, backlogCount: 4 })];

        openDrawer();

        expect(count()?.textContent).toBe("4");
        expect(data.loadBacklog).not.toHaveBeenCalled();
    });

    it("follows the loaded backlog once there is one, leaving finished tasks out", () => {
        // The loaded list moves with every drag in and out; the listing's number does not.
        data.projects = [new Project({ id: "p1", name: "Kitchen", categoryId: null, backlogCount: 4 })];
        data.backlogs = {
            p1: [
                new SomedayTask({ id: "t1", title: "Regrout the tiles", projectId: "p1" }),
                new SomedayTask({ id: "t2", title: "Paint", projectId: "p1", completedAt: "2026-03-02T10:00:00Z" }),
            ],
        };

        openDrawer();

        expect(count()?.textContent).toBe("1");
    });

    it("says nothing when nothing has counted the list", () => {
        openDrawer();

        expect(count()).toBeNull();
    });
});

describe("the projects drawer", () => {
    it("loads a backlog when its project is opened", () => {
        openDrawer();
        fireEvent.click(screen.getByText("Kitchen"));

        expect(data.loadBacklog).toHaveBeenCalledWith("p1");
    });

    it("lists the tasks waiting in a project", () => {
        data.backlogs = { p1: [new SomedayTask({ id: "t1", title: "Regrout the tiles", projectId: "p1" })] };

        openDrawer();
        fireEvent.click(screen.getByText("Kitchen"));

        expect(screen.getByText("Regrout the tiles")).toBeInTheDocument();
    });

    it("creates a task straight into the backlog", () => {
        // The drawer had no way to add a task at all: a project could only be filled by
        // dragging one out of the week.
        openDrawer();
        fireEvent.click(screen.getByText("Kitchen"));
        fireEvent.click(screen.getByText("main.add_new_task"));

        const input = screen.getByRole("textbox");
        fireEvent.change(input, { target: { value: "Order the worktop" } });
        fireEvent.keyDown(input, { key: "Enter" });

        expect(data.addTask).toHaveBeenCalledWith(expect.objectContaining({
            title: "Order the worktop",
            projectId: "p1",
        }));
    });

    it("edits a project in a dialog rather than under its task list", () => {
        openDrawer();
        fireEvent.click(screen.getByLabelText("projects.edit"));

        expect(screen.getByText("projects.name")).toBeInTheDocument();
        expect(screen.getByText("projects.category")).toBeInTheDocument();
    });

    it("keeps a project out of the drawer while another category has focus", () => {
        data.projects = [new Project({ id: "p2", name: "Garden", categoryId: "home" })];
        data.focusedCategory = "work";

        openDrawer();

        expect(screen.queryByText("Garden")).not.toBeInTheDocument();
    });
});

describe("the drawer when it is shut", () => {
    it("says what it is, rather than being an unlabelled chevron", () => {
        render(<ProjectDrawer />);

        expect(screen.getByText("projects.title")).toBeInTheDocument();
    });
});

describe("a backlog that has not arrived", () => {
    const counted = (backlogCount: number) => new Project({ id: "p1", name: "Kitchen", categoryId: null, backlogCount });
    const expand = () => {
        openDrawer();
        fireEvent.click(screen.getByText("Kitchen"));
    };

    it("shows as many skeletons as the count says, up to three, beside the count", () => {
        data.projects = [counted(5)];
        data.backlogLoading = { p1: true };

        expand();

        expect(screen.getAllByTestId("task-row-skeleton")).toHaveLength(3);
        expect(screen.queryByText("projects.no_tasks")).toBeNull();
        expect(screen.getByRole("status").textContent).toBe("misc.loading");
    });

    it("shows fewer skeletons for a shorter count", () => {
        data.projects = [counted(2)];
        data.backlogLoading = { p1: true };

        expand();

        expect(screen.getAllByTestId("task-row-skeleton")).toHaveLength(2);
    });

    it("says it failed with a retry, and the badge keeps the count", () => {
        data.projects = [counted(5)];
        data.backlogFailed = { p1: true };

        expand();

        expect(screen.getByText("projects.backlog_failed")).toBeTruthy();
        expect(screen.queryByText("projects.no_tasks")).toBeNull();
        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
        expect(screen.getByTitle("projects.waiting").textContent).toBe("5");

        (data.loadBacklog as jest.Mock).mockClear();
        fireEvent.click(screen.getByText("actions.retry"));

        expect(data.loadBacklog).toHaveBeenCalledWith("p1");
    });

    it("draws neither while the local read is still out, so nothing flashes", () => {
        data.projects = [counted(5)];

        expand();

        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
        expect(screen.queryByText("projects.no_tasks")).toBeNull();
        expect(screen.queryByText("projects.backlog_failed")).toBeNull();
    });

    it("says nothing is waiting at once for a count of 0, even when the pull failed", () => {
        data.projects = [counted(0)];
        data.backlogFailed = { p1: true };

        expand();

        expect(screen.getByText("projects.no_tasks")).toBeTruthy();
        expect(screen.queryByText("projects.backlog_failed")).toBeNull();
    });

    it("keeps the project's count while the rows held are unconfirmed", () => {
        data.projects = [counted(5)];
        data.backlogs = { p1: [new SomedayTask({ id: "t1", title: "Regrout the tiles", projectId: "p1" })] };
        data.backlogUnconfirmed = { p1: true };

        expand();

        expect(screen.getByText("Regrout the tiles")).toBeTruthy();
        expect(screen.getByTitle("projects.waiting").textContent).toBe("5");
    });

    it("counts the list once a pull has confirmed it", () => {
        data.projects = [counted(5)];
        data.backlogs = { p1: [new SomedayTask({ id: "t1", title: "Regrout the tiles", projectId: "p1" })] };
        data.backlogUnconfirmed = { p1: false };

        expand();

        expect(screen.getByTitle("projects.waiting").textContent).toBe("1");
    });

    it("keeps the failure line and Retry beside a task added since", () => {
        data.projects = [counted(5)];
        data.backlogs = { p1: [new SomedayTask({ id: "t1", title: "Added offline", projectId: "p1" })] };
        data.backlogFailed = { p1: true };
        data.backlogUnconfirmed = { p1: true };

        expand();

        expect(screen.getByText("Added offline")).toBeTruthy();
        expect(screen.getByText("projects.backlog_failed")).toBeTruthy();
        expect(screen.getByText("actions.retry")).toBeTruthy();
    });

    it("does not say nothing is waiting while the failure stands, even with the list emptied", () => {
        data.projects = [counted(5)];
        data.backlogs = { p1: [] };
        data.backlogFailed = { p1: true };
        data.backlogUnconfirmed = { p1: true };

        expand();

        expect(screen.queryByText("projects.no_tasks")).toBeNull();
        expect(screen.getByText("projects.backlog_failed")).toBeTruthy();
    });

    it("shows rows rather than a skeleton once any are held", () => {
        data.projects = [counted(5)];
        data.backlogLoading = { p1: true };
        data.backlogs = { p1: [new SomedayTask({ id: "t1", title: "Regrout the tiles", projectId: "p1" })] };

        expand();

        expect(screen.getByText("Regrout the tiles")).toBeTruthy();
        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
    });
});
