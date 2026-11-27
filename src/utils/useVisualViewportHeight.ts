import { useEffect, useState } from "react";

/**
 * The height of what is actually visible, or `null` where the browser cannot say.
 *
 * On iOS the on-screen keyboard shrinks the *visual* viewport and leaves the layout viewport
 * alone, so anything sized to `100vh` or `100%` runs on under the keyboard.
 */
export default function useVisualViewportHeight(): number | null {
    const [height, setHeight] = useState<number | null>(() => (
        typeof window !== "undefined" && window.visualViewport ? window.visualViewport.height : null
    ));

    useEffect(() => {
        const viewport = typeof window !== "undefined" ? window.visualViewport : null;

        if (!viewport) {
            return;
        }

        const update = () => setHeight(viewport.height);

        update();
        viewport.addEventListener("resize", update);
        viewport.addEventListener("scroll", update);

        return () => {
            viewport.removeEventListener("resize", update);
            viewport.removeEventListener("scroll", update);
        };
    }, []);

    return height;
}
