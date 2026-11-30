/**
 * When the first welcome tour ends with photo access allowed, the app scans this many months of
 * slips straight away (this month included), so nobody has to start it again (#47).
 *
 * It lives on its own so `autoScan.ts` can read it without pulling in the onboarding module (and
 * the shared Language package) in the plain-Node unit tests.
 */
export const FIRST_SCAN_MONTHS = 3;
