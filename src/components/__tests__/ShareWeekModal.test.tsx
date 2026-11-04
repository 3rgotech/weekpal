import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import ShareWeekModal from "../ShareWeekModal";
import Category from "../../data/category";
import { WeekShare } from "../../types";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string, options?: any) => (options?.count !== undefined ? `${key}:${options.count}` : key) }),
}));

// The stand-in drops a closed dialog at once. The real one stays up while it animates out.
let animatingOut = false;

jest.mock("@heroui/react", () => {
    const actual = jest.requireActual<any>("@heroui/react");

    return {
        ...actual,
        Modal: Object.assign(
            ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) => (isOpen || animatingOut ? <div>{children}</div> : null),
            actual.Modal,
        ),
    };
});

const share = (overrides: Partial<WeekShare> = {}): WeekShare => ({
    id: "share-1",
    week_number: "2026w37",
    url: "https://weekpal.test/w/abcdef",
    has_password: false,
    expires_at: null,
    max_views: null,
    view_count: 0,
    last_viewed_at: null,
    revoked_at: null,
    is_viewable: true,
    unavailable_reason: null,
    created_at: null,
    ...overrides,
});

const adapter = {
    list: jest.fn(async (): Promise<WeekShare[]> => []),
    share: jest.fn(async (_week: string, _options: any): Promise<WeekShare> => share()),
    revoke: jest.fn(async (_week: string): Promise<void> => undefined),
};

const data = { shareAdapter: adapter as any, categories: [] as Category[] };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));
jest.mock("../../contexts/CalendarContext", () => ({ useCalendar: () => ({ currentWeek: "2026w37" }) }));

const open = () => render(<ShareWeekModal isOpen onOpenChange={() => { }} />);

/** The list has answered: the loading skeleton has gone. */
const settled = () => waitFor(() => expect(screen.queryByTestId("skeleton")).toBeNull());

/** A list call that answers when the test says so. */
const heldList = () => {
    const held: { resolve: (rows: WeekShare[]) => void; reject: (error: Error) => void } = {
        resolve: () => undefined,
        reject: () => undefined,
    };

    adapter.list.mockImplementationOnce(() => new Promise<WeekShare[]>((resolve, reject) => {
        held.resolve = resolve;
        held.reject = reject;
    }));

    return held;
};

const create = () => screen.getByText(/share\.(create|recreate)/) as HTMLButtonElement;

beforeEach(() => {
    animatingOut = false;
    adapter.list.mockClear();
    adapter.share.mockClear();
    adapter.revoke.mockClear();
    adapter.list.mockImplementation(async () => []);
    data.shareAdapter = adapter as any;
    data.categories = [];
});

describe("sharing a week", () => {
    it("offers to create a link when the week is not shared", async () => {
        open();

        await waitFor(() => expect(adapter.list).toHaveBeenCalled());
        expect(screen.getByText("share.create")).toBeTruthy();
    });

    it("creates a link with no password, expiry or cap by default", async () => {
        // The common case is "here is my week" sent to one person. A dialog that demanded three
        // decisions before producing a link is a dialog people close.
        open();
        await settled();

        fireEvent.click(screen.getByText("share.create"));

        await waitFor(() => expect(adapter.share).toHaveBeenCalledTimes(1));
        expect(adapter.share.mock.calls[0][1]).toEqual({
            password: undefined,
            expiresAt: undefined,
            maxViews: undefined,
        });
    });

    it("shows the link once it exists, in a field that can be selected", async () => {
        // Not a copy button alone: clipboard access can be refused, and a link nobody can select
        // is a link nobody can send.
        adapter.list.mockImplementation(async () => [share()]);
        open();

        await waitFor(() => expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy());
    });

    it("only shows a link for the week being looked at", async () => {
        adapter.list.mockImplementation(async () => [share({ week_number: "2026w40" })]);
        open();

        await waitFor(() => expect(adapter.list).toHaveBeenCalled());
        expect(screen.queryByDisplayValue("https://weekpal.test/w/abcdef")).toBeNull();
    });

    it("ignores a link that has stopped working", async () => {
        // A revoked or expired link is not something to offer for copying.
        adapter.list.mockImplementation(async () => [
            share({ is_viewable: false, unavailable_reason: "expired" }),
        ]);
        open();

        await waitFor(() => expect(adapter.list).toHaveBeenCalled());
        expect(screen.queryByDisplayValue("https://weekpal.test/w/abcdef")).toBeNull();
    });

    it("warns that a new link turns off the old one", async () => {
        // The URL is the credential, so changing the terms cannot mean editing something other
        // people are already holding.
        adapter.list.mockImplementation(async () => [share()]);
        open();

        await waitFor(() => expect(screen.getByText("share.replace_warning")).toBeTruthy());
    });

    it("revokes the link", async () => {
        adapter.list.mockImplementation(async () => [share()]);
        open();

        await waitFor(() => expect(screen.getByText("share.revoke")).toBeTruthy());
        fireEvent.click(screen.getByText("share.revoke"));

        await waitFor(() => expect(adapter.revoke).toHaveBeenCalledWith("2026w37"));
    });

    it("passes a typed password through", async () => {
        open();
        await settled();

        fireEvent.change(screen.getByLabelText("share.password_label", { selector: "input" }), {
            target: { value: "hunter2" },
        });
        fireEvent.click(screen.getByText("share.create"));

        await waitFor(() => expect(adapter.share).toHaveBeenCalled());
        expect(adapter.share.mock.calls[0][1].password).toBe("hunter2");
    });

    it("says how many categories are never shared", async () => {
        // So the sender knows the omission is deliberate rather than a bug, without the dialog
        // listing what is being kept back.
        data.categories = [
            new Category({ id: "a", name: "Work", color: "sky", isPrivate: false }),
            new Category({ id: "b", name: "Therapy", color: "rose", isPrivate: true }),
            new Category({ id: "c", name: "Money", color: "red", isPrivate: true }),
        ];
        open();

        await waitFor(() => expect(screen.getByText("share.private_note:2")).toBeTruthy());
    });

    it("renders nothing without a backend to mint a link", async () => {
        // A demo board cannot produce a URL anyone could open, so it gets no dialog rather than
        // one that hands out a broken link.
        data.shareAdapter = null;

        const { container } = open();

        expect(container.textContent).toBe("");
        expect(adapter.list).not.toHaveBeenCalled();
    });

    it("says so when the server refuses", async () => {
        adapter.share.mockImplementation(async () => { throw new Error("nope"); });
        open();
        await settled();

        fireEvent.click(screen.getByText("share.create"));

        await waitFor(() => expect(screen.getByText("share.error")).toBeTruthy());
    });
});

describe("while the list has not answered", () => {
    it("shows a skeleton and will not let Create replace a link nobody can see yet", async () => {
        const held = heldList();
        open();

        expect(screen.getByRole("status").textContent).toBe("misc.loading");
        expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
        expect(create().disabled).toBe(true);

        await act(async () => { held.resolve([share()]); });

        expect(screen.queryByTestId("skeleton")).toBeNull();
        expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy();
        expect(create().disabled).toBe(false);
        expect(create().textContent).toBe("share.recreate");
    });

    it("enables Create once the list says there is no link", async () => {
        open();
        await settled();

        expect(create().disabled).toBe(false);
        expect(create().textContent).toBe("share.create");
    });

    it("keeps the link on screen while the dialog closes", async () => {
        adapter.list.mockImplementationOnce(async () => [share()]);

        const view = open();
        await waitFor(() => expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy());

        animatingOut = true;
        view.rerender(<ShareWeekModal isOpen={false} onOpenChange={() => { }} />);

        expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy();
        expect(screen.queryByTestId("skeleton")).toBeNull();
    });

    it("clears the previous link when reopened", async () => {
        adapter.list.mockImplementationOnce(async () => [share()]);

        const view = open();
        await waitFor(() => expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy());

        view.rerender(<ShareWeekModal isOpen={false} onOpenChange={() => { }} />);

        const held = heldList();
        view.rerender(<ShareWeekModal isOpen onOpenChange={() => { }} />);

        expect(screen.queryByDisplayValue("https://weekpal.test/w/abcdef")).toBeNull();
        expect(create().disabled).toBe(true);
        expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);

        await act(async () => { held.resolve([]); });
    });

    it("ignores an answer superseded by closing and reopening", async () => {
        const first = heldList();
        const view = open();

        view.rerender(<ShareWeekModal isOpen={false} onOpenChange={() => { }} />);

        const second = heldList();
        view.rerender(<ShareWeekModal isOpen onOpenChange={() => { }} />);

        await act(async () => { first.resolve([share()]); });

        expect(screen.queryByDisplayValue("https://weekpal.test/w/abcdef")).toBeNull();
        expect(create().disabled).toBe(true);

        await act(async () => { second.resolve([]); });

        expect(screen.queryByDisplayValue("https://weekpal.test/w/abcdef")).toBeNull();
        expect(create().disabled).toBe(false);
    });
});

describe("when the list fails", () => {
    it("says so, keeps Create disabled, and retries", async () => {
        adapter.list.mockImplementationOnce(async () => { throw new Error("nope"); });
        open();

        await waitFor(() => expect(screen.getByText("share.error")).toBeTruthy());
        expect(screen.queryByTestId("skeleton")).toBeNull();
        expect(create().disabled).toBe(true);

        adapter.list.mockImplementationOnce(async () => [share()]);
        fireEvent.click(screen.getByText("actions.retry"));

        await waitFor(() => expect(screen.getByDisplayValue("https://weekpal.test/w/abcdef")).toBeTruthy());
        expect(screen.queryByText("share.error")).toBeNull();
        expect(screen.queryByText("actions.retry")).toBeNull();
        expect(create().disabled).toBe(false);
    });

    it("is disabled again while a retry is out", async () => {
        adapter.list.mockImplementationOnce(async () => { throw new Error("nope"); });
        open();
        await waitFor(() => expect(screen.getByText("actions.retry")).toBeTruthy());

        const held = heldList();
        fireEvent.click(screen.getByText("actions.retry"));

        expect(create().disabled).toBe(true);
        expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);

        await act(async () => { held.resolve([]); });
    });

    it("does not offer a retry when it is the create that failed", async () => {
        adapter.share.mockImplementationOnce(async () => { throw new Error("nope"); });
        open();
        await settled();

        fireEvent.click(screen.getByText("share.create"));

        await waitFor(() => expect(screen.getByText("share.error")).toBeTruthy());
        expect(screen.queryByText("actions.retry")).toBeNull();
        expect(create().disabled).toBe(false);
    });
});
