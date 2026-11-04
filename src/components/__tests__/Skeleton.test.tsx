import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import React from "react";
import { Skeleton, SkeletonGroup, TaskRowSkeletons } from "../Skeleton";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

describe("a skeleton", () => {
    it("pulses in a wp colour, and stops for reduced motion", () => {
        render(<Skeleton className="h-3" />);

        const bar = screen.getByTestId("skeleton");

        expect(bar.getAttribute("data-animation")).toBe("pulse");
        expect(bar.className).toContain("motion-reduce:animate-none");
        expect(bar.className).toContain("!bg-wp-track");
        expect(bar.className).toContain("h-3");
    });

    it("is hidden from screen readers", () => {
        render(<Skeleton />);

        expect(screen.getByTestId("skeleton").getAttribute("aria-hidden")).toBe("true");
    });
});

describe("a group of skeletons", () => {
    it("announces loading once, on the container", () => {
        render(<SkeletonGroup><Skeleton /><Skeleton /></SkeletonGroup>);

        expect(screen.getAllByRole("status")).toHaveLength(1);
        expect(screen.getByRole("status").textContent).toBe("misc.loading");
        expect(screen.getByText("misc.loading").className).toContain("sr-only");
    });
});

describe("task row skeletons", () => {
    it("draws as many rows as asked for, under one announcement", () => {
        render(<TaskRowSkeletons count={3} />);

        expect(screen.getAllByTestId("task-row-skeleton")).toHaveLength(3);
        expect(screen.getAllByRole("status")).toHaveLength(1);
    });

    it("leaves the announcing to someone else when asked", () => {
        render(<TaskRowSkeletons count={2} announce={false} />);

        expect(screen.getAllByTestId("task-row-skeleton")).toHaveLength(2);
        expect(screen.queryByRole("status")).toBeNull();
        expect(screen.queryByText("misc.loading")).toBeNull();
    });
});
