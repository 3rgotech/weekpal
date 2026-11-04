import Category from "../data/category";
import Event from "../data/event";
import Project from "../data/project";
import Task, { SomedayTask, WeeklyTask } from "../data/task";
import Note from "../data/note";
import HistoryEntry from "../data/history";
import { Weekday } from "../utils/week";

export type Theme = "light" | "dark" | "system";
export type Language = "en" | "fr";

export type SubtaskDisplay = "percentage" | "number" | "none";

/**
 * One checklist item on a task.
 *
 * Exactly the two fields the API validates (API-CONTRACT.md §4) and no more: subtasks are
 * stored as a JSON array on the task rather than as rows, so they carry no id of their own and
 * are addressed by position.
 */
export interface Subtask {
  title: string;
  completed: boolean;
}

/**
 * The named week layouts (R14). Names, not geometry: `compressed` stacks the days off into one
 * column, `classic` gives every day its own, `front` gives the first three days wide columns and
 * the rest a 2×2 grid, `rows` and `columns` put the days and *this week* in a two-row grid read
 * along the rows or down the columns. Must match `App\Support\BoardSettings::LAYOUT_PRESETS`.
 */
export type LayoutPreset = "compressed" | "classic" | "front" | "rows" | "columns";

export interface Settings {
  /**
   * Which version of the first-run tour this account has finished, or 0 for none.
   *
   * A number rather than a flag, at the same cost: a reworked tour can be offered again to
   * people who only ever saw the first one, and a bare boolean cannot tell "finished it" from
   * "finished the old one".
   */
  onboardingVersion: number;
  theme: Theme;
  language: Language;
  dayHeaderFormat: string;
  weekHeaderFormat: string;
  showCompletedTasks: boolean;
  showEvents: boolean;
  /**
   * Whether an event shows what else is known about it — who called it, where it is, and the
   * first couple of lines of its description.
   *
   * Off. A day column is narrow and an event is a fixed point to plan *around*, not the thing
   * being planned; three extra lines per event is the difference between seeing the shape of a
   * Tuesday and scrolling it.
   */
  expandEvents: boolean;
  /**
   * The days this user works, as ISO weekday numbers. Never empty — a board with no day
   * columns is not a board — and always ascending, whatever order they were picked in.
   */
  workingDays: Weekday[];
  /** Whether the days outside {@link Settings.workingDays} are drawn at all. */
  showNonWorkingDays: boolean;
  /** Which ISO weekday the seven columns open on. */
  weekStartsOn: Weekday;
  /**
   * How many tasks a day is expected to hold before it warns, or 0 for no limit.
   *
   * Soft throughout: nothing is refused or moved when a day goes past it.
   */
  dayCapacity: number;
  /**
   * Which categories count toward {@link Settings.dayCapacity}.
   *
   * Empty is every category, which is the default and what the limit meant before this existed.
   * Otherwise only these are counted — so a day can be capped at six work tasks without the
   * evening's hobbies pushing it over. `NO_CATEGORY_KEY` stands in for tasks with no category,
   * exactly as it does in the board's filter.
   */
  dayCapacityCategories: string[];
  /**
   * How many unfinished tasks Some day is expected to hold before it warns, or 0 for no limit.
   *
   * Its own number rather than {@link Settings.dayCapacity}: a shortlist you are not working
   * from yet holds a different amount than a Tuesday.
   */
  somedayLimit: number;
  /**
   * How many unfinished tasks the undated "this week" bucket holds before it warns, or 0 for no
   * limit. Its own number: what is claimed for the week but not yet given a day is neither a
   * day's work nor a shortlist.
   */
  thisWeekLimit: number;
  /**
   * Whether going past a limit has to be resolved, or only warns.
   *
   * Soft is the default and is what every limit did before this existed: the count colours and
   * nothing else happens. Hard adds the prompt the Some day limit was named for — make room, or
   * let something go.
   */
  hardLimits: boolean;
  /**
   * Whether ticking a task sends it to the bottom of its column.
   *
   * Off, so a finished task stays where it was written — moving it destroys spatial memory at
   * the one moment the board should be quiet. To-do and done in separate spaces is still a real
   * preference, which is why this exists at all.
   */
  completionResort: boolean;
  /**
   * Whether adding a task opens its editor. Off, so the input re-arms for the next task: capturing
   * several in a row is what it is for.
   */
  openEditorOnCreate: boolean;
  /**
   * How long a working day is, in hours, before anything is booked into it.
   *
   * 0 is the feature off. It is the denominator for measuring a day in hours rather than in
   * tasks — and it says nothing at all until tasks carry estimates.
   */
  workingDayHours: number;
  /** Reconciled with the API in contract §5; no UI reads it yet. */
  subtaskDisplay: SubtaskDisplay;
  /** The named week layout (R14). Pro: drawn only with a plan, kept regardless. */
  layoutPreset: LayoutPreset;
  /**
   * The morning briefing: a push notification on the chosen days, at the chosen time, saying
   * what the day holds. Pro, and off until asked for. Sent by the server, to every device the
   * user turned notifications on from.
   */
  briefingEnabled: boolean;
  /** ISO weekdays it is sent on. Never empty, like the working days. */
  briefingDays: Weekday[];
  /** "HH:MM", on a quarter hour — the server looks every fifteen minutes. */
  briefingTime: string;
  /** Whether a day with nothing planned still gets one. */
  briefingWhenEmpty: boolean;
  /**
   * Where the user is, as an IANA name. The server cannot know, and "8:00" means nothing without
   * it; the board sends the browser's own while the briefing is on. Null until then.
   */
  timezone: string | null;
}

export type DayOfWeek = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "someday";

/**
 * Where a task sits: an ISO week and a day within it, or neither.
 *
 * `weekCode: null` is Someday — the absence of a week, never a day value on its own. This is the
 * client's mirror of the invariant the tasks table enforces (API-CONTRACT.md §4b).
 */
export interface TaskLocation {
  weekCode: string | null;
  dayOfWeek: DayOfWeek | null;
}

export interface WeekTaskList {
  // 0 : this week
  "0": Array<Task>,
  // 1-7 : monday to sunday
  "1": Array<Task>,
  "2": Array<Task>,
  "3": Array<Task>,
  "4": Array<Task>,
  "5": Array<Task>,
  "6": Array<Task>,
  "7": Array<Task>,
  // someday
  "someday": Array<Task>,
}

export interface TaskList {
  [weekCode: string]: WeekTaskList;
}

export interface DataContextProps {
  tasks: Record<DayOfWeek, Task[]>;
  completeTask: (day: DayOfWeek, taskId: string) => void;
  uncompleteTask: (day: DayOfWeek, taskId: string) => void;
  deleteTask: (day: DayOfWeek, taskId: string) => void;
  currentWeekNumber: number;
}

export type CategoryColor = "red" | "orange" | "yellow" | "lime" | "green" | "emerald" | "teal" | "cyan" | "sky" | "blue" | "indigo" | "violet" | "purple" | "fuchsia" | "pink" | "rose";

/**
 * SYNC
 */

/**
 * One queued write, waiting to reach the backend.
 *
 * `entityId` is the record's UUID, so a queue entry can be matched to the row it describes
 * without a second lookup key. `attempts` and `lastError` exist so a permanently-failing entry
 * can be set aside rather than blocking everything behind it forever.
 */
export interface PendingChange {
  id: string;
  entityType: 'task' | 'category' | 'project' | 'note';
  entityId: string;
  /**
   * Set when one entry covers several records — a reorder, where the whole affected set has to
   * reach the server together or not at all. `entityId` is the first of them, so an entry can
   * still be matched to a record without special-casing.
   */
  entityIds?: string[];
  type: 'upsert' | 'delete';
  /** Snapshot needed to replay a delete after the local row is gone. */
  data?: Record<string, any>;
  /**
   * What this write claims to have changed, stamped when the user acted.
   *
   * The payload itself is read from the database at flush time — that is deliberate, and makes
   * the send self-healing — but the *claims* have to be stamped at the gesture. Stamping at
   * flush would date a fortnight of offline decisions to the moment the network came back,
   * which is the same instant for all of them and is nobody's idea of when they happened.
   *
   * Keys are logical fields, not columns: `position` covers week, day and order together.
   */
  dirty?: Record<string, string>;
  /**
   * The id of this gesture, so a retry cannot apply it twice.
   *
   * Minted when the entry is queued, not when it is sent, or a resend would carry a new id and
   * the dedupe would have nothing to recognise.
   */
  mutationId?: string;
  /** Which browser made the change — for conflict recovery, and for tie-breaks. */
  deviceId?: string;
  timestamp: number;
  attempts: number;
  lastError?: string;
  /** Set when the failure is permanent; the entry stops being retried. */
  deadLettered?: boolean;
}

/**
 * What the server did with one row of a write.
 *
 * `applied` — every claim landed. `partial` — some did, some lost to a newer write.
 * `rejected` — none did; the local copy is the stale one. `gone` — the task was purged, and the
 * client must delete its copy rather than helpfully recreating it.
 */
export interface TaskWriteResult {
  id: string;
  status: 'applied' | 'partial' | 'rejected' | 'gone';
  task: Record<string, any> | null;
  field_updated_at?: Record<string, string>;
  /** Fields that lost, each with the value that beat it. */
  superseded?: Record<string, { field: string; winner: any; at: string }>;
}

/** How the client should react to a failed request (API-CONTRACT.md §6). */
export type SyncFailureKind = 'transient' | 'permanent' | 'conflict' | 'unauthorized' | 'forbidden';

/**
 * STORES (local storage)
 */
/** Whether a week's empty columns can be believed. See `TaskStore.weekState`. */
export type WeekState = 'held' | 'fetching' | 'unavailable';

export interface ITaskStore {
  list(weekCode: string): Promise<Task[]>;
  /** What is held locally for the week, with no pull. */
  cached(weekCode: string): Promise<Task[]>;
  weekState(weekCode: string): WeekState;
  leftovers(): Promise<WeeklyTask[]>;
  weekSummary(weekCode: string): Promise<WeekSummary | null>;
  reload(task: Task | string): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  update(task: Task): Promise<Task>;
  delete(task: Task): Promise<void>;
}

export interface IEventStore {
  list(weekCode: string): Promise<Event[]>;
  reload(event: Event | string): Promise<Event | null>;
}

/**
 * Notes are always read for one task at a time, so every method is task-scoped — there is no
 * "all notes" view in the product and nothing needs one.
 */
export interface INoteStore {
  list(taskId: string): Promise<Note[]>;
  /** What is held locally for the task, with no pull. */
  cached(taskId: string): Promise<Note[]>;
  /** Pull the task's notes. False when they could not be brought up to date. */
  refresh(taskId: string): Promise<boolean>;
  reload(note: Note | string): Promise<Note | null>;
  create(note: Note): Promise<Note>;
  update(note: Note): Promise<Note>;
  delete(note: Note): Promise<void>;
}

export interface IProjectStore {
  list(): Promise<Project[]>;
  reload(project: Project | string): Promise<Project | null>;
  create(project: Project): Promise<Project>;
  update(project: Project): Promise<Project>;
  delete(project: Project): Promise<void>;
  /** A project's unscheduled tasks, which the week payload deliberately excludes. */
  backlog(projectId: string): Promise<Task[]>;
  /** What is held locally of the backlog, with no pull. */
  cachedBacklog(projectId: string): Promise<Task[]>;
  /** Pull the backlog. False when it could not be brought up to date. */
  refreshBacklog(projectId: string): Promise<boolean>;
}

export interface ICategoryStore {
  list(): Promise<Category[]>;
  reload(category: Category | string): Promise<Category | null>;
  create(category: Category): Promise<Category>;
  update(category: Category): Promise<Category>;
  delete(category: Category): Promise<void>;
}

/**
 * ADAPTERS (backend storage)
 *
 * `create` and `update` collapse into `upsert`, because the client owns identity and every
 * write carries a full representation — the backend decides whether that means insert or
 * update. `delete` takes an id rather than an entity, so a queued delete needs no live record.
 */

export interface WeekPayload { tasks: Task[]; events: Event[] }

/**
 * Unfinished tasks from weeks that have ended, and where that scope starts.
 *
 * `since` is the oldest week the server looked at — the plan's history window. Without it the
 * client could not tell "you have nothing older outstanding" from "your plan hides it", and so
 * could not safely drop the local rows the response leaves out.
 */
export interface LeftoverPayload { tasks: Task[]; since: string }

/**
 * What became of a week, in three numbers. *(rt §7)* One line above the review — "Last week:
 * 14 done, 5 moved." — and nothing more. `left` is the week's own leftovers, as a count.
 */
export interface WeekSummary {
  week: string;
  done: number;
  moved: number;
  left: number;
}

/**
 * What a write asserts, alongside the rows it carries.
 *
 * Separate from the tasks themselves because it describes the *gesture*: one device, one
 * mutation id, however many rows it happened to touch.
 */
export interface WriteIntent {
  dirty: Record<string, Record<string, string>>;
  mutationId?: string;
  deviceId?: string;
}

export interface ITaskAdapter {
  getWeek(weekCode: string): Promise<WeekPayload>;
  /** Everything still outstanding from weeks that have already ended. */
  leftovers(): Promise<LeftoverPayload>;
  /** How one week went: done, carried out of it, and still in it. */
  weekSummary(weekCode: string): Promise<WeekSummary>;
  upsert(task: Task, intent?: WriteIntent): Promise<TaskWriteResult>;
  /** Moves and reorders: the whole affected set in one request. */
  upsertMany(tasks: Task[], intent?: WriteIntent): Promise<TaskWriteResult[]>;
  /** `reason` is R20's escape hatch saying which door was taken. */
  delete(id: string, reason?: string): Promise<void>;
}

export interface IEventAdapter {
  getWeek(weekCode: string): Promise<Event[]>;
}

/**
 * A link handed out for one week.
 *
 * `unavailable_reason` is `revoked` | `expired` | `exhausted`, or null while the link works. The
 * public page deliberately cannot say which — telling a stranger apart would make the URL an
 * oracle — but the owner is signed in, so here it can.
 */
export interface WeekShare {
  id: string;
  week_number: string;
  url: string;
  has_password: boolean;
  expires_at: string | null;
  max_views: number | null;
  view_count: number;
  last_viewed_at: string | null;
  revoked_at: string | null;
  is_viewable: boolean;
  unavailable_reason: 'revoked' | 'expired' | 'exhausted' | null;
  created_at: string | null;
}

/**
 * What the account's history says about its habits.
 *
 * `has_enough_data` is stated by the server rather than inferred from empty arrays here: "we have
 * not watched you long enough" and "you have nothing to answer for" are different sentences that
 * would otherwise render identically.
 */
export interface AvoidanceReport {
  has_enough_data: boolean;
  moves: number;
  open: number;
  chronic: number;
  since: string;
  most_deferred: Array<{
    id: string;
    title: string;
    moves: number;
    week: string | null;
    category: string | null;
    color: string | null;
  }>;
  by_category: Array<{
    category: string | null;
    color: string | null;
    total: number;
    done: number;
    deferrals: number;
    completion: number;
  }>;
  longest_chains: Array<{ id: string; title: string; moves: number; planned_for: string; whole_week: boolean }>;
}

/**
 * One release note.
 *
 * `version` is null for everything written before the 1.0.0 tag — the board prints the date alone
 * in that case rather than inventing a number for a release that never had one.
 *
 * `body` is HTML, reduced server-side to an allowlist of tags before it is sent.
 */
export interface ChangelogEntry {
  id: number;
  version: string | null;
  title: string;
  description: string;
  body: string;
  publishedAt: string | null;
  /** True once the user has been shown it, or if it shipped before their account existed. */
  seen: boolean;
}

export interface IChangelogAdapter {
  /** In `locale` when given — the board's language, which can be ahead of the saved setting. */
  list(locale?: string): Promise<ChangelogEntry[]>;
  /** Records that every published entry has been seen. Idempotent. */
  markRead(): Promise<void>;
}

/** Registering this browser to receive the server's push notifications. */
export interface IPushAdapter {
  subscribe(subscription: PushSubscriptionJSON): Promise<void>;
  unsubscribe(endpoint: string): Promise<void>;
}

export interface IFeedbackAdapter {
  send(
    kind: 'bug' | 'idea',
    message: string,
    diagnostics: Record<string, string>,
    weekCode: string | null,
  ): Promise<void>;
}

/** Whether the one Pro teaser shows after a review, and the pattern it is about. */
export interface ProTeaserDecision {
  show: boolean;
  signature: string | null;
}

export type ProTeaserOutcome = "clicked" | "dismissed";

export interface IInsightsAdapter {
  /** Null when the account has no plan — "part of Pro" is not an error. */
  avoidance(weeks?: number): Promise<AvoidanceReport | null>;
  /** A Leftover Review of `week` closed; the server decides whether the teaser shows. */
  reviewed(week: string): Promise<ProTeaserDecision>;
  /** The person followed the teaser, or dismissed it. Ignoring it needs no call. */
  respond(signature: string, outcome: ProTeaserOutcome): Promise<void>;
}

export interface IShareAdapter {
  list(): Promise<WeekShare[]>;
  share(weekCode: string, options: { password?: string; expiresAt?: string; maxViews?: number }): Promise<WeekShare>;
  revoke(weekCode: string): Promise<void>;
}

export interface ICategoryAdapter {
  list(): Promise<Category[]>;
  upsert(category: Category): Promise<Category>;
  delete(id: string): Promise<void>;
}

/**
 * The account behind the board.
 *
 * `subscribed` is advisory: it decides what the UI offers, never what the API accepts. Every
 * paid write is checked again on the server, because a client can be told anything.
 */
export interface Account {
  id: number;
  name: string;
  subscribed: boolean;
}

export interface IAccountAdapter {
  get(): Promise<Account>;
}

/** What an import did, as the server counted it. */
export interface ImportSummary {
  imported: number;
  skipped: number;
  categories_created: number;
  /** Rows that had no usable date and arrived in Some day. */
  undated: number;
  /** Which column of the sheet was read as which field, for the summary to explain itself. */
  columns: Record<string, number>;
  /** Headings that matched no field, as written in the file. */
  unmatched: string[];
  /** True when nothing was written — the sheet was only counted. */
  dry_run: boolean;
}

export interface IImportAdapter {
  /** Count what an import would do, writing nothing. */
  preview(file: File): Promise<ImportSummary>;
  upload(file: File): Promise<ImportSummary>;
}

export interface ISettingsAdapter {
  get(): Promise<Settings>;
  /** Partial patch in, complete object out. */
  update(patch: Partial<Settings>): Promise<Settings>;
}

export interface IProjectAdapter {
  list(): Promise<Project[]>;
  upsert(project: Project): Promise<Project>;
  delete(id: string): Promise<void>;
  /** A project's unscheduled tasks, which the week payload deliberately excludes. */
  backlog(projectId: string): Promise<Task[]>;
}

export interface INoteAdapter {
  list(taskId: string): Promise<Note[]>;
  upsert(note: Note): Promise<Note>;
  /** Task-scoped, because the route is: a note id alone does not address a note. */
  delete(taskId: string, id: string): Promise<void>;
}

/**
 * Read-only by design: the changelog is written by the backend from the task writes it already
 * receives, so there is nothing for a client to push.
 */
export interface IHistoryAdapter {
  list(taskId: string): Promise<HistoryEntry[]>;
}
