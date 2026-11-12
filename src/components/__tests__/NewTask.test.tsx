import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import NewTask from "../NewTask";
import { SomedayTask, WeeklyTask } from "../../data/task";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const data = { addTask: jest.fn(), projects: [] as unknown[] };

const settings = { openEditorOnCreate: false };
const modal = { open: jest.fn() };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings }) }));
jest.mock("../../contexts/TaskModalContext", () => ({ useTaskModal: () => modal }));
jest.mock("../../contexts/CalendarContext", () => ({
    useCalendar: () => ({ currentWeek: "2026w43" }),
}));

beforeEach(() => {
    jest.clearAllMocks();
    settings.openEditorOnCreate = false;
});

const open = () => {
    fireEvent.click(screen.getByText("main.add_new_task"));

    return screen.getByPlaceholderText("main.add_new_task");
};

describe("adding a task", () => {
    it("keeps the title when tapping + blurs the input without focusing anything, as iOS does", () => {
        render(<NewTask dayOfWeek="1" />);

        const input = open();
        fireEvent.change(input, { target: { value: "Call the bank" } });
        fireEvent.blur(input, { relatedTarget: null });
        fireEvent.click(screen.getByRole("button", { name: "actions.add_task" }));

        expect(data.addTask).toHaveBeenCalledTimes(1);
        expect((data.addTask.mock.calls[0][0] as { title: string }).title).toBe("Call the bank");
    });

    it("still cancels when focus moves to something outside it", () => {
        render(<><NewTask dayOfWeek="1" /><button>elsewhere</button></>);

        const input = open();
        fireEvent.change(input, { target: { value: "Call the bank" } });
        fireEvent.blur(input, { relatedTarget: screen.getByText("elsewhere") });

        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
        expect(data.addTask).not.toHaveBeenCalled();
    });
});

describe("a title left in the input", () => {
    it("is still there when the input is opened again after a click elsewhere", () => {
        render(<><NewTask dayOfWeek="1" /><button>elsewhere</button></>);

        fireEvent.change(open(), { target: { value: "Call the bank" } });
        fireEvent.mouseDown(screen.getByText("elsewhere"));

        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
        expect(data.addTask).not.toHaveBeenCalled();
        expect((open() as HTMLInputElement).value).toBe("Call the bank");
    });

    it("is still there after focus moved to something outside it", () => {
        render(<><NewTask dayOfWeek="1" /><button>elsewhere</button></>);

        const input = open();
        fireEvent.change(input, { target: { value: "Call the bank" } });
        fireEvent.blur(input, { relatedTarget: screen.getByText("elsewhere") });

        expect((open() as HTMLInputElement).value).toBe("Call the bank");
    });

    it("can be added once the input is open again", () => {
        render(<><NewTask dayOfWeek="1" /><button>elsewhere</button></>);

        fireEvent.change(open(), { target: { value: "Call the bank" } });
        fireEvent.mouseDown(screen.getByText("elsewhere"));
        fireEvent.keyDown(open(), { key: "Enter" });

        expect((data.addTask.mock.calls[0][0] as { title: string }).title).toBe("Call the bank");
    });

    it("is thrown away by Escape", () => {
        render(<NewTask dayOfWeek="1" />);

        const input = open();
        fireEvent.change(input, { target: { value: "Call the bank" } });
        fireEvent.keyDown(input, { key: "Escape" });

        expect((open() as HTMLInputElement).value).toBe("");
    });

    it("is gone once the task is added", () => {
        jest.useFakeTimers();
        render(<NewTask dayOfWeek="1" />);

        const input = open();
        fireEvent.change(input, { target: { value: "Call the bank" } });
        fireEvent.keyDown(input, { key: "Enter" });
        act(() => { jest.runAllTimers(); });
        jest.useRealTimers();

        expect((screen.getByPlaceholderText("main.add_new_task") as HTMLInputElement).value).toBe("");
    });
});

describe("pressing Escape in the input", () => {
    it("cancels the input and goes no further, so a panel around it stays open", () => {
        const onKeyDown = jest.fn();
        render(<div onKeyDown={onKeyDown}><NewTask dayOfWeek="1" /></div>);

        fireEvent.keyDown(open(), { key: "Escape" });

        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
        expect(onKeyDown).not.toHaveBeenCalled();
    });

    it("hands focus back to the add button without arming the input again", () => {
        render(<NewTask dayOfWeek="1" />);

        fireEvent.keyDown(open(), { key: "Escape" });

        expect(document.activeElement).toBe(screen.getByRole("button", { name: "main.add_new_task" }));
        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
    });

    it("lets a second Escape through to the panel around it", () => {
        const onKeyDown = jest.fn();
        render(<div onKeyDown={onKeyDown}><NewTask dayOfWeek="1" /></div>);

        fireEvent.keyDown(open(), { key: "Escape" });
        fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });

        expect(onKeyDown).toHaveBeenCalledTimes(1);
    });

    it("stays cancelled when focus comes back unasked, as when a dialog closes", () => {
        render(<NewTask dayOfWeek="1" />);

        fireEvent.keyDown(open(), { key: "Escape" });

        const button = screen.getByRole("button", { name: "main.add_new_task" });
        fireEvent.blur(button);
        fireEvent.focus(button);

        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
    });

    it("opens again when the button is pressed", () => {
        render(<NewTask dayOfWeek="1" />);

        fireEvent.keyDown(open(), { key: "Escape" });
        fireEvent.click(screen.getByRole("button", { name: "main.add_new_task" }));

        expect(screen.getByPlaceholderText("main.add_new_task")).toBeInTheDocument();
    });

    it("arms on focus again once the user has tabbed away", () => {
        render(<NewTask dayOfWeek="1" />);

        fireEvent.keyDown(open(), { key: "Escape" });

        const button = screen.getByRole("button", { name: "main.add_new_task" });
        fireEvent.keyDown(button, { key: "Tab" });
        fireEvent.blur(button);
        fireEvent.focus(button);

        expect(screen.getByPlaceholderText("main.add_new_task")).toBeInTheDocument();
    });

    it("does not take focus when a tap elsewhere cancels the input", () => {
        render(<><NewTask dayOfWeek="1" /><button>elsewhere</button></>);

        open();
        fireEvent.mouseDown(screen.getByText("elsewhere"));

        expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "main.add_new_task" }));
    });
});

describe("after adding a task", () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    /** Past the delay before the input re-arms. */
    const submit = (title: string) => {
        fireEvent.change(open(), { target: { value: title } });
        fireEvent.keyDown(screen.getByPlaceholderText("main.add_new_task"), { key: "Enter" });
        act(() => {
            jest.advanceTimersByTime(200);
        });
    };

    it("re-arms the input for the next one by default", () => {
        render(<NewTask dayOfWeek="1" />);

        submit("Call the bank");

        expect(data.addTask).toHaveBeenCalledTimes(1);
        expect(modal.open).not.toHaveBeenCalled();
        expect(screen.getByPlaceholderText("main.add_new_task")).toHaveValue("");
    });

    it("opens the editor on the new task instead when asked to, without re-arming", () => {
        settings.openEditorOnCreate = true;
        render(<NewTask dayOfWeek="1" />);

        submit("Call the bank");

        expect(data.addTask).toHaveBeenCalledTimes(1);
        const opened = modal.open.mock.calls[0][0] as WeeklyTask;
        expect(opened).toBe(data.addTask.mock.calls[0][0]);
        expect(opened.title).toBe("Call the bank");
        expect(screen.queryByPlaceholderText("main.add_new_task")).not.toBeInTheDocument();
    });

    it("opens the same editor on a task added to a project's backlog", () => {
        settings.openEditorOnCreate = true;
        render(<NewTask projectId="p1" />);

        submit("Tile the wall");

        const opened = modal.open.mock.calls[0][0] as SomedayTask;
        expect(opened).toBeInstanceOf(SomedayTask);
        expect(opened.projectId).toBe("p1");
    });

    it("leaves the screen to the limit prompt when the add raised one", () => {
        settings.openEditorOnCreate = true;
        data.addTask.mockReturnValueOnce(true);
        render(<NewTask dayOfWeek="1" />);

        submit("Call the bank");

        expect(data.addTask).toHaveBeenCalledTimes(1);
        expect(modal.open).not.toHaveBeenCalled();
    });

    it("does nothing for an empty title", () => {
        settings.openEditorOnCreate = true;
        render(<NewTask dayOfWeek="1" />);

        submit("   ");

        expect(data.addTask).not.toHaveBeenCalled();
        expect(modal.open).not.toHaveBeenCalled();
    });
});
