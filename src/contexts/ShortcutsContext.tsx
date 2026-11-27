import React, { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useData } from "./DataContext";
import { useSettings } from "./SettingsContext";
import { useCalendar } from "./CalendarContext";
import { useTaskModal } from "./TaskModalContext";
import Task from "../data/task";
import LeftoverReview from "../components/LeftoverReview";
import ShortcutsHelp from "../components/ShortcutsHelp";
import { boardOrder, deferTarget, isMagicShortcut, isTypingTarget, nextTask } from "../utils/shortcuts";
import { useMagicAdd } from "./MagicAddContext";
import { chipForKey } from "../utils/batchEstimate";
import { boardDayOrder } from "../utils/week";
import { useVerticalLayout } from "../utils/layout";

interface ShortcutsContextProps {
    /** The task the keyboard is pointed at, or null when the board has no selection. */
    activeTaskId: string | null;
    setActiveTaskId: (taskId: string | null) => void;
    openHelp: () => void;
    /** The review of what was left behind, which `i` opens and Escape closes. */
    leftoversOpen: boolean;
    setLeftoversOpen: (open: boolean) => void;
    /** The projects drawer beside the week, which `p` opens and closes. */
    projectsOpen: boolean;
    setProjectsOpen: (open: boolean) => void;
    /** The vertical layout's full-screen panel. Apart from the wide drawer's state, so rotating a
        tablet with the drawer open pops nothing. */
    projectSheetOpen: boolean;
    setProjectSheetOpen: (open: boolean) => void;
}

const ShortcutsContext = createContext<ShortcutsContextProps | undefined>(undefined);

/**
 * Keyboard control of the board.
 *
 * One selection and one global listener, rather than per-task handlers: the keys act on whatever
 * is selected, and a task card that had to be focused first would mean tabbing through the week
 * to reach the one you can see. `j`/`k` move the selection, and the rest act on it or on the
 * board around it.
 *
 * The panels those keys open live here too — the review and the projects drawer. They were state
 * in `App` and state inside the drawer respectively, neither of which a key handler can reach;
 * held here, the button and the keystroke drive the same thing.
 *
 * The listener stands down whenever the keystroke belongs to something else — text being typed, a
 * modifier held for a browser shortcut, or a dialog being open, which has its own fields and its
 * own Escape.
 */
const ShortcutsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const {
        tasks, completeTask, uncompleteTask, relocateTask, toggleFocusCategory,
        estimatingDay, stopEstimating, estimateTask,
    } = useData();
    const { settings, updateSettings } = useSettings();
    const { currentWeek, layout, goToPreviousWeek, goToNextWeek, goToToday } = useCalendar();
    const { openNewTask, isOpen: taskModalIsOpen } = useTaskModal();
    const { isOpen: magicIsOpen, open: openMagic } = useMagicAdd();

    const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [leftoversOpen, setLeftoversOpen] = useState(false);
    const [projectsOpen, setProjectsOpen] = useState(false);
    const [projectSheetOpen, setProjectSheetOpen] = useState(false);
    const vertical = useVerticalLayout();

    // The panel belongs to the vertical board: rotating away closes it, and it stays closed on the
    // way back rather than popping up over whatever is there by then.
    useEffect(() => {
        if (!vertical) {
            setProjectSheetOpen(false);
        }
    }, [vertical]);

    // What the keys can reach is exactly what the board is showing: the category filter has
    // already been applied to `tasks`, completed tasks are skipped when they are hidden, and the
    // day order is the board's own — hidden days are not walked and not deferred onto.
    const dayOrder = useMemo(() => boardDayOrder(layout), [layout]);

    const ordered = useMemo(
        () => boardOrder(
            tasks.filter((task) => settings.showCompletedTasks || !task.completed),
            dayOrder,
        ),
        [tasks, settings.showCompletedTasks, dayOrder],
    );

    // A selected task that has been filtered away, completed out of sight or deleted would
    // otherwise leave the keys acting on something nobody can see.
    useEffect(() => {
        if (activeTaskId !== null && !ordered.some((task) => task.id === activeTaskId)) {
            setActiveTaskId(null);
        }
    }, [ordered, activeTaskId]);

    useEffect(() => {
        const active = (): Task | null => ordered.find((task) => task.id === activeTaskId) ?? null;

        const move = (direction: 1 | -1) => {
            const target = nextTask(ordered, activeTaskId, direction);

            if (target) {
                setActiveTaskId(target.id);
            }
        };

        const onKeyDown = (event: KeyboardEvent) => {
            // ⌘K / Ctrl+K opens quick add, from anywhere — inside a text field too, which is the
            // point of a capture shortcut. It is the one modified key this listener takes, and it
            // stands down while any dialog is up, so it never opens one on top of another.
            if (isMagicShortcut(event)) {
                if (!(helpOpen || taskModalIsOpen || magicIsOpen || leftoversOpen || projectSheetOpen)) {
                    event.preventDefault();
                    openMagic();
                }

                return;
            }

            // Ctrl/⌘/Alt combinations belong to the browser and the operating system — printing
            // among them, which is why the sheet names ⌘P rather than binding it.
            if (event.metaKey || event.ctrlKey || event.altKey) {
                return;
            }

            if (isTypingTarget(event.target)) {
                return;
            }

            if (event.key === "Escape") {
                // Only the help sheet is closed from here. The review is a modal that closes
                // itself on Escape, and doing it for it would skip the "seen this week" mark it
                // writes on the way out.
                if (helpOpen) {
                    setHelpOpen(false);

                    return;
                }

                // Leaving batch estimation. The chip row catches this too, for when focus is
                // inside it; this is the path for when the user has clicked back onto the board.
                if (estimatingDay !== null) {
                    stopEstimating();
                }

                return;
            }

            // While a dialog is up, the board is not what the keys are aimed at.
            if (helpOpen || taskModalIsOpen || magicIsOpen || leftoversOpen || projectSheetOpen) {
                return;
            }

            const task = active();

            /*
             * *(rt §5)* The temporary numeric verb set.
             *
             * Only while a column is being estimated, and only 1–6. This is what keeps batch
             * estimation from being a new keyboard grammar: it is the board's existing
             * select-then-act model, with digits acting for as long as the mode is on. `j`/`k`
             * still browse, `Esc` still leaves.
             */
            if (estimatingDay !== null && task !== null) {
                const minutes = chipForKey(event.key);

                if (minutes !== null) {
                    event.preventDefault();
                    estimateTask(task, minutes);

                    /*
                     * Auto-advance, so the run is a rhythm rather than a sequence of aimed
                     * clicks. The answered task now carries an estimate, so it drops out of the
                     * remaining list and the next one takes its place in the board's own order.
                     */
                    const next = nextTask(ordered, activeTaskId, 1);

                    if (next) {
                        setActiveTaskId(next.id);
                    }

                    return;
                }
            }

            switch (event.key) {
                case "j":
                    event.preventDefault();
                    move(1);
                    return;
                case "k":
                    event.preventDefault();
                    move(-1);
                    return;
                case "?":
                    event.preventDefault();
                    setHelpOpen(true);
                    return;
                case "v":
                    event.preventDefault();
                    updateSettings({ showCompletedTasks: !settings.showCompletedTasks });
                    return;
                case "i":
                    event.preventDefault();
                    setLeftoversOpen(true);
                    return;
                case "p":
                    event.preventDefault();
                    if (!vertical) {
                        setProjectsOpen(!projectsOpen);
                    } else if (!(event.target instanceof Element && event.target.closest("[role=dialog]"))) {
                        // Not over a dialog this context does not track, such as the settings.
                        setProjectSheetOpen(true);
                    }
                    return;
                case "t":
                    event.preventDefault();
                    goToToday();
                    return;
                case "ArrowLeft":
                    event.preventDefault();
                    goToPreviousWeek();
                    return;
                case "ArrowRight":
                    event.preventDefault();
                    goToNextWeek();
                    return;
                case "n": {
                    event.preventDefault();
                    // Into the day being looked at, which is the one the selection is in.
                    const day = task ? task.dayOfWeek : "0";
                    openNewTask(currentWeek, day);
                    return;
                }
                case " ": {
                    if (!task) {
                        return;
                    }
                    // Otherwise the page scrolls under the board as well as ticking the task.
                    event.preventDefault();
                    if (task.completed) {
                        uncompleteTask(task);
                    } else {
                        completeTask(task);
                    }
                    return;
                }
                case "d": {
                    const target = task ? deferTarget(task, dayOrder) : null;
                    if (!task || !target) {
                        return;
                    }
                    event.preventDefault();
                    void relocateTask(task, target);
                    return;
                }
                case "c": {
                    if (!task || !task.categoryId) {
                        return;
                    }
                    event.preventDefault();
                    toggleFocusCategory(task.categoryId);
                    return;
                }
                default:
            }
        };

        window.addEventListener("keydown", onKeyDown);

        return () => window.removeEventListener("keydown", onKeyDown);
    }, [
        ordered,
        activeTaskId,
        helpOpen,
        taskModalIsOpen,
        magicIsOpen,
        openMagic,
        leftoversOpen,
        projectsOpen,
        projectSheetOpen,
        vertical,
        settings.showCompletedTasks,
        estimatingDay,
        estimateTask,
        stopEstimating,
        currentWeek,
        dayOrder,
        openNewTask,
        completeTask,
        uncompleteTask,
        relocateTask,
        toggleFocusCategory,
        updateSettings,
        goToPreviousWeek,
        goToNextWeek,
        goToToday,
    ]);

    return (
        <ShortcutsContext.Provider
            value={{
                activeTaskId,
                setActiveTaskId,
                openHelp: () => setHelpOpen(true),
                leftoversOpen,
                setLeftoversOpen,
                projectsOpen,
                setProjectsOpen,
                projectSheetOpen,
                setProjectSheetOpen,
            }}
        >
            {children}
            <ShortcutsHelp isOpen={helpOpen} onOpenChange={setHelpOpen} />
            <LeftoverReview isOpen={leftoversOpen} onOpenChange={setLeftoversOpen} />
        </ShortcutsContext.Provider>
    );
};

/**
 * Optional on purpose: `PrintSheet` and the tests render task rows outside the provider, and a
 * card that throws when nothing is listening for keys would take the printed week with it.
 */
const useShortcuts = (): ShortcutsContextProps => useContext(ShortcutsContext) ?? {
    activeTaskId: null,
    setActiveTaskId: () => { },
    openHelp: () => { },
    leftoversOpen: false,
    setLeftoversOpen: () => { },
    projectsOpen: false,
    setProjectsOpen: () => { },
    projectSheetOpen: false,
    setProjectSheetOpen: () => { },
};

export { ShortcutsContext, ShortcutsProvider, useShortcuts };
