/**
 * Remembers that this browser has held a signed-in session, so a logged-out visit can go to the
 * login page instead of the demo.
 *
 * A first-time visitor has no marker and sees the demo. Someone whose session expired does, and
 * the demo board would only look like their data had vanished. The server keeps its own cookie
 * for the same purpose; this marker covers the installed app, where the page may come from the
 * service worker rather than from the server.
 *
 * Storage can be blocked or full, so every access is guarded. The marker is a hint, never a
 * requirement: failing to read it means the demo shows, which is the old behaviour.
 */
export const RETURNING_KEY = 'weekpal:returning';

/** Set in sessionStorage before redirecting, so a login page that bounces back cannot loop. */
export const REDIRECTED_KEY = 'weekpal:login-redirected';

export function markReturning(): void {
    try {
        localStorage.setItem(RETURNING_KEY, '1');
    } catch {
        // Blocked storage: the user just stays a "new visitor" on the next logged-out visit.
    }
}

export function isReturning(): boolean {
    try {
        return localStorage.getItem(RETURNING_KEY) === '1';
    } catch {
        return false;
    }
}

/** Called on an explicit logout, so leaving on purpose does not look like an expired session. */
export function clearReturning(): void {
    try {
        localStorage.removeItem(RETURNING_KEY);
    } catch {
        // Nothing to do.
    }
}

function alreadyRedirected(): boolean {
    try {
        return sessionStorage.getItem(REDIRECTED_KEY) !== null;
    } catch {
        // Cannot tell, so assume yes: a redirect that may loop is worse than a missed one.
        return true;
    }
}

export interface RedirectInput {
    isOnline: boolean;
    loginUrl?: string | null;
}

/** Pure decision: should this logged-out visit be sent to the login page? */
export function shouldRedirectReturningGuest({ isOnline, loginUrl }: RedirectInput): boolean {
    return (
        isOnline
        && typeof loginUrl === 'string'
        && loginUrl !== ''
        && isReturning()
        && !alreadyRedirected()
    );
}

/**
 * Sends a returning, logged-out, online visitor to the login page.
 *
 * Returns true when it redirected, so the caller can skip rendering and seeding the demo. Never
 * touches the local database: a signed-out device may hold writes that were never synced.
 */
export function redirectReturningGuest(
    input: RedirectInput,
    navigate: (url: string) => void = (url) => window.location.replace(url),
): boolean {
    if (!shouldRedirectReturningGuest(input)) {
        return false;
    }

    try {
        sessionStorage.setItem(REDIRECTED_KEY, '1');
    } catch {
        return false;
    }

    navigate(input.loginUrl as string);

    return true;
}
