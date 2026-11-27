import Task from "../data/task";
import { DayOfWeek } from "../types";
import { isBacklogTask } from "./backlog";
import { isPastDay } from "./recovery";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";

/**
 * When a day counts as finished.
 *
 * *(rt §3)* The diagonal is the rarest mark on the board and the only celebratory one, so what
 * earns it matters more than how it is drawn.
 *
 * **An empty day is done only once it is over.** A day with nothing in it has not been
 * finished, but a past one is closed: nothing can be added to it any more, so it is struck like
 * the others. Today and the days ahead stay clear, otherwise most people's Saturday would arrive
 * pre-congratulated. Without a date there is no way to tell, so an empty day is not done.
 *
 * A project's backlog does not count, for the same reason it never counts anywhere else: those
 * tasks were not promised this day. A task pulled out of a backlog into this day keeps its project
 * but is on the day all the same, so it counts: only an unscheduled one is left out.
 *
 * @see PROGRESS.md R8
 */
export function dayTasks(tasks: Task[], dayOfWeek: DayOfWeek): Task[] {
    return tasks.filter((task) => task.dayOfWeek === dayOfWeek && !isBacklogTask(task));
}

export function isDayDone(
    tasks: Task[],
    dayOfWeek: DayOfWeek,
    date: Dayjs | null = null,
    today: Dayjs = dayjs(),
): boolean {
    const owned = dayTasks(tasks, dayOfWeek);

    if (owned.length === 0) {
        return isPastDay(date, today);
    }

    return owned.every((task) => task.completed);
}

export { isBacklogTask };
