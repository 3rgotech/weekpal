import React, { useState } from "react";
import { Button, Dropdown, Header, Label, Modal, Separator } from "@heroui/react";
import clsx from "clsx";
import {
  ArrowRight,
  Archive,
  CalendarArrowUp,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Copy,
  EllipsisVertical,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import Task from "../data/task";
import { useData } from "../contexts/DataContext";
import { useSettings } from "../contexts/SettingsContext";
import { useCalendar } from "../contexts/CalendarContext";
import useDayJs, { capitalised } from "../utils/dayjs";
import { availableMoves, dateTarget, isOnDay, moveDate, moveTarget, TaskMove } from "../utils/taskMoves";
import {
  MENU_HINT_CLASS,
  MENU_ICON_CLASS,
  MENU_POPOVER_CLASS,
  MENU_ROW_CLASS,
  MENU_SECTION_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
} from "../utils/menu";

const MOVE_LABELS: Record<TaskMove, string> = {
  today: "task.menu.today",
  tomorrow: "task.menu.tomorrow",
  nextMonday: "task.menu.next_monday",
  nextWeekSameDay: "task.menu.next_week",
  thisWeek: "task.menu.this_week",
  someday: "task.menu.some_day",
};

const MOVE_ICONS: Record<TaskMove, React.ComponentType<{ size?: number; className?: string }>> = {
  today: CalendarCheck,
  tomorrow: ArrowRight,
  nextMonday: CalendarArrowUp,
  nextWeekSameDay: CalendarPlus,
  thisWeek: CalendarRange,
  someday: Archive,
};

interface TaskMenuProps {
  task: Task;
  /** Called before any action — the modal saves what is typed, so the action sees it. */
  onBeforeAction?: () => void;
  /** Called after any action that settles the task — the modal uses it to close itself. */
  onAction?: () => void;
  size?: number;
  /** The trigger's own look, where it sits: a hit target on a phone row. */
  triggerClassName?: string;
  /**
   * A button that says "Actions" rather than a bare ⋮. The modal header has the room, and a lone
   * glyph beside the close button was easy to read past; a phone row has neither the room nor the
   * need, since the ⋮ there is the row's only control.
   */
  labelled?: boolean;
}

/**
 * The ⋮ menu on a task: where it can go, and what can be done to it.
 *
 * One component for both layouts. On a wide screen it hangs off the edit modal's header; on a
 * narrow one it sits on the row itself, where it is the only way to move a task — there is no
 * dragging on a phone, so a menu that merely listed destinations without acting on them would
 * leave a task stuck where it is.
 *
 * Each destination that is a date says which one — "Tomorrow · 25 Sep" — so the choice is made
 * against the calendar rather than against a mental count of days.
 *
 * The last destination is any date at all, chosen in a small dialog: the shortcuts above only
 * reach a week ahead, and a task put off to the 20th should get there in one move.
 */
const TaskMenu: React.FC<TaskMenuProps> = ({ task, onBeforeAction, onAction, size = 16, triggerClassName, labelled = false }) => {
  const { t } = useTranslation();
  const dayjs = useDayJs();
  const { relocateTask, duplicateTask, deleteTask } = useData();
  const { settings: { weekStartsOn } } = useSettings();
  const { dateOf } = useCalendar();

  const moves = availableMoves(task, dayjs(), weekStartsOn);

  // The date dialog: null while closed, else the date in the field, as "YYYY-MM-DD" or "".
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const today = dayjs().format("YYYY-MM-DD");
  const picked = pickedDate ? dayjs(pickedDate) : null;
  // Not the past, which is where leftovers come from, and not where the task already is.
  const canMove = picked !== null
    && picked.isValid()
    && pickedDate! >= today
    && !isOnDay(task, picked, weekStartsOn);

  const run = async (action: () => void | Promise<void>) => {
    onBeforeAction?.();
    await action();
    onAction?.();
  };

  return (
    <>
    <Dropdown>
      {labelled ? (
        // As tall as the close button beside it, so the header reads as one row of controls.
        <Dropdown.Trigger
          className="flex h-8 items-center gap-1 rounded-full border border-wp-border-strong pr-2 pl-3 text-[13px] font-semibold text-wp-fg-secondary cursor-pointer hover:bg-wp-track hover:text-wp-fg focus-visible:outline-2 focus-visible:outline-wp-accent"
        >
          {t("task.menu.actions")}
          <EllipsisVertical size={size} />
        </Dropdown.Trigger>
      ) : (
        <Dropdown.Trigger
          className={clsx(
            "cursor-pointer text-wp-fg-secondary hover:bg-wp-track rounded-md",
            triggerClassName ?? "p-0.5",
          )}
          aria-label={t("task.menu.open")}
        >
          <EllipsisVertical size={size} />
        </Dropdown.Trigger>
      )}
      <Dropdown.Popover placement="bottom end" className={MENU_POPOVER_CLASS}>
        <Dropdown.Menu aria-label={t("task.menu.open")}>
          <Dropdown.Section>
            <Header className={MENU_SECTION_LABEL_CLASS}>{t("task.menu.move")}</Header>
            {moves.map((move) => {
              const Icon = MOVE_ICONS[move];
              const date = moveDate(task, move, dayjs(), dateOf);

              return (
                <Dropdown.Item
                  key={move}
                  id={move}
                  className={MENU_ROW_CLASS}
                  textValue={t(MOVE_LABELS[move])}
                  onAction={() => run(() => relocateTask(task, moveTarget(task, move, dayjs(), weekStartsOn)))}
                >
                  <Icon size={16} className={MENU_ICON_CLASS} />
                  <Label>{t(MOVE_LABELS[move])}</Label>
                  {date && <span className={MENU_HINT_CLASS}>{date.format("D MMM")}</span>}
                </Dropdown.Item>
              );
            })}
            {/* Opens the dialog and nothing else: the task has not moved yet, so the editor
                this menu may hang off stays open until a date is confirmed. */}
            <Dropdown.Item
              id="pickDate"
              className={MENU_ROW_CLASS}
              textValue={t("task.menu.pick_date")}
              onAction={() => setPickedDate(dayjs().add(1, "day").format("YYYY-MM-DD"))}
            >
              <CalendarDays size={16} className={MENU_ICON_CLASS} />
              <Label>{t("task.menu.pick_date")}</Label>
            </Dropdown.Item>
          </Dropdown.Section>

          <Separator className={MENU_SEPARATOR_CLASS} />

          {/* No heading over these two: the separator already says "and now something else",
              and a second small-caps label in an eight-row menu is one too many. */}
          <Dropdown.Section aria-label={t("task.menu.actions")}>
            <Dropdown.Item
              id="duplicate"
              className={MENU_ROW_CLASS}
              textValue={t("task.menu.duplicate")}
              onAction={() => run(() => duplicateTask(task))}
            >
              <Copy size={16} className={MENU_ICON_CLASS} />
              <Label>{t("task.menu.duplicate")}</Label>
            </Dropdown.Item>
            <Dropdown.Item
              id="delete"
              variant="danger"
              className={clsx(MENU_ROW_CLASS, "text-wp-danger")}
              textValue={t("task.menu.delete")}
              onAction={() => run(() => deleteTask(task))}
            >
              <Trash2 size={16} className="shrink-0 text-wp-danger" />
              <Label>{t("task.menu.delete")}</Label>
            </Dropdown.Item>
          </Dropdown.Section>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
    <Modal isOpen={pickedDate !== null} onOpenChange={(open: boolean) => { if (!open) setPickedDate(null); }}>
      <Modal.Backdrop variant="blur">
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{t("task.menu.pick_date_title")}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-2">
              {/* The browser's own date field: a calendar on a desktop, the wheel or the
                  calendar sheet on a phone, and nothing of ours to keep in step with either. */}
              <input
                type="date"
                aria-label={t("task.menu.pick_date_label")}
                value={pickedDate ?? ""}
                min={today}
                onChange={(event) => setPickedDate(event.target.value)}
                className="h-[42px] w-full rounded-lg border border-wp-border-strong bg-wp-card px-3 text-[15px] font-medium text-wp-fg focus-visible:outline-2 focus-visible:outline-wp-accent"
              />
              {/* The weekday, which the field itself does not say. */}
              <p className="min-h-4 text-xs font-medium text-wp-muted">
                {picked?.isValid() ? capitalised(picked.format("dddd D MMMM YYYY")) : ""}
              </p>
            </Modal.Body>
            <Modal.Footer className="gap-2.5">
              <Button variant="secondary" className="flex-1" onPress={() => setPickedDate(null)}>
                {t("actions.cancel")}
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                isDisabled={!canMove}
                onPress={() => {
                  const target = dateTarget(picked!, weekStartsOn);

                  setPickedDate(null);
                  void run(() => relocateTask(task, target));
                }}
              >
                {t("task.menu.pick_date_confirm")}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
    </>
  );
};

export default TaskMenu;
