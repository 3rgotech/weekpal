import Task from "../data/task";

/**
 * A task that sits in a project's backlog: unscheduled, and held by a project.
 *
 * Not the same as `belongsToProject`. A task pulled out of a backlog into a day keeps its project
 * and is a normal task of that day, counted by its limit, its progress, its leftovers and its
 * strike. Only the unscheduled one was never promised a day.
 */
export function isBacklogTask(task: Task): boolean {
    return task.taskType === "someday" && task.belongsToProject;
}
