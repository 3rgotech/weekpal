import React, { useEffect, useState } from "react";
import { Modal } from "@heroui/react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import Project from "../data/project";
import Task from "../data/task";
import { projectMatchesFocus } from "../utils/categories";
import IconButton from "./IconButton";
import MobileTask from "./MobileTask";
import { ProjectRow } from "./ProjectDrawer";
import ProjectModal from "./ProjectModal";

interface ProjectSheetProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

const renderMobileTask = (task: Task) => <MobileTask key={task.id} task={task} showProject={false} />;

/**
 * The projects on the vertical layout: the wide board's drawer, as a full-screen panel.
 *
 * A phone has no room beside the day and no dragging, so a backlog task moves into the week through
 * its own ⋮ menu. The panel stays open while it does, and under the dialogs opened from it: the
 * task editor, the project dialog and a deferral badge's escape dialog. Backdrop taps are ignored
 * rather than closing a page with no backdrop showing.
 */
const ProjectSheet: React.FC<ProjectSheetProps> = ({ isOpen, onOpenChange }) => {
    const { t } = useTranslation();
    const { projects, loadBacklog, focusedCategory } = useData();
    const [expanded, setExpanded] = useState<string | null>(null);
    const [editing, setEditing] = useState<Project | null>(null);
    const [modalOpen, setModalOpen] = useState(false);

    useEffect(() => {
        if (isOpen && expanded !== null) {
            loadBacklog(expanded);
        }
    }, [isOpen, expanded, loadBacklog]);

    const edit = (project: Project | null) => {
        setEditing(project);
        setModalOpen(true);
    };

    // The drawer's rule: a project of another category has nothing to show while focus is on.
    const visibleProjects = projects.filter(
        (project) => projectMatchesFocus(project.categoryId, focusedCategory),
    );

    return (
        <>
            <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
                <Modal.Backdrop isDismissable={false}>
                    <Modal.Container size="full" scroll="inside">
                        <Modal.Dialog className="!p-0 flex flex-col bg-wp-bg">
                            <Modal.Header className="flex-none flex-row items-center justify-between gap-1 m-0 pt-[env(safe-area-inset-top)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] bg-wp-chrome border-b border-wp-border">
                                <Modal.Heading className="flex-1 min-w-0 truncate py-3.5 text-base font-bold text-wp-fg">
                                    {t("projects.title")}
                                </Modal.Heading>
                                <IconButton icon="plus" tooltip={t("projects.add")} onClick={() => edit(null)} />
                                <button
                                    type="button"
                                    onClick={() => onOpenChange(false)}
                                    aria-label={t("actions.close")}
                                    className="flex size-8 items-center justify-center rounded-full bg-wp-track text-wp-fg-secondary cursor-pointer hover:text-wp-fg focus-visible:outline-2 focus-visible:outline-wp-accent"
                                >
                                    <X size={16} />
                                </button>
                            </Modal.Header>

                            <Modal.Body className="flex-1 min-h-0 m-0 flex flex-col gap-2 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                                {visibleProjects.length === 0 && (
                                    <p className="px-1 py-2 text-sm text-wp-muted">
                                        {t(projects.length === 0 ? "projects.empty" : "projects.none_in_focus")}
                                    </p>
                                )}

                                {visibleProjects.map((project) => (
                                    <ProjectRow
                                        key={project.id}
                                        project={project}
                                        isExpanded={expanded === project.id}
                                        onToggle={() => setExpanded(expanded === project.id ? null : project.id)}
                                        onEdit={() => edit(project)}
                                        renderTask={renderMobileTask}
                                        editSize="md"
                                    />
                                ))}
                            </Modal.Body>
                        </Modal.Dialog>
                    </Modal.Container>
                </Modal.Backdrop>
            </Modal>

            <ProjectModal project={editing} isOpen={modalOpen} onOpenChange={setModalOpen} />
        </>
    );
};

export default ProjectSheet;
