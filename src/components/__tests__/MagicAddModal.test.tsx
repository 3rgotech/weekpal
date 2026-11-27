import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import MagicAddModal from "../MagicAddModal";
import Category from "../../data/category";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";

// Thursday 2026-11-26. Only the clock is faked; the parser and the dialog are the real ones.
jest.useFakeTimers({ now: new Date("2026-11-26T10:00:00"), doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string, options?: Record<string, string>) => (options?.label ? `${key}:${options.label}` : key) }),
}));

const addTask = jest.fn(() => false);
const openTask = jest.fn();
const categories = [
    new Category({ id: "work", name: "Work", color: "red" }),
    new Category({ id: "deep", name: "Deep work", color: "green" }),
];
const settings = { ...DEFAULT_SETTINGS, language: "en" as const, openEditorOnCreate: false };

jest.mock("../../contexts/DataContext", () => ({ useData: () => ({ addTask, categories }) }));
jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings }) }));
jest.mock("../../contexts/CalendarContext", () => ({ useCalendar: () => ({ currentWeek: "2026w50" }) }));
jest.mock("../../contexts/TaskModalContext", () => ({ useTaskModal: () => ({ open: openTask }) }));

const field = () => screen.getByRole("textbox");
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const enter = () => fireEvent.keyDown(field(), { key: "Enter" });

const mount = () => {
    const onOpenChange = jest.fn();

    render(<MagicAddModal isOpen onOpenChange={onOpenChange} />);

    return onOpenChange;
};

beforeEach(() => {
    jest.clearAllMocks();
    settings.openEditorOnCreate = false;
    expect(getDayJs()().format("YYYY-MM-DD")).toBe("2026-11-26");
});

describe("the quick add dialog", () => {
    it("creates a task in the displayed week's This week bucket when no day is given", () => {
        const close = mount();

        type("buy milk");
        expect(screen.getByText("magic.default_target")).toBeInTheDocument();
        enter();

        expect(addTask).toHaveBeenCalledTimes(1);
        expect(addTask.mock.calls[0][0]).toMatchObject({ title: "buy milk", weekCode: "2026w50", dayOfWeek: "0", categoryId: null });
        expect(close).toHaveBeenCalledWith(false);
    });

    it("creates the task on the parsed day, with the parsed category", () => {
        mount();

        type("call dentist friday work");
        enter();

        expect(addTask.mock.calls[0][0]).toMatchObject({
            title: "call dentist", weekCode: "2026w48", dayOfWeek: "5", categoryId: "work",
        });
    });

    it("creates a Some day task", () => {
        mount();

        type("learn piano @someday #deep work");
        enter();

        const task = addTask.mock.calls[0][0] as unknown as Record<string, unknown>;

        expect(task).toMatchObject({ title: "learn piano", categoryId: "deep" });
        expect(task.weekCode).toBeUndefined();
    });

    it("shows what it read, and a dismissed chip gives the words back", () => {
        mount();

        type("call dentist friday work");
        expect(screen.getByText("Fri 27 Nov")).toBeInTheDocument();
        expect(screen.getByText("Work")).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText("magic.remove:Fri 27 Nov"));

        expect(screen.queryByText("Fri 27 Nov")).not.toBeInTheDocument();
        expect(screen.getByText("magic.default_target")).toBeInTheDocument();

        enter();

        expect(addTask.mock.calls[0][0]).toMatchObject({ title: "call dentist friday", dayOfWeek: "0", categoryId: "work" });
    });

    it("puts 'next week' in next week's undated bucket", () => {
        mount();

        type("plan trip next week");
        expect(screen.getByText("magic.next_week")).toBeInTheDocument();
        enter();

        expect(addTask.mock.calls[0][0]).toMatchObject({ title: "plan trip", weekCode: "2026w49", dayOfWeek: "0" });
    });

    it("does nothing on Enter without a title", () => {
        mount();

        type("   ");
        enter();

        expect(addTask).not.toHaveBeenCalled();
    });

    it("opens the editor afterwards when the setting says so, unless the limit dialog is up", () => {
        settings.openEditorOnCreate = true;
        mount();

        type("a");
        enter();
        expect(openTask).toHaveBeenCalledTimes(1);

        addTask.mockReturnValueOnce(true as never);
        type("b");
        enter();
        expect(openTask).toHaveBeenCalledTimes(1);
    });

    it("completes a category after #, with the keyboard", () => {
        mount();

        type("write #de");
        expect(screen.getByRole("option", { name: "Deep work" })).toBeInTheDocument();

        fireEvent.keyDown(field(), { key: "Enter" });

        expect((field() as HTMLInputElement).value).toBe("write #Deep work ");
        expect(addTask).not.toHaveBeenCalled();
        expect(screen.getByText("Deep work")).toBeInTheDocument();

        enter();

        expect(addTask.mock.calls[0][0]).toMatchObject({ title: "write", categoryId: "deep" });
    });

    it("completes a category on tap", () => {
        mount();

        type("write #wo");
        fireEvent.click(screen.getByRole("option", { name: "Work" }));

        expect((field() as HTMLInputElement).value).toBe("write #Work ");
    });
});
