import React, { createContext, useState, ReactNode, useEffect, useMemo, useContext, useCallback, useRef } from "react";
import { mergeTaskChanges } from "../utils/boardTasks";
import { subscribeToTabMessages } from "../utils/tabLeader";
import { subscribeToCalendarChanges } from "../utils/calendarFence";
import { subscribeToConnectivity } from "../utils/connectivity";
import { watchForReturn } from "../utils/resumeWatch";
import { recoverableTasks } from "../utils/recovery";
import { DayOfWeek, ITaskAdapter, ICategoryAdapter, IChangelogAdapter, IFeedbackAdapter, INoteAdapter, IHistoryAdapter, IInsightsAdapter, IProjectAdapter, IPushAdapter, IShareAdapter, TaskLocation, WeekSummary } from "../types";
import Task, { WeeklyTask, SomedayTask } from "../data/task";
import TaskStore from "../store/TaskStore";
import BaseStore from "../store/BaseStore";
import CategoryStore from "../store/CategoryStore";
import NoteStore from "../store/NoteStore";
import ProjectStore from "../store/ProjectStore";
import Project from "../data/project";
import Category from "../data/category";
import { useCalendar } from "./CalendarContext";
import useDayJs, { weekCodeToDate } from "../utils/dayjs";
import Event from "../data/event";
import EventStore from "../store/EventStore";
import {
  CategoryFilterState,
  NO_CATEGORY_FILTER,
  focusCategory as focusCategoryIn,
  forgetCategory,
  leaveFocus,
  matchesCategorySelection,
  selectCategories,
  toggleFocus,
} from "../utils/categories";
import { newId } from "../utils/id";
import { columnLimit, exceedsLimit } from "../utils/capacity";
import { useSettings } from "./SettingsContext";
import { isBacklogTask } from "../utils/backlog";

/** Whether two keyword lists say the same thing, ignoring order and case. */
const sameKeywords = (a: string[] | null, b: string[] | null): boolean => {
  const norm = (list: string[] | null) => (list ?? []).map((word) => word.trim().toLowerCase()).filter(Boolean).sort().join("\n");

  return b === null || norm(a) === norm(b);
};

/**
 * Where a task left behind in a past week goes next.
 *
 * `sameDay` keeps the weekday it was planned for — a Tuesday task stays a Tuesday task, one
 * week later — because most leftovers slipped for reasons that repeat weekly.
 */
export type RescueDestination = 'sameDay' | 'thisWeek' | 'someday';

interface DataContextProps {
  tasks: Array<Task>;
  /**
   * The same week, before the category filter.
   *
   * A capacity warning is about the list, not the view: narrowing the board to one category must
   * not make a day look emptier than it is. Everything that *renders* tasks wants `tasks`; only
   * the counting wants this.
   */
  allTasks: Array<Task>;
  /**
   * The column a capture has just pushed past its limit, while hard limits are on.
   *
   * Set only by an add, never by what is already on the board: someone who turns a limit on, or
   * opens a week that was already over, is not asked to tidy it up before they can work.
   */
  overLimitColumn: DayOfWeek | null;
  clearOverLimit: () => void;
  /**
   * The task whose escape hatch is open, or null.
   *
   * Board-level rather than per-card, following `overLimitColumn`: a modal mounted once beside
   * the board, not one per row — forty cards would otherwise each carry a dialog that is almost
   * never open.
   */
  escapeTask: Task | null;
  openEscape: (task: Task) => void;
  clearEscape: () => void;
  /**
   * The column currently being estimated, or null.
   *
   * *(rt §5)* A mode the column *enters* rather than a surface that covers it — the neighbouring
   * days stay visible, because that is where the "actually, move this to Wednesday" instinct
   * fires while you are sizing a day.
   */
  estimatingDay: DayOfWeek | null;
  startEstimating: (day: DayOfWeek) => void;
  stopEstimating: () => void;
  /**
   * Give one task an estimate, or clear it.
   *
   * Lives here rather than in the column because the keyboard reaches it too, and two
   * implementations of "answer this task" would be two chances to disagree about what an answer
   * does to the selection.
   */
  estimateTask: (task: Task, minutes: number | null) => void;
  /** Pull the board again from the server, for when something changed it behind the client. */
  reloadBoard: () => Promise<void>;
  /** This week has never been pulled and a pull is on its way: empty columns are not empty yet. */
  weekLoading: boolean;
  /** This week has never reached this device, the last try did not change that, and nothing local stands in. */
  weekUnavailable: boolean;
  findTask: (taskId: string) => Task | null;
  /** Returns whether the add raised the limit prompt, which then has the screen to itself. */
  addTask: (task: WeeklyTask | SomedayTask) => boolean;
  updateTask: (task: Task) => void;
  /** Corrects a card's notes count from the notes just read. Local only: notes sync on their own. */
  setNotesCount: (task: Task, count: number) => void;
  completeTask: (task: Task) => void;
  uncompleteTask: (task: Task) => void;
  moveTask: (task: Task, toDay: DayOfWeek, toOrder: number | null) => void;
  /** Bring a task that slipped out of a past week back into the present. */
  rescueTask: (task: Task, destination: RescueDestination) => Promise<void>;
  /** Everything a past day is still holding, moved into today in one gesture. See R12. */
  recoverDay: (dayOfWeek: DayOfWeek) => Promise<void>;
  /** Send a task to a week and day of your choosing, keeping its identity. */
  relocateTask: (task: Task, target: TaskLocation) => Promise<void>;
  /** Copy a task into the same place, unfinished. */
  duplicateTask: (task: Task) => Promise<void>;
  /**
   * Unfinished tasks from weeks that have already ended.
   *
   * Held here rather than inside the review that shows them, because the top bar needs the same
   * number for its badge — and a badge counting something other than what the review lists is
   * worse than no badge at all.
   */
  leftovers: WeeklyTask[];
  /** False until the first look, so the badge and the review can tell empty from unknown. */
  leftoversLoaded: boolean;
  refreshLeftovers: () => Promise<WeeklyTask[]>;
  /**
   * How last week went — the one line above the review. See R23.
   *
   * Null until fetched, and null when nothing can be said: the line is then not drawn. Kept
   * current as the review acts, so ticking a leftover off moves it from `left` to `done` in the
   * same tap rather than on the next load.
   */
  lastWeekSummary: WeekSummary | null;
  refreshLastWeekSummary: () => Promise<WeekSummary | null>;
  /** Offer a deleted leftover back: revives the row and puts it back in the review. */
  restoreLeftover: (task: WeeklyTask) => void;
  /** Offer a deleted task back, as it was: the undo after a delete that took one gesture. */
  restoreTask: (task: Task) => void;
  /**
   * `reason` is R20's escape hatch saying which door was taken — `not_mine` or `let_go`.
   * Absent for an ordinary delete, which is most of them.
   */
  deleteTask: (task: Task, reason?: string) => void;
  events: Array<Event>;
  categories: Array<Category>;
  selectedCategories: string[];
  setSelectedCategories: (categories: string[]) => void;
  /**
   * The one category the board has been narrowed to, or null when it shows everything it is
   * filtered to show.
   *
   * Focus is the filter, not a second mechanism beside it: focusing sets the selection to that
   * one category and remembers what was selected before, so leaving focus puts the board back
   * the way it was rather than dropping the person into an unfiltered week they did not ask for.
   */
  focusedCategory: string | null;
  /** Narrow the board to one category, keeping the selection it replaces. */
  focusCategory: (categoryId: string) => void;
  /** Focus a category, or leave focus if that category is already the focused one. */
  toggleFocusCategory: (categoryId: string) => void;
  /** Leave focus and restore the selection focus replaced. */
  clearFocus: () => void;
  taskStore: TaskStore | null;
  categoryStore: CategoryStore | null;
  /** Create or rename a category. The client owns the id, so both are one upsert. */
  saveCategory: (category: Category) => Promise<void>;
  deleteCategory: (category: Category) => Promise<void>;
  noteStore: NoteStore | null;
  projectStore: ProjectStore | null;
  projects: Array<Project>;
  saveProject: (project: Project) => Promise<void>;
  deleteProject: (project: Project) => Promise<void>;
  /**
   * Each loaded project's backlog, keyed by project id.
   *
   * Held here rather than in the drawer that draws it, because a backlog task is a task like any
   * other: it can be dragged onto a day, ticked, or deleted, and every one of those has to leave
   * the list it came from. While the drawer owned this state, the board could not even see those
   * tasks — `findTask` missed them, so a drag out of the drawer ended in nothing at all.
   */
  backlogs: Record<string, Task[]>;
  /** Fetch a project's unscheduled tasks; safe to call again for a refresh. */
  loadBacklog: (projectId: string) => Promise<void>;
  /** Projects with nothing local whose backlog is being pulled now. */
  backlogLoading: Record<string, boolean>;
  /** Projects with nothing local whose backlog could not be pulled. */
  backlogFailed: Record<string, boolean>;
  /**
   * True while the rows held for a project are only what happened to be local, with no pull having
   * answered: the project's own count is then the better number. Absent means trust the list.
   */
  backlogUnconfirmed: Record<string, boolean>;
  /** Send a task to a project's backlog: it keeps its identity and loses its week. */
  moveTaskToProject: (task: Task, projectId: string) => Promise<void>;
  /**
   * Passed through rather than wrapped in a store: history is read-only and server-derived, so
   * there is no local table for a store to sit in front of.
   */
  historyAdapter: IHistoryAdapter | null;

  /**
   * Passed through for the same reason as history, and one more: a share link has to be minted
   * by a server, so there is nothing an offline queue could usefully do with it. Null on a demo
   * or test board, which is what hides the Share control rather than offering a URL nobody could
   * open.
   */
  shareAdapter: IShareAdapter | null;
  /** Passed through like history and sharing: a reading of server-side data, with nothing local to cache. */
  insightsAdapter: IInsightsAdapter | null;
  /** Sending a bug report. Passed through: nothing is read back and nothing is cached. */
  feedbackAdapter: IFeedbackAdapter | null;
  /** Reading the release notes. Passed through: server-side data with nothing local to cache. */
  changelogAdapter: IChangelogAdapter | null;
  /** Registering this browser for push notifications. Passed through, like the release notes. */
  pushAdapter: IPushAdapter | null;
}

const DataContext = createContext<DataContextProps | undefined>(undefined);

interface DataProviderProps {
  children: ReactNode;
  taskAdapter?: ITaskAdapter | null;
  categoryAdapter?: ICategoryAdapter | null;
  noteAdapter?: INoteAdapter | null;
  projectAdapter?: IProjectAdapter | null;
  historyAdapter?: IHistoryAdapter | null;
  shareAdapter?: IShareAdapter | null;
  insightsAdapter?: IInsightsAdapter | null;
  feedbackAdapter?: IFeedbackAdapter | null;
  changelogAdapter?: IChangelogAdapter | null;
  pushAdapter?: IPushAdapter | null;
}

const DataProvider: React.FC<DataProviderProps> = ({
  children,
  taskAdapter = null,
  categoryAdapter = null,
  noteAdapter = null,
  projectAdapter = null,
  historyAdapter = null,
  shareAdapter = null,
  insightsAdapter = null,
  feedbackAdapter = null,
  changelogAdapter = null,
  pushAdapter = null,
}) => {
  const { currentWeek, thisWeek, layout } = useCalendar();
  const { settings } = useSettings();
  const dayjs = useDayJs();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [weekLoading, setWeekLoading] = useState(false);
  const [weekUnavailable, setWeekUnavailable] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [overLimitColumn, setOverLimitColumn] = useState<DayOfWeek | null>(null);
  const [escapeTask, setEscapeTask] = useState<Task | null>(null);
  const [estimatingDay, setEstimatingDay] = useState<DayOfWeek | null>(null);
  // Selection and focus travel together — see `CategoryFilterState`, which is where the
  // transitions live so they can be reasoned about without a provider around them.
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterState>(NO_CATEGORY_FILTER);

  const selectedCategories = categoryFilter.selected;
  const focusedCategory = categoryFilter.focus?.categoryId ?? null;

  const setSelectedCategories = useCallback((categories: string[]) => {
    setCategoryFilter(selectCategories(categories));
  }, []);

  const focusCategory = useCallback((categoryId: string) => {
    setCategoryFilter((current) => focusCategoryIn(current, categoryId));
  }, []);

  const clearFocus = useCallback(() => {
    setCategoryFilter(leaveFocus);
  }, []);

  const toggleFocusCategory = useCallback((categoryId: string) => {
    setCategoryFilter((current) => toggleFocus(current, categoryId));
  }, []);

  const taskStore = useMemo(() => new TaskStore(taskAdapter || undefined), [taskAdapter]);
  const categoryStore = useMemo(() => new CategoryStore(categoryAdapter || undefined), [categoryAdapter]);
  const eventStore = useMemo(() => new EventStore(), []);
  const noteStore = useMemo(() => new NoteStore(noteAdapter || undefined), [noteAdapter]);
  const projectStore = useMemo(() => new ProjectStore(projectAdapter || undefined), [projectAdapter]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [backlogs, setBacklogs] = useState<Record<string, Task[]>>({});
  const [backlogLoading, setBacklogLoading] = useState<Record<string, boolean>>({});
  const [backlogFailed, setBacklogFailed] = useState<Record<string, boolean>>({});
  const [backlogUnconfirmed, setBacklogUnconfirmed] = useState<Record<string, boolean>>({});
  const backlogReads = useRef<Record<string, number>>({});
  const [leftovers, setLeftovers] = useState<WeeklyTask[]>([]);
  const [leftoversLoaded, setLeftoversLoaded] = useState(false);

  const refreshLeftovers = useCallback(async (): Promise<WeeklyTask[]> => {
    if (!taskStore) {
      return [];
    }

    const found = await taskStore.leftovers();
    setLeftovers(found);
    setLeftoversLoaded(true);

    return found;
  }, [taskStore]);

  useEffect(() => {
    refreshLeftovers();
  }, [refreshLeftovers]);

  const [lastWeekSummary, setLastWeekSummary] = useState<WeekSummary | null>(null);

  // The week before this one, by the calendar rather than by what is on screen: "last week" in
  // the review means the same thing whichever week the board happens to be showing.
  const lastWeek = weekCodeToDate(thisWeek).subtract(1, "week").format("GGGG[w]WW");

  const refreshLastWeekSummary = useCallback(async (): Promise<WeekSummary | null> => {
    if (!taskStore) {
      return null;
    }

    const summary = await taskStore.weekSummary(lastWeek);
    setLastWeekSummary(summary);

    return summary;
  }, [taskStore, lastWeek]);

  /**
   * Keep the line honest as the review acts.
   *
   * Only for tasks of the week the line describes, and only in the direction the numbers can
   * move: a task ticked off leaves `left` for `done`, one carried out leaves it for `moved`, and
   * one deleted simply leaves. Never below zero — a stale copy from storage may already be a
   * step ahead of what this tab has done.
   */
  const adjustLastWeekSummary = (task: Task, delta: Partial<Omit<WeekSummary, "week">>) => {
    const weekly = task instanceof WeeklyTask ? task : null;

    if (!weekly || weekly.weekCode !== lastWeek) {
      return;
    }

    setLastWeekSummary((previous) => previous && ({
      ...previous,
      done: Math.max(0, previous.done + (delta.done ?? 0)),
      moved: Math.max(0, previous.moved + (delta.moved ?? 0)),
      left: Math.max(0, previous.left + (delta.left ?? 0)),
    }));
  };

  /**
   * A task stops being outstanding the moment it is ticked, deleted or moved.
   *
   * Applied to every one of those actions rather than only the ones the review triggers: ticking
   * a past-week task off on the board settles it just as much, and the badge has to agree.
   */
  const dropLeftover = (id: string) => {
    setLeftovers((previous) => previous.filter((leftover) => leftover.id !== id));
  };

  const refreshProjects = useCallback(async () => {
    if (projectStore) {
      setProjects(await projectStore.list());
    }
  }, [projectStore]);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  const refreshCategories = useCallback(async () => {
    if (categoryStore) {
      setCategories(await categoryStore.list());
    }
  }, [categoryStore]);

  // A pull can take seconds and the week can change meanwhile. Everything that reads a week goes
  // through these two, so an answer for a week no longer on screen is dropped rather than shown
  // under the new week's header.
  const currentWeekRef = useRef(currentWeek);
  currentWeekRef.current = currentWeek;

  // Which week has had a `list` or a post-pull events read land since the week's first local read
  // started: that local read is older, and must not overwrite it if it lands late.
  const tasksListed = useRef<string | null>(null);
  const eventsListed = useRef<string | null>(null);
  const weekReads = useRef(0);

  const readWeek = useCallback(async (week: string): Promise<void> => {
    // The last read asked for the week on screen is the one that speaks for it: an older pull
    // failing does not put the notice up over a newer one in flight, and its rows do not replace
    // newer ones. A read for a week already left, by something that was awaiting when the week
    // changed, still runs but takes no number, or it would silence the read that counts.
    const read = currentWeekRef.current === week ? ++weekReads.current : null;
    const speaks = () => read === weekReads.current && currentWeekRef.current === week;

    try {
      const rows = await taskStore.list(week);

      if (!speaks()) {
        return;
      }

      tasksListed.current = week;
      setTasks(rows);
      setWeekLoading(false);
      setWeekUnavailable(taskStore.weekState(week) !== "held" && !rows.some((row) => row.taskType === "weekly"));
    } catch (error) {
      if (speaks()) {
        setWeekLoading(false);
      }

      throw error;
    }
  }, [taskStore]);

  const readEvents = useCallback(async (week: string): Promise<void> => {
    const rows = await eventStore.list(week);

    if (currentWeekRef.current === week) {
      eventsListed.current = week;
      setEvents(rows);
    }
  }, [eventStore]);

  /*
   * Read the week again from the server, now: after an import, and from the refresh button.
   *
   * The stores pull at most once every five minutes, which is exactly wrong when someone has
   * just asked. Queued edits go first, so the answer includes them rather than overwriting what
   * is on screen with the server's older copy; offline, that send does nothing and the board is
   * read from what it holds. Events last, because the task pull is what writes them.
   */
  const reloadBoard = async () => {
    try {
      await taskStore?.syncPendingChanges();
    } catch {
      // The queue retries on its own; a refresh must still read what there is.
    }

    BaseStore.resetThrottle("tasks", "categories", "projects");

    if (categoryStore) {
      setCategories(await categoryStore.list());
    }

    if (taskStore) {
      await readWeek(currentWeek);
    }

    await readEvents(currentWeek);
  };

  const saveCategory = async (category: Category) => {
    if (!categoryStore) {
      return;
    }

    const before = categories.find((held) => held.id === category.id) ?? null;

    await categoryStore.update(category);
    await refreshCategories();

    // New event keywords re-file the week's calendar events (#36), and it is the server that
    // does the filing — so send the write now rather than whenever the queue next drains, then
    // read the week back. Offline, the flush does nothing and the events follow at the next sync.
    if (!sameKeywords(before?.eventKeywords ?? null, category.eventKeywords) && taskStore) {
      await categoryStore.syncPendingChanges();
      BaseStore.resetThrottle("tasks");
      await readWeek(currentWeek);
      await readEvents(currentWeek);
    }
  };

  const deleteCategory = async (category: Category) => {
    if (!categoryStore) {
      return;
    }

    await categoryStore.delete(category);
    await refreshCategories();

    // Tasks are not deleted with it — the column drops to `category_id: null` server-side — so
    // the week is read again. Without this the board keeps colouring tasks by a category that no
    // longer exists until the next reload, and the filter offers a row that matches nothing.
    if (taskStore) {
      // Its keywords stop filing events (#36); the server sends those back to their calendar's
      // category when the delete reaches it, so send it now and read the week's events again.
      if ((category.eventKeywords ?? []).length > 0) {
        await categoryStore.syncPendingChanges();
        BaseStore.resetThrottle("tasks");
      }

      await readWeek(currentWeek);
      await readEvents(currentWeek);
    }

    // A filter or focus pointing at it would otherwise hide the whole board behind a category
    // that is gone, with no row left to click to undo it.
    setCategoryFilter((current) => forgetCategory(current, category.id));
  };

  const saveProject = async (project: Project) => {
    await projectStore.update(project);
    await refreshProjects();
  };

  const deleteProject = async (project: Project) => {
    await projectStore.delete(project);
    await refreshProjects();

    // Its tasks are not deleted with it — they lose their project and become ordinary Some day
    // tasks — so the list goes and the board is read again, or they would be in neither place
    // until the next reload.
    setBacklogs((prev) => {
      const { [project.id]: removed, ...rest } = prev;
      return rest;
    });

    if (taskStore) {
      await readWeek(currentWeek);
    }
  };

  useEffect(() => {
    let superseded = false;
    const state = taskStore.weekState(currentWeek);

    tasksListed.current = null;
    eventsListed.current = null;
    setWeekLoading(state === "fetching");
    // Left to the read below: it can see whether anything local stands in for the week.
    setWeekUnavailable(false);

    // What this browser holds goes on screen at once, then the pull refreshes it behind that.
    void taskStore.cached(currentWeek).then((rows) => {
      if (!superseded && tasksListed.current === null) {
        setTasks(rows);
      }
    });
    void eventStore.list(currentWeek).then((rows) => {
      if (!superseded && eventsListed.current === null) {
        setEvents(rows);
      }
    });

    // Events again after the tasks: the task pull is what writes the week's events, so a calendar
    // removed since would otherwise stay on screen until something else read them again.
    const tasksPulled = readWeek(currentWeek);

    void tasksPulled
      .catch(() => undefined)
      .then(() => readEvents(currentWeek));

    if (categoryStore) {
      categoryStore.list().then((dbCategories) => {
        setCategories(dbCategories);
      });
    }

    return () => {
      superseded = true;
    };
  }, [taskStore, categoryStore, eventStore, readWeek, readEvents, currentWeek, selectedCategories]);

  /*
   * The connection came back while the board is saying a week could not reach it. Only on the way
   * back: subscribing reports the current state at once, and a pull that has just failed while
   * reachable is not worth repeating on the spot.
   */
  useEffect(() => {
    if (!weekUnavailable) {
      return undefined;
    }

    let wasReachable = true;

    return subscribeToConnectivity((reachable) => {
      if (reachable && !wasReachable) {
        void readWeek(currentWeek).then(() => readEvents(currentWeek));
      }

      wasReachable = reachable;
    });
  }, [weekUnavailable, readWeek, readEvents, currentWeek]);

  /*
   * Another tab's leader has just synced, so what is on screen here is older than the database
   * underneath it.
   *
   * A local re-read, deliberately — no `resetThrottle`, no pull. The leader has already been to
   * the server; a follower going too would be a second request for an answer the shared database
   * already holds, from the tab that was specifically told not to talk to the server.
   */
  useEffect(() => {
    return subscribeToTabMessages((message) => {
      if (message.kind !== "changed") {
        return;
      }

      if (taskStore) {
        void readWeek(currentWeek);
      }

      if (categoryStore) {
        void categoryStore.list().then(setCategories);
      }

      // The leader may have dropped events with a removed calendar (see calendarFence.ts).
      void readEvents(currentWeek);
    });
  }, [taskStore, categoryStore, readWeek, readEvents, currentWeek]);

  /*
   * The board came back into view, or has sat on screen for a while: read it again from the
   * server. Through a ref, so the listener is installed once and still calls the reload that
   * knows the week currently on screen.
   */
  const reloadBoardRef = useRef(reloadBoard);
  reloadBoardRef.current = reloadBoard;

  useEffect(() => watchForReturn(() => {
    void reloadBoardRef.current().catch(() => undefined);
  }), []);

  /*
   * A calendar was added, re-filed or removed elsewhere. The fence has already lifted the pull
   * throttle; re-reading the week pulls it, and the pull drops the stale events.
   */
  useEffect(() => {
    return subscribeToCalendarChanges(() => {
      if (!taskStore) {
        return;
      }

      void readWeek(currentWeek).then(() => readEvents(currentWeek));
    });
  }, [taskStore, readWeek, readEvents, currentWeek]);

  const findTask = (taskId: string) => {
    return tasks.find((task) => task.id === taskId)
      ?? Object.values(backlogs).flat().find((task) => task.id === taskId)
      ?? null;
  };

  /**
   * Where a task lives once it has changed: the board, a project's backlog, or neither.
   *
   * A task with no week and a project is a backlog task, and everything else the board can show
   * is a board task — so one write can move a task from one list to the other, and both lists
   * have to be told. Every mutation below routes through here rather than calling `setTasks`
   * with its own idea of the rules, which is how a task dragged into a project used to stay in
   * the Some day column as well as appearing in the drawer.
   */
  const isBacklogTask = (task: Task): boolean => (
    task.taskType === "someday" && task.belongsToProject
  );

  const applyTaskChanges = (updated: Task[]) => {
    if (updated.length === 0) {
      return;
    }

    const byId = new Map(updated.map((task) => [task.id, task]));

    setTasks((prevTasks) => mergeTaskChanges(prevTasks, updated, currentWeek, isBacklogTask));

    updated.filter(isBacklogTask).forEach((task) => {
      const projectId = task.projectId as string;

      if (backlogFailed[projectId]) {
        setBacklogUnconfirmed((prev) => ({ ...prev, [projectId]: prev[projectId] ?? true }));
      }
    });

    setBacklogs((prevBacklogs) => {
      const next: Record<string, Task[]> = {};

      // Dropped from every list first: a task that changed project must not be left behind in
      // the one it came from.
      Object.entries(prevBacklogs).forEach(([projectId, list]) => {
        next[projectId] = list.filter((task) => !byId.has(task.id));
      });

      updated.filter(isBacklogTask).forEach((task) => {
        const projectId = task.projectId as string;

        // A backlog nobody has opened is not filled in here: it is fetched whole when it is. One
        // that was opened and could not be fetched has no fetch coming, so a task added to it
        // offline starts the list.
        if (next[projectId] === undefined && !backlogFailed[projectId]) {
          return;
        }

        next[projectId] = [...(next[projectId] ?? []), task].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      });

      return next;
    });
  };

  const loadBacklog = useCallback(async (projectId: string): Promise<void> => {
    if (!projectStore) {
      return;
    }

    const hold = (rows: Task[]) => setBacklogs((prev) => ({ ...prev, [projectId]: rows }));
    const unconfirmed = () => setBacklogUnconfirmed((prev) => ({ ...prev, [projectId]: prev[projectId] ?? true }));

    // A double Retry, or a collapse and re-expand: only the last call asked gets to say anything,
    // or the first to land would clear the skeleton and a slow failure would undo a later success.
    const read = (backlogReads.current[projectId] ?? 0) + 1;
    backlogReads.current[projectId] = read;
    const latest = () => backlogReads.current[projectId] === read;

    try {
      // `id in backlogs` is what tells the badge to count the list rather than trust the number the
      // project arrived with. So it is set only by rows or by a pull that answered: a failure with
      // nothing local must not turn a badge of 5 into 0.
      const local = await projectStore.cachedBacklog(projectId);

      if (!latest()) {
        return;
      }

      if (local.length > 0) {
        hold(local);
        unconfirmed();
      } else {
        setBacklogFailed((prev) => ({ ...prev, [projectId]: false }));

        if (projectStore.canSync("project")) {
          setBacklogLoading((prev) => ({ ...prev, [projectId]: true }));
        }
      }

      const refreshed = await projectStore.refreshBacklog(projectId);
      const rows = await projectStore.cachedBacklog(projectId);

      if (!latest()) {
        return;
      }

      if (refreshed || rows.length > 0) {
        hold(rows);
      }

      if (refreshed) {
        setBacklogUnconfirmed((prev) => ({ ...prev, [projectId]: false }));
      } else if (rows.length > 0) {
        unconfirmed();
      }

      // Rows held by a normal local read stay quiet. Rows a task added since the failure put there
      // do not make up for what never arrived, so a failure already showing stays.
      setBacklogFailed((prev) => ({
        ...prev,
        [projectId]: !refreshed && (rows.length === 0 || !!prev[projectId]),
      }));
    } finally {
      if (latest()) {
        setBacklogLoading((prev) => ({ ...prev, [projectId]: false }));
      }
    }
  }, [projectStore]);

  const addTask = (task: WeeklyTask | SomedayTask): boolean => {
    if (!taskStore) {
      return false;
    }

    // Checked before the write, against the column as it stands, so the answer does not depend on
    // the store having caught up. One more than the limit is over; being level with it is full.
    const column: DayOfWeek = task instanceof WeeklyTask ? (task.dayOfWeek ?? "0") : "someday";
    const before = tasks.filter((held) => (
      `${held.dayOfWeek}` === column && !held.completed && !isBacklogTask(held)
    )).length;

    const overLimit = settings.hardLimits && !isBacklogTask(task)
      && exceedsLimit(before + 1, columnLimit(column, settings));

    if (overLimit) {
      setOverLimitColumn(column);
    }

    // Set default properties
    if (task instanceof WeeklyTask) {
      task.weekCode = task.weekCode ?? currentWeek;
      // Count tasks in the same day for default order
      const sameDayTasks = tasks.filter((t) =>
        t instanceof WeeklyTask &&
        (t.dayOfWeek ?? null) === task.dayOfWeek
      );
      task.order = task.order ?? sameDayTasks.length;
    } else if (task instanceof SomedayTask) {
      // A project's backlog is ordered on its own, not against the board's Some day list.
      const siblings = task.belongsToProject
        ? (backlogs[task.projectId as string] ?? [])
        : tasks.filter((t) => t instanceof SomedayTask);
      task.order = task.order ?? siblings.length;
    }

    taskStore.create(task).then((t) => {
      applyTaskChanges([t]);
    });

    return overLimit;
  };

  // No "already that count" check: a caller holds the copy it opened with, whose count may be long
  // out of date, and it knows better than that copy whether anything changed.
  const setNotesCount = (task: Task, count: number) => {
    // A copy of the same class, not a mutation: the board re-renders on a new object, and the
    // modal's copy of the task should not change under it.
    const counted = Object.assign(Object.create(Object.getPrototypeOf(task)), task, { notesCount: count }) as Task;

    applyTaskChanges([counted]);
  };

  const updateTask = (task: Task) => {
    if (!taskStore) {
      return;
    }
    taskStore.update(task).then((updatedTask) => {
      applyTaskChanges([updatedTask]);
    });
  };

  /**
   * Persist a set of tasks that changed together.
   *
   * A move re-indexes every sibling it displaced, and those writes only make sense as a unit:
   * sent one at a time, a dropped connection halfway through leaves the board holding an order
   * the server never saw in full. `putMany` queues them as a single batch upsert.
   */
  const updateTasks = (updated: Task[]) => {
    if (!taskStore || updated.length === 0) {
      return;
    }

    const byId = new Map(updated.map((task) => [task.id, task]));

    taskStore.putMany(updated).then(() => {
      applyTaskChanges([...byId.values()]);
    });
  };

  /**
   * Send a task to a project's backlog.
   *
   * The same upsert every other move is: the task keeps its id, loses its week, and gains the
   * project. It also takes the project's category when the project has one — that is the rule
   * the backend enforces anyway (a project's category is the authority for its tasks), and
   * waiting for a pull to show it would mean a task that changes colour a second after landing.
   */
  const moveTaskToProject = async (task: Task, projectId: string): Promise<void> => {
    if (!taskStore) {
      return;
    }

    const project = projects.find((candidate) => candidate.id === projectId) ?? null;

    const moved = new SomedayTask({
      ...task,
      projectId,
      categoryId: project?.categoryId ?? task.categoryId,
    });

    moved.order = await taskStore.nextBacklogOrder(projectId);

    const stored = await taskStore.update(moved);

    dropLeftover(stored.id);
    applyTaskChanges([stored]);
  };

  const completeTask = (task: Task) => {
    // Read before the write: `completedAt` is what says whether the week's numbers move.
    const wasOpen = !task.completedAt;

    task.completedAt = dayjs();
    updateTask(task);
    dropLeftover(task.id);

    if (wasOpen) {
      adjustLastWeekSummary(task, { done: 1, left: -1 });
    }
  };

  const uncompleteTask = (task: Task) => {
    task.completedAt = null;
    updateTask(task);

    // Unticking a task in a week that has ended makes it outstanding again — the badge would
    // otherwise stay one short until the next reload.
    const weekly = task instanceof WeeklyTask ? task : null;

    if (weekly && weekly.weekCode < thisWeek) {
      setLeftovers((previous) => (
        previous.some((leftover) => leftover.id === weekly.id) ? previous : [...previous, weekly]
      ));
    }

    adjustLastWeekSummary(task, { done: -1, left: 1 });
  };

  const deleteTask = (task: Task, reason?: string) => {
    if (!taskStore) {
      return;
    }
    taskStore.delete(task, reason).then(() => {
      setTasks((prevTasks) => prevTasks.filter((prevTask) => prevTask.id !== task.id));
      setBacklogs((prevBacklogs) => Object.fromEntries(
        Object.entries(prevBacklogs)
          .map(([projectId, list]) => [projectId, list.filter((t) => t.id !== task.id)]),
      ));
    });

    dropLeftover(task.id);

    if (!task.completedAt) {
      adjustLastWeekSummary(task, { left: -1 });
    }
  };

  /**
   * The five-second undo, made whole.
   *
   * Re-upserting the same id revives it — the write path treats an upsert against a soft-deleted
   * row as a restore, and the queue keeps the delete and this in order, so the server sees the
   * same sequence the user did. The row goes back into the review as well: an undo that left the
   * list one short would look like the delete had half happened.
   */
  const restoreTask = (task: Task) => {
    updateTask(task);

    if (!task.completedAt) {
      adjustLastWeekSummary(task, { left: 1 });
    }
  };

  const restoreLeftover = (task: WeeklyTask) => {
    restoreTask(task);

    setLeftovers((previous) => (
      previous.some((leftover) => leftover.id === task.id) ? previous : [...previous, task]
    ));
  };

  const moveTask = (
    task: Task,
    toDay: DayOfWeek,
    toOrder: number | null
  ) => {
    // If the task is completed, we don't allow reordering
    if (task.completedAt !== null) {
      if (task instanceof WeeklyTask && task.dayOfWeek !== toDay) {
        // Only allow moving to different day, keeping it at the end
        // Create a new WeeklyTask with the updated day
        const updatedTask = new WeeklyTask({
          ...task,
          dayOfWeek: toDay
        });
        updateTask(updatedTask);
      }
      return;
    }

    // Handle task movement based on task type and destination
    if (task instanceof WeeklyTask) {
      // Moving a WeeklyTask between days
      const isChangingToSomeday = toDay === 'someday';

      if (isChangingToSomeday) {
        // Same id, different bucket. This used to be a delete followed by a create, which gave
        // the task a new identity and dropped its history with it — the defect the merged
        // `tasks` table exists to remove. A move is now just an upsert with no week.
        const convertedTask = new SomedayTask({ ...task });

        const sourceTasksWithoutMoved = tasks.filter((t) =>
          t.taskType === 'weekly' &&
          t instanceof WeeklyTask &&
          t.weekCode === task.weekCode &&
          t.dayOfWeek === task.dayOfWeek &&
          t.id !== task.id &&
          t.completedAt === null
        );

        const updatedTasks: Task[] = [];

        sourceTasksWithoutMoved.forEach((t, index) => {
          if (t.order !== index) {
            t.order = index;
            updatedTasks.push(t);
          }
        });

        const somedayTasks = tasks.filter((t) =>
          t.taskType === 'someday' &&
          t.completedAt === null
        );
        convertedTask.order = toOrder ?? somedayTasks.length;
        updatedTasks.push(convertedTask);

        updateTasks(updatedTasks);
        return;
      }

      // Moving between week days
      const tasksSourceDay = tasks.filter((t) =>
        t.taskType === 'weekly' &&
        t instanceof WeeklyTask &&
        t.weekCode === task.weekCode &&
        t.dayOfWeek === task.dayOfWeek &&
        t.completedAt === null
      );

      const tasksDestinationDay = tasks.filter((t) =>
        t.taskType === 'weekly' &&
        t instanceof WeeklyTask &&
        t.weekCode === task.weekCode &&
        t.dayOfWeek === toDay &&
        t.completedAt === null
      );

      const updatedTasks = [];

      if (task.dayOfWeek !== toDay) {
        // Moving to a different day
        const sourceTasksWithoutMoved = tasksSourceDay.filter((t) => t.id !== task.id);
        sourceTasksWithoutMoved.forEach((t, index) => {
          if (t.order !== index) {
            t.order = index;
            updatedTasks.push(t);
          }
        });

        const destinationTasksWithoutMoved = tasksDestinationDay.filter((t) => t.id !== task.id);
        const targetOrder = toOrder ?? destinationTasksWithoutMoved.length;

        destinationTasksWithoutMoved.forEach((t) => {
          if ((t.order ?? 0) >= targetOrder) {
            t.order = (t.order ?? 0) + 1;
            updatedTasks.push(t);
          }
        });

        // Create an updated copy of the task
        const updatedTask = new WeeklyTask({
          ...task,
          dayOfWeek: toDay,
          order: targetOrder
        });
        updatedTasks.push(updatedTask);
      } else {
        // Reordering within the same day. Sorted first: `toOrder` is a position on screen, and
        // the state array is in whatever order the tasks arrived in, not the order they are shown.
        const tasksWithoutMoved = tasksSourceDay
          .filter((t) => t.id !== task.id)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        const targetOrder = toOrder ?? tasksWithoutMoved.length;
        // Where it sits now, counted the same way: the stored `order` can have gaps, or count
        // tasks since finished, and comparing it to an index skipped moves that were real.
        const currentOrder = tasksWithoutMoved.filter((t) => (t.order ?? 0) < (task.order ?? 0)).length;

        if (currentOrder !== targetOrder) {
          const allTasks = [...tasksWithoutMoved];
          allTasks.splice(targetOrder, 0, task);
          allTasks.forEach((t, index) => {
            if (t.order !== index) {
              t.order = index;
              updatedTasks.push(t);
            }
          });
        }
      }

      const uniqueUpdatedTasks = updatedTasks.filter((t, i, self) =>
        self.findIndex(t2 => t2.id === t.id) === i
      );

      updateTasks(uniqueUpdatedTasks);
    } else if (task instanceof SomedayTask && toDay !== 'someday') {
      // Someday onto a day — again an upsert that keeps the id, not a delete and a create.
      const convertedTask = new WeeklyTask({
        ...task,
        weekCode: currentWeek,
        dayOfWeek: toDay
      });

      const somedayTasks = tasks.filter((t) =>
        t.taskType === 'someday' &&
        t.id !== task.id &&
        t.completedAt === null
      );

      const updatedTasks: Task[] = [];

      somedayTasks.forEach((t, index) => {
        if (t.order !== index) {
          t.order = index;
          updatedTasks.push(t);
        }
      });

      const weekDayTasks = tasks.filter((t) =>
        t.taskType === 'weekly' &&
        t instanceof WeeklyTask &&
        t.dayOfWeek === toDay &&
        t.completedAt === null
      );
      convertedTask.order = toOrder ?? weekDayTasks.length;
      updatedTasks.push(convertedTask);

      updateTasks(updatedTasks);
    } else if (task instanceof SomedayTask) {
      // Reordering someday tasks
      const somedayTasks = tasks.filter((t) =>
        t.taskType === 'someday' &&
        t.completedAt === null
      );

      // Sorted, and positions compared rather than stored orders, for the same reasons as a
      // day's reorder: the index is a position on screen.
      const tasksWithoutMoved = somedayTasks
        .filter((t) => t.id !== task.id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const targetOrder = toOrder ?? tasksWithoutMoved.length;
      const currentOrder = tasksWithoutMoved.filter((t) => (t.order ?? 0) < (task.order ?? 0)).length;

      if (currentOrder !== targetOrder) {
        const allTasks = [...tasksWithoutMoved];
        allTasks.splice(targetOrder, 0, task);

        const updatedTasks: Task[] = [];

        allTasks.forEach((t, index) => {
          if (t.order !== index) {
            t.order = index;
            updatedTasks.push(t);
          }
        });

        updateTasks(updatedTasks);
      }
    }
  };

  /**
   * Move a task out of the week it was left behind in.
   *
   * Not `moveTask`: that one re-indexes the siblings a drag displaced, and works from `tasks`,
   * which only ever holds the week being viewed. A leftover is by definition somewhere else, so
   * it lands at the end of its destination and nothing else has to shift.
   *
   * The board keeps it only if it landed in the week on screen — including the case where the
   * week on screen is the one the task just left.
   */
  const relocateTask = async (task: Task, target: TaskLocation): Promise<void> => {
    if (!taskStore) {
      return;
    }

    // Same id either way: a move is an upsert, never a delete and a create, or the task would
    // lose the history that explains where it has been.
    const moved = target.weekCode === null
      ? new SomedayTask({ ...task })
      : new WeeklyTask({ ...task, weekCode: target.weekCode, dayOfWeek: target.dayOfWeek ?? "0" });

    moved.order = await taskStore.nextOrder(target.weekCode, target.dayOfWeek);

    const stored = await taskStore.update(moved);

    dropLeftover(stored.id);
    applyTaskChanges([stored]);

    // Only a task that actually left its week was "moved" as far as the line is concerned — the
    // same rule the server applies when it reads the changelog.
    if (task instanceof WeeklyTask && task.weekCode !== target.weekCode && !task.completedAt) {
      adjustLastWeekSummary(task, { moved: 1, left: -1 });
    }
  };

  /**
   * Pull everything a past day is still holding into today.
   *
   * One gesture, and one queued write. Doing it task by task would put a dozen entries in the
   * outbox for what the user experienced as a single decision, and — since each would carry its
   * own position claim — a slow connection could leave the column half-recovered.
   *
   * They land at the end of today's column, in the order they were sitting in. Interleaving them
   * with today's own work would be the board rearranging a list the user wrote.
   */
  const recoverDay = async (dayOfWeek: DayOfWeek): Promise<void> => {
    if (!taskStore) {
      return;
    }

    // `tasks` is the unfiltered state — the same list exposed as `allTasks`. Recovery must not
    // depend on what the category filter happens to be showing.
    const stranded = recoverableTasks(tasks, dayOfWeek);

    if (stranded.length === 0) {
      return;
    }

    const todayDay = `${dayjs().isoWeekday()}` as DayOfWeek;
    let order = await taskStore.nextOrder(thisWeek, todayDay);

    const moved = stranded.map((task) => {
      const next = new WeeklyTask({ ...task, weekCode: thisWeek, dayOfWeek: todayDay });
      next.order = order++;

      return next;
    });

    await taskStore.putMany(moved);

    moved.forEach((task) => dropLeftover(task.id));
    applyTaskChanges(moved);

    stranded
      .filter((task): task is WeeklyTask => task instanceof WeeklyTask && task.weekCode !== thisWeek)
      .forEach((task) => adjustLastWeekSummary(task, { moved: 1, left: -1 }));
  };

  const estimateTask = (task: Task, minutes: number | null) => {
    const updated = task.taskType === "weekly"
      ? new WeeklyTask({ ...task, estimatedMinutes: minutes })
      : new SomedayTask({ ...task, estimatedMinutes: minutes });

    updateTask(updated);
  };

  const rescueTask = (task: Task, destination: RescueDestination): Promise<void> => {
    if (destination === "someday") {
      return relocateTask(task, { weekCode: null, dayOfWeek: null });
    }

    return relocateTask(task, {
      weekCode: thisWeek,
      dayOfWeek: destination === "thisWeek" ? "0" : ((task as WeeklyTask).dayOfWeek ?? "0"),
    });
  };

  /**
   * Copy a task into the same place, ready to be done again.
   *
   * The copy is unfinished and its subtasks are unticked whatever the original's state: a task is
   * duplicated in order to repeat the work, and a copy that arrives already crossed off would
   * have to be undone by hand before it was any use.
   */
  const duplicateTask = async (task: Task): Promise<void> => {
    if (!taskStore) {
      return;
    }

    const weekly = task instanceof WeeklyTask ? task : null;
    const fields = {
      ...task,
      id: newId(),
      completedAt: null,
      createdAt: null,
      updatedAt: null,
      subtasks: task.subtasks.map((subtask) => ({ ...subtask, completed: false })),
    };

    const copy = weekly
      ? new WeeklyTask({ ...fields, weekCode: weekly.weekCode, dayOfWeek: weekly.dayOfWeek })
      : new SomedayTask(fields);

    copy.order = !weekly && task.belongsToProject
      ? await taskStore.nextBacklogOrder(task.projectId as string)
      : await taskStore.nextOrder(weekly ? weekly.weekCode : null, weekly ? weekly.dayOfWeek : null);

    const stored = await taskStore.create(copy);

    applyTaskChanges([stored]);
  };

  const memoizedTasks = useMemo(() => {
    const visible = tasks.filter(t => matchesCategorySelection(t.categoryId, selectedCategories));

    /*
     * *(rt §4)* Ticking a task leaves it exactly where it was written, unless the user has asked
     * otherwise.
     *
     * Sending it to the bottom destroys spatial memory: the card someone has been looking at all
     * morning jumps, and every card below it shifts up — at the one moment the board should be
     * quiet. To-do and done in separate spaces is still a real preference, so it is a setting
     * rather than a verdict; it simply is not the default any more.
     */
    if (!settings.completionResort) {
      return visible.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }

    return visible.sort((a, b) => {
      // First sort by completion status
      if (a.completedAt === null && b.completedAt !== null) return -1;
      if (a.completedAt !== null && b.completedAt === null) return 1;

      // Then sort completed tasks by completion date
      if (a.completedAt && b.completedAt) {
        return dayjs(a.completedAt).isBefore(dayjs(b.completedAt)) ? -1 : 1;
      }

      // Sort incomplete tasks by order
      return (a.order ?? 0) > (b.order ?? 0) ? 1 : -1;
    });
  }, [tasks, selectedCategories, settings.completionResort]);

  const memoizedEvents = useMemo(() => {
    return events
      .filter(e => matchesCategorySelection(e.categoryId, selectedCategories))
      .sort(Event.byTime);
  }, [events, selectedCategories]);

  return (
    <DataContext.Provider
      value={{
        tasks: memoizedTasks,
        allTasks: tasks,
        overLimitColumn,
        clearOverLimit: () => setOverLimitColumn(null),
        reloadBoard,
        weekLoading,
        weekUnavailable,
        findTask,
        addTask,
        updateTask,
        setNotesCount,
        completeTask,
        uncompleteTask,
        moveTask,
        rescueTask,
        relocateTask,
        duplicateTask,
        leftovers,
        leftoversLoaded,
        refreshLeftovers,
        lastWeekSummary,
        refreshLastWeekSummary,
        restoreLeftover,
        restoreTask,
        deleteTask,
        escapeTask,
        openEscape: setEscapeTask,
        clearEscape: () => setEscapeTask(null),
        estimatingDay,
        startEstimating: setEstimatingDay,
        stopEstimating: () => setEstimatingDay(null),
        estimateTask,
        events: memoizedEvents,
        categories,
        selectedCategories,
        setSelectedCategories,
        focusedCategory,
        focusCategory,
        toggleFocusCategory,
        clearFocus,
        taskStore,
        categoryStore,
        saveCategory,
        deleteCategory,
        noteStore,
        historyAdapter,
        shareAdapter,
        insightsAdapter,
        feedbackAdapter,
        changelogAdapter,
        pushAdapter,
        recoverDay,
        projectStore,
        projects,
        saveProject,
        deleteProject,
        backlogs,
        loadBacklog,
        backlogLoading,
        backlogFailed,
        backlogUnconfirmed,
        moveTaskToProject,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error("useData must be used within a DataProvider");
  }
  return context;
};

export { DataContext, DataProvider, useData };
