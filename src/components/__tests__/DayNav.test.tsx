import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import React from "react";
import DayNav from "../DayNav";
import Task, { SomedayTask, WeeklyTask } from "../../data/task";
import { DayOfWeek } from "../../types";
import { DEFAULT_SETTINGS } from "../../utils/settings";
import { getDayJs } from "../../utils/dayjs";
import { fakeCalendar } from "../../test-support/calendar";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key: string, options?: { day?: string; count?: number }) => (
            options?.count !== undefined ? `${key}:${options.day}:${options.count}` : key
        ),
    }),
}));

const now = getDayJs()();
const settings = { ...DEFAULT_SETTINGS };
const data = { tasks: [] as Task[], allTasks: [] as Task[] };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/SettingsContext", () => ({
    useSettings: () => ({ settings, updateSettings: jest.fn() }),
}));
jest.mock("../../contexts/CalendarContext", () => ({
    useCalendar: () => fakeCalendar(now, settings),
}));

const weekly = (day: string, extra: Record<string, unknown> = {}) =>
    new WeeklyTask({ title: "Task", weekCode: now.format("GGGG[w]WW"), dayOfWeek: day, ...extra });

const many = (count: number, day: string) => Array.from({ length: count }, () => weekly(day));

const nav = (visibleDay: DayOfWeek = "3") => render(<DayNav visibleDay={visibleDay} onSelect={() => { }} />);

/** The pill whose accessible name carries this many open tasks. */
const pill = (count: number) => screen.getByRole("button", { name: new RegExp(`main\\.day_open_tasks:.*:${count}$`) });

/** The badge rather than the date beside it, which can be the same digit. */
const badge = (button: HTMLElement) => button.querySelector(".rounded-full") as HTMLElement;

beforeEach(() => {
    data.tasks = [];
    data.allTasks = [];
});

describe("the strike on a day's date", () => {
    // Tuesday's date only: an empty day that is already over is struck too, which Tuesday may be.
    const tuesday = now.startOf("isoWeek").add(1, "day").format("D");
    const struck = () => Array.from(document.querySelectorAll(".line-through")).filter((el) => el.textContent === tuesday);

    it("marks a day whose tasks are all done", () => {
        data.tasks = [weekly("2", { completedAt: now })];
        data.allTasks = data.tasks;
        nav();

        expect(struck()).toHaveLength(1);
    });

    it("waits for a scheduled project task that is still open", () => {
        data.tasks = [weekly("2", { completedAt: now }), weekly("2", { projectId: "p1" })];
        data.allTasks = data.tasks;
        nav();

        expect(pill(1)).toBeTruthy();
        expect(struck()).toHaveLength(0);
    });
});

describe("the count on a day's pill", () => {
    it("shows how many tasks are open, and says so to a screen reader", () => {
        data.tasks = many(3, "2");
        nav();

        expect(badge(pill(3)).textContent).toBe("3");
        expect(badge(pill(3)).getAttribute("aria-hidden")).toBe("true");
    });

    it("is absent on an empty day", () => {
        nav();

        expect(screen.queryByRole("button", { name: /day_open_tasks/ })).toBeNull();
    });

    it("does not count finished tasks, so an all-done day has none", () => {
        data.tasks = [weekly("2", { completedAt: now })];
        nav();

        expect(screen.queryByRole("button", { name: /day_open_tasks/ })).toBeNull();
    });

    it("stops at 9+", () => {
        data.tasks = many(12, "2");
        nav();

        expect(badge(pill(12)).textContent).toBe("9+");
    });

    it("reads against the accent on the selected pill as well as on the others", () => {
        data.tasks = [...many(2, "2"), ...many(3, "3")];
        nav("3");

        expect(badge(pill(3)).className).toContain("bg-wp-on-accent");
        expect(badge(pill(2)).className).toContain("bg-wp-accent");
    });

    it("counts what the board shows, so a task the filter hides is not counted", () => {
        data.tasks = many(1, "2");
        data.allTasks = many(5, "2");
        nav();

        expect(pill(1)).toBeInTheDocument();
    });

    it("counts a scheduled task that belongs to a project", () => {
        data.tasks = [weekly("2", { projectId: "p1" })];
        nav();

        expect(pill(1)).toBeInTheDocument();
    });

    it("counts the undated buckets, but not a project's backlog", () => {
        data.tasks = [
            new SomedayTask({ title: "Shortlisted" }),
            new SomedayTask({ title: "Waiting in a project", projectId: "p1" }),
        ];
        nav();

        expect(pill(1)).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /day_open_tasks/ })).toHaveLength(1);
    });
});
