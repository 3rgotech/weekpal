import React, { createContext, ReactNode, useCallback, useContext, useMemo, useState } from "react";
import MagicAddModal from "../components/MagicAddModal";

interface MagicAddContextProps {
    /** Whether the quick-add dialog is up. The board's single-key shortcuts stand down while it is. */
    isOpen: boolean;
    open: () => void;
    close: () => void;
}

const MagicAddContext = createContext<MagicAddContextProps | undefined>(undefined);

/**
 * The quick-add dialog and the one switch for it.
 *
 * Held here so the keystroke (⌘K), the toolbar button and the phone's pill all open the same
 * dialog, and so the shortcuts can tell it is up.
 */
const MagicAddProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [isOpen, setOpen] = useState(false);
    const open = useCallback(() => setOpen(true), []);
    const close = useCallback(() => setOpen(false), []);
    const value = useMemo(() => ({ isOpen, open, close }), [isOpen, open, close]);

    return (
        <MagicAddContext.Provider value={value}>
            {children}
            <MagicAddModal isOpen={isOpen} onOpenChange={setOpen} />
        </MagicAddContext.Provider>
    );
};

/** Optional on purpose, like `useShortcuts`: components render in tests without the provider. */
const useMagicAdd = (): MagicAddContextProps => useContext(MagicAddContext) ?? {
    isOpen: false,
    open: () => { },
    close: () => { },
};

export { MagicAddContext, MagicAddProvider, useMagicAdd };
