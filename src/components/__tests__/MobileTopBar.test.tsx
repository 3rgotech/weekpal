import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import MobileTopBar from "../MobileTopBar";
import { DEFAULT_SETTINGS } from "../../utils/settings";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const shortcuts = {
    setLeftoversOpen: jest.fn(),
    projectsOpen: true,
    projectSheetOpen: false,
    setProjectSheetOpen: jest.fn(),
};

jest.mock("../../contexts/DataContext", () => ({
    useData: () => ({ leftovers: [], feedbackAdapter: {}, reloadBoard: jest.fn(async () => undefined) }),
}));
jest.mock("../../contexts/SettingsContext", () => ({
    useSettings: () => ({ settings: DEFAULT_SETTINGS, updateSettings: jest.fn(), openSettingsModal: jest.fn() }),
}));
jest.mock("../../contexts/ShortcutsContext", () => ({ useShortcuts: () => shortcuts }));
jest.mock("../../utils/env", () => ({ getEnvConfig: () => ({}) }));
jest.mock("../../utils/install", () => ({
    useInstallPrompt: () => ({ canInstall: false, needsManualSteps: false, install: jest.fn() }),
}));
jest.mock("../Logo", () => ({ __esModule: true, default: () => null }));
jest.mock("../SyncStatusIndicator", () => ({ __esModule: true, default: () => null }));
jest.mock("../InstallModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../FeedbackModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../ProjectSheet", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>the panel</p> : null),
}));

beforeEach(() => {
    jest.clearAllMocks();
    shortcuts.projectSheetOpen = false;
});

describe("the phone menu", () => {
    it("opens the projects panel from its Projects entry", () => {
        render(<MobileTopBar />);

        expect(screen.queryByText("the panel")).toBeNull();
        fireEvent.click(screen.getByText("projects.title"));

        expect(shortcuts.setProjectSheetOpen).toHaveBeenCalledWith(true);
    });

    it("shows the panel when the shortcuts say it is open, as the p key does", () => {
        shortcuts.projectSheetOpen = true;
        render(<MobileTopBar />);

        expect(screen.getByText("the panel")).toBeTruthy();
    });

    it("lists Projects after the inbox and feedback entries", () => {
        render(<MobileTopBar />);

        const order = ["leftovers.open", "feedback.open", "projects.title"]
            .map((label) => screen.getByText(label));

        expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("does not follow the wide drawer's open state, so rotating a tablet pops nothing", () => {
        shortcuts.projectsOpen = true;
        render(<MobileTopBar />);

        expect(screen.queryByText("the panel")).toBeNull();
    });
});
