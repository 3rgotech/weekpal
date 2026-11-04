import React from "react";
import { CloudOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";

/**
 * "This week has not reached this device", where empty columns would otherwise say it is empty.
 *
 * A row of its own under the top bar, like `UpdateBar`. It takes up space rather than floating, and
 * goes away by itself on the next successful pull.
 *
 * Also the board's one "Loading" while a week is on its way, in place of one per skeleton column.
 * The live region is always mounted, because a screen reader only announces a change to a region it
 * already knows about.
 */
const WeekUnavailableNotice: React.FC = () => {
  const { t } = useTranslation();
  const { weekLoading, weekUnavailable } = useData();

  return (
    <div role="status" className="flex-none">
      {weekLoading && <span className="sr-only">{t("misc.loading")}</span>}

      {weekUnavailable && (
        <div className="flex items-center gap-2 px-3 py-2 bg-wp-track text-wp-fg-secondary border-b border-wp-border">
          <CloudOff size={16} className="shrink-0" aria-hidden="true" />
          <p className="flex-1 min-w-0 text-sm">{t("main.week_unavailable")}</p>
        </div>
      )}
    </div>
  );
};

export default WeekUnavailableNotice;
