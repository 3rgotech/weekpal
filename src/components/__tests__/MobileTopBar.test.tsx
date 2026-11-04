import { beforeEach, describe, expect, it } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import MobileTopBar from "../MobileTopBar";
import { DEFAULT_SETTINGS } from "../../utils/settings";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const shortcuts = { setLeftoversOpen: jest.fn(), projectsOpen: true };

jest.mock("../../contexts/DataContext", () => ({
    useData: () => ({ leftovers: [], feedbackAdapter: null, reloadBoard: jest.fn(async () => undefined) }),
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
});

describe("the phone menu", () => {
    it("opens the projects panel from its Projects entry", () => {
        render(<MobileTopBar />);

        expect(screen.queryByText("the panel")).toBeNull();
        fireEvent.click(screen.getByText("projects.title"));

        expect(screen.getByText("the panel")).toBeTruthy();
    });

    it("does not follow the wide drawer's open state, so rotating a tablet pops nothing", () => {
        shortcuts.projectsOpen = true;
        render(<MobileTopBar />);

        expect(screen.queryByText("the panel")).toBeNull();
    });
});
