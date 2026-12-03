import {
    clearReturning,
    isReturning,
    markReturning,
    redirectReturningGuest,
    REDIRECTED_KEY,
    RETURNING_KEY,
} from '../returningUser';

const url = 'https://example.test/login';

describe('returning marker', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        jest.restoreAllMocks();
    });

    it('marks, reads and clears', () => {
        expect(isReturning()).toBe(false);
        markReturning();
        expect(localStorage.getItem(RETURNING_KEY)).toBe('1');
        expect(isReturning()).toBe(true);
        clearReturning();
        expect(isReturning()).toBe(false);
    });

    it('survives storage that throws', () => {
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
        jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });

        expect(() => markReturning()).not.toThrow();
        expect(() => clearReturning()).not.toThrow();
        expect(isReturning()).toBe(false);
    });
});

describe('redirectReturningGuest', () => {
    const navigate = jest.fn();

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        navigate.mockReset();
        jest.restoreAllMocks();
    });

    it('redirects a returning online guest and sets the loop guard', () => {
        markReturning();
        expect(redirectReturningGuest({ isOnline: true, loginUrl: url }, navigate)).toBe(true);
        expect(navigate).toHaveBeenCalledWith(url);
        expect(sessionStorage.getItem(REDIRECTED_KEY)).not.toBeNull();
    });

    it('does not redirect a new visitor', () => {
        expect(redirectReturningGuest({ isOnline: true, loginUrl: url }, navigate)).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
    });

    it('does not redirect offline', () => {
        markReturning();
        expect(redirectReturningGuest({ isOnline: false, loginUrl: url }, navigate)).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
    });

    it.each([undefined, null, ''])('does not redirect without a login url (%p)', (loginUrl) => {
        markReturning();
        expect(redirectReturningGuest({ isOnline: true, loginUrl }, navigate)).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
    });

    it('redirects only once per tab session', () => {
        markReturning();
        expect(redirectReturningGuest({ isOnline: true, loginUrl: url }, navigate)).toBe(true);
        expect(redirectReturningGuest({ isOnline: true, loginUrl: url }, navigate)).toBe(false);
        expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('does not redirect when sessionStorage is unavailable', () => {
        markReturning();
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation((k: string) => {
            if (k === REDIRECTED_KEY) { throw new Error('blocked'); }
            return '1';
        });
        expect(redirectReturningGuest({ isOnline: true, loginUrl: url }, navigate)).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
    });
});
