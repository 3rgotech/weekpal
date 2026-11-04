import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import React from "react";
import WeekUnavailableNotice from "../WeekUnavailableNotice";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const data = { weekLoading: false, weekUnavailable: false };

jest.mock("../../contexts/DataContext", () => ({ useData: () => data }));

beforeEach(() => {
    data.weekLoading = false;
    data.weekUnavailable = false;
});

describe("the week-unavailable notice", () => {
    it("draws nothing for a week that is here, but keeps its live region mounted", () => {
        const { container } = render(<WeekUnavailableNotice />);

        expect(container.textContent).toBe("");
        expect(screen.getByRole("status")).toBeTruthy();
    });

    it("announces loading once for the board, without drawing anything", () => {
        data.weekLoading = true;

        render(<WeekUnavailableNotice />);

        expect(screen.getByRole("status").textContent).toBe("misc.loading");
        expect(screen.getByText("misc.loading").className).toContain("sr-only");
    });

    it("says so for a week that is not", () => {
        data.weekUnavailable = true;

        render(<WeekUnavailableNotice />);

        expect(screen.getByRole("status").textContent).toBe("main.week_unavailable");
    });
});
