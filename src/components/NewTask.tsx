import React, { useRef, useState } from "react";
import { useData } from "../contexts/DataContext";
import { useSettings } from "../contexts/SettingsContext";
import { useTaskModal } from "../contexts/TaskModalContext";
import Task, { SomedayTask } from "../data/task";
import { DayOfWeek } from "../types";
import IconButton from "./IconButton";
import { useCalendar } from "../contexts/CalendarContext";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

interface NewTaskProps {
  /** Which bucket on the board the task lands in. Absent for a project's backlog, which is not
      one of the board's buckets — it has no week at all. */
  dayOfWeek?: DayOfWeek;
  /** Set in the projects drawer: the new task joins this project's backlog. */
  projectId?: string;
}

const NewTask = ({ dayOfWeek, projectId }: NewTaskProps) => {
  const { currentWeek } = useCalendar();
  const { addTask, projects } = useData();
  const { settings } = useSettings();
  const { open } = useTaskModal();
  const { t } = useTranslation();
  const [creatingNewTask, setCreatingNewTask] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  // The input is gone by now, and focus would fall to the page, outside any panel the row sits in.
  // A second Escape has to reach that panel. Focus landing here normally arms the input, but it
  // also comes back unasked, when a dialog closes or the window regains focus, and someone who
  // just cancelled should not find the input open again. So it stays off until they Tab or tap.
  React.useEffect(() => {
    if (!creatingNewTask && cancelled.current) {
      addButtonRef.current?.focus();
    }
  }, [creatingNewTask]);

  /**
   * Closes the input and keeps what was typed in it.
   *
   * A click elsewhere is rarely a decision to throw a title away, so it is still there when the
   * input is opened again. It goes when the task is added, or on Escape.
   */
  const handleCancel = () => {
    setCreatingNewTask(false);
  };

  const discard = () => {
    setCreatingNewTask(false);
    setInputValue("");
  };

  const handleSubmit = () => {
    if (inputValue.trim()) {
      // A backlog task is a task with no week that names a project. It takes the project's
      // category straight away, which is the rule the backend applies anyway.
      const project = projectId ? projects.find((p) => p.id === projectId) ?? null : null;

      const task = projectId
        ? new SomedayTask({
          title: inputValue,
          projectId,
          categoryId: project?.categoryId ?? null,
        })
        : Task.create(
          dayOfWeek === "someday" ? "someday" : "weekly",
          {
            title: inputValue,
            weekCode: currentWeek,
            dayOfWeek,
          }
        );
      if (task) {
        const limitPrompted = addTask(task);
        discard();

        if (settings.openEditorOnCreate) {
          // Two dialogs at once would leave the limit prompt fighting the editor for the screen.
          if (!limitPrompted) {
            open(task);
          }
        } else {
          setTimeout(() => {
            setCreatingNewTask(true);
          }, 100);
        }
      }
    }
  };

  const handleFocusOut = (e: React.FocusEvent) => {
    /*
     * Focus going nowhere is not focus going elsewhere. iOS never focuses a tapped button, so
     * tapping "+" blurs the input with no `relatedTarget` — and cancelling here unmounted the
     * button before its click arrived, so the task was never added. A tap that really is
     * outside still closes the input, through the mousedown listener below.
     */
    if (e.relatedTarget === null && inputValue.trim()) {
      return;
    }

    // Check if the next focused element is outside our component
    if (!wrapperRef.current?.contains(e.relatedTarget as Node)) {
      handleCancel();
    }
  };

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        handleCancel();
      }
    };

    if (creatingNewTask) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [creatingNewTask]);

  return (
    <li className="list-none">
      <div
        ref={wrapperRef}
        className={clsx(
          "flex w-full items-center gap-2 rounded-lg border px-3 min-h-[34px] transition-colors",
          creatingNewTask
            ? "border-wp-accent bg-wp-card"
            : "border-wp-border hover:border-wp-border-strong hover:bg-wp-card-hover",
        )}
        onFocusCapture={() => {
          if (!creatingNewTask && !cancelled.current) setCreatingNewTask(true);
        }}
        onBlurCapture={handleFocusOut}
      >
        {creatingNewTask ? (
          <>
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              autoFocus
              // A draft coming back is carried on from its end, not from its first letter.
              onFocus={(e) => {
                const end = e.currentTarget.value.length;
                e.currentTarget.setSelectionRange(end, end);
              }}
              placeholder={t("main.add_new_task")}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  // Cancels this input only, not a panel it happens to sit in.
                  e.stopPropagation();
                  cancelled.current = true;
                  discard();
                } else if (e.key === "Enter") {
                  handleSubmit();
                }
              }}
              className="w-full py-2 ring-0 outline-hidden bg-transparent text-[13px] font-medium text-wp-fg placeholder:text-wp-muted"
            />
            <IconButton
              icon="plus"
              onClick={handleSubmit}
              size="xs"
              tooltip={t("actions.add_task")}
              tooltipPosition="left"
            />
          </>
        ) : (
          <button
            ref={addButtonRef}
            type="button"
            className="flex w-full items-center gap-2 py-2 text-left text-[13px] font-medium text-wp-muted cursor-text"
            onClick={() => {
              cancelled.current = false;
              setCreatingNewTask(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                cancelled.current = false;
              }
            }}
          >
            <Plus size={14} aria-hidden="true" />
            {t("main.add_new_task")}
          </button>
        )}
      </div>
    </li>
  );
};

export default NewTask;
