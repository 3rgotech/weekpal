import React from "react";
import { Skeleton as HeroSkeleton } from "@heroui/react";
import clsx from "clsx";
import { useTranslation } from "react-i18next";

/**
 * One grey placeholder bar.
 *
 * Pulse rather than HeroUI's default shimmer: the shimmer's gradient is drawn in
 * `surface-tertiary` and its stylesheet has no reduced-motion handling, whereas a pulse is a single
 * class a utility can switch off. Hidden from screen readers, because a bar says nothing; the
 * announcement belongs to the container (see `SkeletonGroup`).
 */
export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
    <HeroSkeleton
        animationType="pulse"
        aria-hidden="true"
        className={clsx("motion-reduce:animate-none !bg-wp-track", className)}
    />
);

/**
 * The container for any set of placeholders: one "Loading" for the whole set.
 *
 * Real text, visually hidden, rather than an `aria-label`: a live region announces its content, and
 * everything else in here is hidden from screen readers.
 */
export const SkeletonGroup: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => {
    const { t } = useTranslation();

    return (
        <div role="status" className={className}>
            <span className="sr-only">{t("misc.loading")}</span>
            {children}
        </div>
    );
};

/**
 * Placeholders in the shape of a list of cards.
 *
 * The bars sit on a card rather than on the column: `wp-track` is too close to `wp-bg` in the light
 * theme to read on its own.
 *
 * @param announce false where something else says "Loading" for the lot: a board's columns would
 *                 otherwise each say it, up to eight times over.
 */
export const TaskRowSkeletons: React.FC<{ count: number; className?: string; announce?: boolean }> = ({
    count, className, announce = true,
}) => {
    const classes = clsx("flex flex-col gap-2", className);
    const rows = Array.from({ length: count }, (_, index) => (
        <div
            key={index}
            aria-hidden="true"
            data-testid="task-row-skeleton"
            className="flex flex-col gap-2 rounded-lg border border-wp-border bg-wp-card py-2.5 pl-3 pr-2.5"
        >
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-2.5 w-1/3" />
        </div>
    ));

    return announce
        ? <SkeletonGroup className={classes}>{rows}</SkeletonGroup>
        : <div className={classes}>{rows}</div>;
};

export default Skeleton;
