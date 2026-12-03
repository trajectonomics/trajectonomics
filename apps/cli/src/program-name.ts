/**
 * The program's name on the command line. Every user-facing string that tells a person or an agent
 * what to type builds it from this constant, so a later rename touches one line.
 */
export const PROGRAM_NAME: string = "openretire"

/**
 * The name earlier releases installed, still a bin and an alias so that existing users, agents and
 * skills keep working unchanged (ADR-0092). It names no user-facing string.
 */
export const LEGACY_PROGRAM_NAME = "traj"
