import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import React from "react";
import TaskList from "../TaskList";
import { SomedayTask, WeeklyTask } from "../../data/task";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";
import { fakeCalendar } from "../../test-support/calendar";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@dnd-kit/core", () => ({
    useDroppable: () => ({ setNodeRef: () => { }, isOver: false }),
    useDndContext: () => ({ active: null }),
}));
jest.mock("@dnd-kit/sortable", () => ({
    SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("../DraggableTask", () => ({
    __esModule: true,
    default: ({ task }: { task: { title: string } }) => <li>{task.title}</li>,
}));
jest.mock("../NewTask", () => ({ __esModule: true, default: () => <li>new task</li> }));
jest.mock("../TaskListHeader", () => ({ __esModule: true, default: () => <div>header</div> }));

const now = getDayJs()();

const data = {
    tasks: [] as unknown[],
    allTasks: [] as unknown[],
    events: [] as unknown[],
    categories: [] as unknown[],
    estimatingDay: null,
    startEstimating: jest.fn(),
    stopEstimating: jest.fn(),
    estimateTask: jest.fn(),
    weekLoading: false,
};

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings: DEFAULT_SETTINGS }) }));
jest.mock("../../contexts/CalendarContext", () => ({ useCalendar: () => fakeCalendar(now, DEFAULT_SETTINGS) }));
jest.mock("../../contexts/AccountContext", () => ({ useAccount: () => ({ subscribed: false }) }));
jest.mock("../../contexts/ShortcutsContext", () => ({ useShortcuts: () => ({ activeTaskId: null, setActiveTaskId: jest.fn() }) }));

beforeEach(() => {
    data.tasks = [];
    data.allTasks = [];
    data.weekLoading = false;
});

describe("an empty column", () => {
    it("shows skeletons while the week is on its way", () => {
        data.weekLoading = true;

        render(<TaskList title="Monday" dayOfWeek="1" />);

        expect(screen.getAllByTestId("task-row-skeleton").length).toBeGreaterThan(0);
        // The board announces once, not once per column.
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("shows none when the week is here", () => {
        render(<TaskList title="Monday" dayOfWeek="1" />);

        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
    });
});

describe("a column with rows", () => {
    it("shows its Some day rows and no skeleton", () => {
        data.weekLoading = true;
        data.tasks = [new SomedayTask({ title: "Flip mattress" })];

        render(<TaskList title="Some day" dayOfWeek="someday" />);

        expect(screen.getByText("Flip mattress")).toBeTruthy();
        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
    });

    it("shows a day's rows and no skeleton", () => {
        data.weekLoading = true;
        data.tasks = [new WeeklyTask({ title: "Ship", weekCode: "2026w10", dayOfWeek: "1" })];

        render(<TaskList title="Monday" dayOfWeek="1" />);

        expect(screen.getByText("Ship")).toBeTruthy();
        expect(screen.queryByTestId("task-row-skeleton")).toBeNull();
    });
});
