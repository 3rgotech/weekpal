import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import TaskMenu from "../TaskMenu";
import { WeeklyTask } from "../../data/task";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";
import { fakeCalendar } from "../../test-support/calendar";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const now = getDayJs()();
const settings = { ...DEFAULT_SETTINGS };
const data = { relocateTask: jest.fn(), duplicateTask: jest.fn(), deleteTask: jest.fn() };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/SettingsContext", () => ({
    useSettings: () => ({ settings, updateSettings: jest.fn() }),
}));
jest.mock("../../contexts/CalendarContext", () => ({
    useCalendar: () => fakeCalendar(now, settings),
}));

const task = new WeeklyTask({ title: "Ring the plumber", weekCode: now.format("GGGG[w]WW"), dayOfWeek: "3" });

describe("moving a task to a date of one's choosing", () => {
    const day = now.add(23, "day");
    const field = () => screen.getByLabelText("task.menu.pick_date_label") as HTMLInputElement;

    beforeEach(() => { jest.clearAllMocks(); });

    it("opens a dialog set to tomorrow, and moves nothing yet", () => {
        const onAction = jest.fn();
        render(<TaskMenu task={task} onAction={onAction} />);

        fireEvent.click(screen.getByText("task.menu.pick_date"));

        expect(field().value).toBe(now.add(1, "day").format("YYYY-MM-DD"));
        expect(field().min).toBe(now.format("YYYY-MM-DD"));
        expect(data.relocateTask).not.toHaveBeenCalled();
        expect(onAction).not.toHaveBeenCalled();
    });

    it("moves the task to that day, in that day's week, in one move", async () => {
        const onBeforeAction = jest.fn();
        const onAction = jest.fn();
        render(<TaskMenu task={task} onBeforeAction={onBeforeAction} onAction={onAction} />);

        fireEvent.click(screen.getByText("task.menu.pick_date"));
        fireEvent.change(field(), { target: { value: day.format("YYYY-MM-DD") } });
        await act(async () => { fireEvent.click(screen.getByText("task.menu.pick_date_confirm")); });

        expect(data.relocateTask).toHaveBeenCalledTimes(1);
        expect(data.relocateTask).toHaveBeenCalledWith(task, {
            weekCode: day.format("GGGG[w]WW"),
            dayOfWeek: `${day.isoWeekday()}`,
        });
        expect(onBeforeAction).toHaveBeenCalledTimes(1);
        expect(onAction).toHaveBeenCalledTimes(1);
        expect(screen.queryByLabelText("task.menu.pick_date_label")).not.toBeInTheDocument();
    });

    it("refuses a date gone by, an empty field, and the day the task is already on", () => {
        const here = new WeeklyTask({
            title: "Ring the plumber",
            weekCode: now.add(2, "day").format("GGGG[w]WW"),
            dayOfWeek: `${now.add(2, "day").isoWeekday()}` as "1",
        });
        render(<TaskMenu task={here} />);

        fireEvent.click(screen.getByText("task.menu.pick_date"));
        const confirm = screen.getByText("task.menu.pick_date_confirm") as HTMLButtonElement;

        expect(confirm.disabled).toBe(false);

        fireEvent.change(field(), { target: { value: now.subtract(1, "day").format("YYYY-MM-DD") } });
        expect(confirm.disabled).toBe(true);

        fireEvent.change(field(), { target: { value: "" } });
        expect(confirm.disabled).toBe(true);

        fireEvent.change(field(), { target: { value: now.add(2, "day").format("YYYY-MM-DD") } });
        expect(confirm.disabled).toBe(true);
    });

    it("closes on Cancel without moving anything", () => {
        render(<TaskMenu task={task} />);

        fireEvent.click(screen.getByText("task.menu.pick_date"));
        fireEvent.click(screen.getByText("actions.cancel"));

        expect(screen.queryByLabelText("task.menu.pick_date_label")).not.toBeInTheDocument();
        expect(data.relocateTask).not.toHaveBeenCalled();
    });
});

describe("the task menu's trigger", () => {
    it("says Actions where it is labelled, as in the edit modal", () => {
        render(<TaskMenu task={task} labelled />);

        expect(screen.getByRole("button", { name: "task.menu.actions" })).toBeVisible();
    });

    it("is a bare ⋮ otherwise, named for screen readers", () => {
        render(<TaskMenu task={task} />);

        expect(screen.getByRole("button", { name: "task.menu.open" })).toBeVisible();
        expect(screen.queryByText("task.menu.actions")).not.toBeInTheDocument();
    });
});
