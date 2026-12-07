//! Sync-ready state beside the app's tables (OpenJot ADR 0023): the clock, the registry of what syncs, and the
//! tombstones and per-field clocks that generated triggers keep.

#[cfg(test)]
mod fixture_gen;
