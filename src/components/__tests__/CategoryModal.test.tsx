import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import CategoryModal from "../CategoryModal";
import Category from "../../data/category";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const data = {
    categories: [] as Category[],
    // Typed on purpose: an untyped `jest.fn()` gives `mock.calls` an empty tuple, so every
    // assertion about what was saved reads as an error rather than as a check.
    saveCategory: jest.fn(async (_category: Category) => undefined),
    deleteCategory: jest.fn(async (_category: Category) => undefined),
};

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));

const account = { account: null, subscribed: true };

jest.mock("../../contexts/AccountContext", () => ({ useAccount: () => account }));

// jsdom lays nothing out, so it has no such method.
const scrollIntoView = jest.fn();
Element.prototype.scrollIntoView = scrollIntoView;

let vertical = false;

jest.mock("../../utils/layout", () => ({ useVerticalLayout: () => vertical }));


const category = (id: string, name: string, color = "sky", dayLimit: number | null = null) =>
    new Category({ id, name, color, dayLimit });

const open = () => render(<CategoryModal isOpen onOpenChange={() => { }} />);

describe("marking a category private", () => {
    it("saves the flag", async () => {
        // Free on every plan, unlike the day limit beside it: a privacy control behind a paywall
        // is not a privacy control.
        data.categories = [category("a", "Therapy")];
        open();

        fireEvent.click(screen.getByLabelText("category.private: Therapy"));
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalled());
        expect(data.saveCategory.mock.calls[0][0].isPrivate).toBe(true);
    });

    it("stays available without a plan", async () => {
        account.subscribed = false;
        data.categories = [category("a", "Therapy")];
        open();

        expect(screen.getByLabelText("category.private: Therapy").hasAttribute("disabled")).toBe(false);
        account.subscribed = true;
    });

    it("can be turned back off", async () => {
        const existing = new Category({ id: "a", name: "Therapy", color: "sky", isPrivate: true });
        data.categories = [existing];
        open();

        fireEvent.click(screen.getByLabelText("category.private: Therapy"));
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalled());
        expect(data.saveCategory.mock.calls[0][0].isPrivate).toBe(false);
    });
});

const nameFields = () => screen.getAllByLabelText("category.name") as HTMLInputElement[];

beforeEach(() => {
    jest.clearAllMocks();
    vertical = false;
    account.subscribed = true;
    data.categories = [category("work", "Work"), category("hobby", "Hobby", "lime")];
});

const limitFields = () => screen.getAllByLabelText("category.day_limit") as HTMLInputElement[];

describe("the category editor", () => {
    it("lists every category with its name and colour", () => {
        open();

        expect(nameFields().map((field) => field.value)).toEqual(["Work", "Hobby"]);
        // The chosen colour is the checked radio in that row's picker.
        const pickers = screen.getAllByRole("radiogroup");
        expect(pickers).toHaveLength(2);
        expect(screen.getAllByRole("radio", { checked: true }).map((r) => r.getAttribute("aria-label")))
            .toEqual(["sky", "lime"]);
    });

    it("saves a rename", async () => {
        open();

        fireEvent.change(nameFields()[0], { target: { value: "Client work" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));

        const saved = data.saveCategory.mock.calls[0][0];
        expect(saved.id).toBe("work");
        expect(saved.name).toBe("Client work");
        expect(saved.color).toBe("sky");
    });

    it("saves a recolour", async () => {
        open();

        const rowColours = screen.getAllByRole("radiogroup")[0];
        fireEvent.click(within(rowColours).getByLabelText("rose"));
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].color).toBe("rose");
    });

    it("writes only the rows that changed", async () => {
        // Every row is in the form, but a save that rewrote all of them would queue a sync per
        // category and touch rows nobody edited.
        open();

        fireEvent.change(nameFields()[1], { target: { value: "Hobbies" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].id).toBe("hobby");
    });

    it("adds a category with an id of its own", async () => {
        open();

        fireEvent.click(screen.getByText("category.add"));
        fireEvent.change(nameFields()[2], { target: { value: "Study" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));

        const saved = data.saveCategory.mock.calls[0][0];
        expect(saved.name).toBe("Study");
        expect(saved.id).toBeTruthy();
        expect(["work", "hobby"]).not.toContain(saved.id);
    });

    it("drops an unnamed row instead of storing it", async () => {
        // A category with no name cannot be told from any other on a board that names them.
        open();

        fireEvent.click(screen.getByText("category.add"));
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(screen.queryByText("category.add")).not.toBeNull());
        expect(data.saveCategory).not.toHaveBeenCalled();
    });

    it("deletes a stored category through the context", async () => {
        open();

        fireEvent.click(screen.getAllByLabelText("category.delete")[1]);

        await waitFor(() => expect(data.deleteCategory).toHaveBeenCalledTimes(1));
        expect(data.deleteCategory.mock.calls[0][0].id).toBe("hobby");
    });

    it("removes an unsaved row without asking the server to delete it", async () => {
        open();

        fireEvent.click(screen.getByText("category.add"));
        expect(nameFields()).toHaveLength(3);

        fireEvent.click(screen.getAllByLabelText("category.delete")[2]);

        await waitFor(() => expect(nameFields()).toHaveLength(2));
        expect(data.deleteCategory).not.toHaveBeenCalled();
    });

    it("offers the daily limit to a paid account, and saves it", async () => {
        open();

        fireEvent.change(limitFields()[0], { target: { value: "6" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].dayLimit).toBe(6);
    });

    it("disables the limit without a plan", () => {
        account.subscribed = false;

        open();

        expect(limitFields()[0].disabled).toBe(true);
    });

    it("never sends a limit from an account without the plan", async () => {
        // The server refuses one anyway; this stops a lapsed subscriber's rename being rejected
        // because the editor echoed back a limit they can no longer set.
        data.categories = [category("work", "Work", "sky", 6)];
        account.subscribed = false;

        open();
        fireEvent.change(nameFields()[0], { target: { value: "Client work" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].dayLimit).toBeNull();
    });

    it("clears a limit when the field is emptied", async () => {
        data.categories = [category("work", "Work", "sky", 6)];

        open();
        fireEvent.change(limitFields()[0], { target: { value: "" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].dayLimit).toBeNull();
    });
});

describe("event keywords (#36)", () => {
    beforeEach(() => {
        data.saveCategory.mockClear();
    });

    it("saves the words that file calendar events into a category", async () => {
        data.categories = [new Category({ id: "a", name: "Work", color: "sky", eventKeywords: [] })];
        open();

        fireEvent.change(screen.getByLabelText("category.event_keywords: Work"), { target: { value: " standup, 1:1 ,, review " } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalled());
        expect(data.saveCategory.mock.calls[0][0].eventKeywords).toEqual(["standup", "1:1", "review"]);
    });

    it("shows what is already there, and saves nothing when it is unchanged", async () => {
        data.categories = [new Category({ id: "a", name: "Sport", color: "sky", eventKeywords: ["gym", "run"] })];
        open();

        expect((screen.getByLabelText("category.event_keywords: Sport") as HTMLInputElement).value).toBe("gym, run");

        fireEvent.click(screen.getByText("actions.save"));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(data.saveCategory).not.toHaveBeenCalled();
    });

    it("leaves keywords alone on a copy that never loaded them", async () => {
        data.categories = [new Category({ id: "a", name: "Work", color: "sky" })];
        open();

        expect(screen.queryByLabelText("category.event_keywords: Work")).toBeNull();

        fireEvent.change(screen.getAllByLabelText("category.name")[0], { target: { value: "Client work" } });
        fireEvent.click(screen.getByText("actions.save"));

        await waitFor(() => expect(data.saveCategory).toHaveBeenCalled());
        expect(data.saveCategory.mock.calls[0][0].eventKeywords).toBeNull();
    });
});

describe("when the categories change while the dialog is open", () => {
    const rerender = (view: ReturnType<typeof open>) => view.rerender(<CategoryModal isOpen onOpenChange={() => { }} />);
    const name = (value: string) => screen.getByDisplayValue(value);

    beforeEach(() => {
        jest.clearAllMocks();
        data.categories = [category("a", "Work"), category("b", "Home")];
    });

    it("keeps an unsaved edit when another category is deleted", async () => {
        const view = open();
        fireEvent.change(name("Work"), { target: { value: "Office" } });

        data.categories = [data.categories[0]];
        rerender(view);

        expect(screen.queryByDisplayValue("Home")).toBeNull();
        expect(name("Office")).toBeTruthy();

        fireEvent.click(screen.getByText("actions.save"));
        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].name).toBe("Office");
    });

    it("keeps an unsaved edit, and shows what else arrived, when a sync comes in", () => {
        const view = open();
        fireEvent.change(name("Work"), { target: { value: "Office" } });

        data.categories = [data.categories[0], category("b", "House"), category("c", "Study")];
        rerender(view);

        expect(name("Office")).toBeTruthy();
        expect(name("House")).toBeTruthy();
        expect(name("Study")).toBeTruthy();
    });

    it("merges field by field: an edited colour survives a rename from elsewhere", async () => {
        const view = open();
        fireEvent.click(within(screen.getAllByRole("radiogroup")[0]).getByRole("radio", { name: "rose" }));

        data.categories = [category("a", "Office"), data.categories[1]];
        rerender(view);

        fireEvent.click(screen.getByText("actions.save"));
        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));

        const saved = data.saveCategory.mock.calls[0][0];
        expect(saved.name).toBe("Office");
        expect(saved.color).toBe("rose");
    });

    it("keeps a row added here that has not been saved", () => {
        const view = open();
        fireEvent.click(screen.getByText("category.add"));
        fireEvent.change(screen.getAllByRole("textbox", { name: "category.name" }).at(-1) as HTMLElement, { target: { value: "Fresh" } });

        data.categories = [data.categories[0]];
        rerender(view);

        expect(name("Fresh")).toBeTruthy();
    });

    it("drops the row of a category deleted elsewhere, even with edits in it", () => {
        const view = open();
        fireEvent.change(name("Home"), { target: { value: "House" } });

        data.categories = [data.categories[0]];
        rerender(view);

        expect(screen.queryByDisplayValue("House")).toBeNull();
    });

    it("still forgets half-finished edits when it is closed and reopened", () => {
        const view = open();
        fireEvent.change(name("Work"), { target: { value: "Office" } });

        view.rerender(<CategoryModal isOpen={false} onOpenChange={() => { }} />);
        rerender(view);

        expect(name("Work")).toBeTruthy();
        expect(screen.queryByDisplayValue("Office")).toBeNull();
    });
});

describe("on the vertical layout", () => {
    beforeEach(() => {
        vertical = true;
        scrollIntoView.mockClear();
    });

    const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

    it("starts with every row collapsed and no column headings", () => {
        open();

        expect(row("Work").getAttribute("aria-expanded")).toBe("false");
        expect(screen.queryByLabelText("category.name")).toBeNull();
        expect(screen.queryByText("category.color")).toBeNull();
    });

    it("opens one row at a time", () => {
        open();

        fireEvent.click(row("Work"));
        expect(nameFields().map((field) => field.value)).toEqual(["Work"]);

        fireEvent.click(row("Hobby"));
        expect(nameFields().map((field) => field.value)).toEqual(["Hobby"]);
        expect(row("Work").getAttribute("aria-expanded")).toBe("false");

        fireEvent.click(row("Hobby"));
        expect(screen.queryByLabelText("category.name")).toBeNull();
    });

    it("opens a new row, and still drops it on save if it stays unnamed", async () => {
        open();

        fireEvent.click(row("Work"));
        fireEvent.click(screen.getByText("category.add"));

        expect(nameFields().map((field) => field.value)).toEqual([""]);
        expect(row("Work").getAttribute("aria-expanded")).toBe("false");

        fireEvent.click(screen.getByText("actions.save"));
        await waitFor(() => expect(screen.queryByText("category.add")).not.toBeNull());
        expect(data.saveCategory).not.toHaveBeenCalled();
    });

    it("collapses every row when it is reopened", () => {
        const view = open();
        fireEvent.click(row("Work"));
        expect(row("Work").getAttribute("aria-expanded")).toBe("true");

        view.rerender(<CategoryModal isOpen={false} onOpenChange={() => { }} />);
        view.rerender(<CategoryModal isOpen onOpenChange={() => { }} />);

        expect(row("Work").getAttribute("aria-expanded")).toBe("false");
    });

    it("keeps the open row open when categories change while it is open", () => {
        const view = open();
        fireEvent.click(row("Work"));

        data.categories = [...data.categories, category("study", "Study")];
        view.rerender(<CategoryModal isOpen onOpenChange={() => { }} />);

        expect(screen.getByText("Study")).toBeTruthy();
        expect(row("Work").getAttribute("aria-expanded")).toBe("true");
    });

    it("keeps keywords through a collapse, shows them in the summary, and saves them", async () => {
        data.categories = [new Category({ id: "a", name: "Sport", color: "sky", eventKeywords: [] })];
        open();

        fireEvent.click(row("Sport"));
        fireEvent.change(screen.getByLabelText("category.event_keywords: Sport"), { target: { value: "gym, run" } });
        fireEvent.click(row("Sport"));

        expect(screen.queryByLabelText("category.event_keywords: Sport")).toBeNull();
        expect(screen.getByText("gym, run")).toBeTruthy();

        fireEvent.click(screen.getByText("actions.save"));
        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));
        expect(data.saveCategory.mock.calls[0][0].eventKeywords).toEqual(["gym", "run"]);
    });

    it("writes out the private hint, and the paid hint only without a plan", () => {
        open();
        fireEvent.click(row("Work"));

        expect(screen.getByText("category.private_hint")).toBeTruthy();
        expect(screen.queryByText("category.day_limit_paid")).toBeNull();
    });

    it("tells an account without the plan why the limit is disabled", () => {
        account.subscribed = false;
        open();
        fireEvent.click(row("Work"));

        expect(screen.getByText("category.day_limit_paid")).toBeTruthy();
    });

    it("scrolls a new row into view", () => {
        open();

        expect(scrollIntoView).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("category.add"));

        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    });

    it("keeps a collapsed row's edits, shows them in its summary, and saves them", async () => {
        open();

        fireEvent.click(row("Work"));
        fireEvent.change(nameFields()[0], { target: { value: "Client work" } });
        fireEvent.change(limitFields()[0], { target: { value: "6" } });
        fireEvent.click(screen.getByLabelText("category.private: Client work"));
        fireEvent.click(within(screen.getByRole("radiogroup")).getByLabelText("rose"));
        fireEvent.click(row("Client work"));

        expect(screen.queryByLabelText("category.name")).toBeNull();
        expect(screen.getByText("Client work")).toBeTruthy();
        expect(screen.getByText("category.summary_limit · category.private")).toBeTruthy();

        fireEvent.click(screen.getByText("actions.save"));
        await waitFor(() => expect(data.saveCategory).toHaveBeenCalledTimes(1));

        const saved = data.saveCategory.mock.calls[0][0];
        expect(saved.name).toBe("Client work");
        expect(saved.dayLimit).toBe(6);
        expect(saved.isPrivate).toBe(true);
        expect(saved.color).toBe("rose");
    });

    it("draws bigger swatches with room between them", () => {
        open();
        fireEvent.click(row("Work"));

        expect(screen.getByRole("radiogroup").className).toContain("gap-2");
        screen.getAllByRole("radio").forEach((swatch) => expect(swatch.className).toContain("size-8"));
    });

    it("draws a neutral dot for a stored colour it does not know", () => {
        data.categories = [category("work", "Work", "mauve")];
        open();

        expect(row("Work").querySelector(".bg-slate-400")).not.toBeNull();
    });

    it("keeps the same input while typing, rather than remounting it per keystroke", () => {
        open();

        fireEvent.click(row("Work"));
        const field = nameFields()[0];
        fireEvent.change(field, { target: { value: "Work!" } });

        expect(nameFields()[0]).toBe(field);
    });

    it("deletes from inside the open row only", async () => {
        open();

        expect(screen.queryByLabelText("category.delete")).toBeNull();

        fireEvent.click(row("Hobby"));
        fireEvent.click(screen.getByLabelText("category.delete"));

        await waitFor(() => expect(data.deleteCategory).toHaveBeenCalledTimes(1));
        expect(data.deleteCategory.mock.calls[0][0].id).toBe("hobby");
    });

    it("leaves the limit out of the summary without a plan, since the save drops it", () => {
        data.categories = [category("work", "Work", "sky", 6)];
        account.subscribed = false;
        open();

        expect(screen.queryByText(/category\.summary_limit/)).toBeNull();
    });
});

describe("on the wide layout", () => {
    it("keeps its swatches four across at their smaller size", () => {
        data.categories = [category("a", "Work")];
        open();

        expect(screen.getByRole("radiogroup").className).toContain("grid-cols-4");
        expect(screen.getByRole("radiogroup").className).toContain("gap-1");
        screen.getAllByRole("radio").forEach((swatch) => expect(swatch.className).toContain("size-6"));
    });

    it("does not scroll when a row is added", () => {
        scrollIntoView.mockClear();
        open();

        fireEvent.click(screen.getByText("category.add"));

        expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it("keeps its column headings and every row's fields open", () => {
        open();

        expect(screen.getByText("category.color")).toBeTruthy();
        expect(nameFields()).toHaveLength(2);
        expect(screen.queryByRole("button", { expanded: false })).toBeNull();
    });
});
