import React, { useEffect, useState } from "react";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { Button, Modal } from "@heroui/react";
import { useTranslation } from "react-i18next";
import { ChangelogEntry } from "../types";
import { useSettings } from "../contexts/SettingsContext";
import useDayJs from "../utils/dayjs";

interface ChangelogModalProps {
    isOpen: boolean;
    /** `new` shows only what shipped while the user was away; `all` shows the history. */
    view: "new" | "all" | null;
    entries: ChangelogEntry[];
    /** The list could not be fetched — offline, or a backend with the feature switched off. */
    failed: boolean;
    onClose: () => void;
    onShowEverything: () => void;
}

/**
 * What's new, and what came before it.
 *
 * One dialog with two readings of the same list rather than two components: they differ only in
 * which entries they show and what the heading says, and a separate "full changelog" screen would
 * be a second place to keep the release-note styling correct.
 *
 * The body arrives as HTML, because the entries are written in a rich editor and a release note
 * without a bulleted list is a worse release note. It is reduced to an allowlist of tags on the
 * server before it is sent — see `App\Support\SafeHtml` — which is what makes the
 * `dangerouslySetInnerHTML` below defensible: the sanitising happens where a stale bundle cannot
 * skip it, and the only people who can write an entry are admins.
 *
 * An accordion, one entry open at a time: the closed row carries what tells releases apart
 * (version, date, title, one line), and the body is there for the one being read. The newest is
 * open on arrival, since that is the one the dialog was opened for.
 */
const ChangelogModal: React.FC<ChangelogModalProps> = ({
    isOpen,
    view,
    entries,
    failed,
    onClose,
    onShowEverything,
}) => {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const dayjs = useDayJs(settings.language);

    const shown = view === "new" ? entries.filter((entry) => !entry.seen) : entries;

    // Only worth offering when there is more behind it. After a first release the "new" list and
    // the whole history are the same three lines.
    const hasOlder = view === "new" && entries.length > shown.length;

    const [openId, setOpenId] = useState<ChangelogEntry["id"] | null>(null);

    // Back to the newest whenever the dialog opens or switches to the whole history.
    useEffect(() => {
        if (isOpen) {
            setOpenId(shown[0]?.id ?? null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on open and on view change only
    }, [isOpen, view]);

    return (
        <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
            <Modal.Backdrop>
                <Modal.Container size="lg">
                    <Modal.Dialog>
                        <Modal.Header>
                            <Modal.Heading>
                                {view === "new" ? t("changelog.whats_new") : t("changelog.title")}
                            </Modal.Heading>
                        </Modal.Header>

                        <Modal.Body className="flex flex-col gap-6 max-h-[60vh] overflow-y-auto">
                            {shown.length === 0 && (
                                <p className="text-sm text-wp-fg-secondary">
                                    {failed ? t("changelog.unavailable") : t("changelog.empty")}
                                </p>
                            )}

                            {shown.length > 0 && (
                                <div className="flex flex-col divide-y divide-wp-border rounded-xl border border-wp-border">
                                    {shown.map((entry) => {
                                        const expanded = openId === entry.id;
                                        const panelId = `changelog-entry-${entry.id}`;

                                        return (
                                            <article key={entry.id}>
                                                <button
                                                    type="button"
                                                    className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-wp-card-hover focus-visible:outline-2 focus-visible:outline-wp-accent"
                                                    aria-expanded={expanded}
                                                    aria-controls={panelId}
                                                    onClick={() => setOpenId(expanded ? null : entry.id)}
                                                >
                                                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                                                        {(entry.version || entry.publishedAt) && (
                                                            <span className="flex items-center gap-2">
                                                                {/* Empty for everything written before the
                                                                    1.0.0 tag, and absent rather than blank when
                                                                    it is: a version badge with nothing in it
                                                                    reads as a missing value. */}
                                                                {entry.version && (
                                                                    <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-wp-accent-soft text-wp-accent">
                                                                        v{entry.version}
                                                                    </span>
                                                                )}
                                                                {entry.publishedAt && (
                                                                    <time dateTime={entry.publishedAt} className="text-xs text-wp-muted">
                                                                        {dayjs(entry.publishedAt).format("LL")}
                                                                    </time>
                                                                )}
                                                            </span>
                                                        )}
                                                        <span className="text-[15px] font-bold text-wp-fg">{entry.title}</span>
                                                        <span className="text-sm text-wp-fg-secondary">{entry.description}</span>
                                                    </span>
                                                    <ChevronDown
                                                        size={18}
                                                        aria-hidden="true"
                                                        className={clsx(
                                                            "mt-1 shrink-0 text-wp-muted transition-transform",
                                                            expanded && "rotate-180",
                                                        )}
                                                    />
                                                </button>

                                                {expanded && (
                                                    <div
                                                        id={panelId}
                                                        className="changelog-body px-4 pb-4 text-sm text-wp-fg-secondary"
                                                        // Sanitised server-side, by `SafeHtml::forBoard`.
                                                        dangerouslySetInnerHTML={{ __html: entry.body }}
                                                    />
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </Modal.Body>

                        <Modal.Footer>
                            {hasOlder && (
                                <Button variant="secondary" onPress={onShowEverything}>
                                    {t("changelog.see_all")}
                                </Button>
                            )}
                            <Button variant="primary" onPress={onClose}>
                                {t("actions.close")}
                            </Button>
                        </Modal.Footer>
                    </Modal.Dialog>
                </Modal.Container>
            </Modal.Backdrop>
        </Modal>
    );
};

export default ChangelogModal;
