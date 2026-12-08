//! Sync-ready state beside the app's tables (OpenJot ADR 0023): the clock, the registry of what
//! syncs, and the tombstones and per-field clocks that generated triggers keep.

pub mod adapter;
pub mod clock;
pub mod core;
pub mod engine;
pub mod mapper;
pub mod store;
pub mod tables;

#[cfg(test)]
mod fixture_gen;
#[cfg(test)]
mod tests;
