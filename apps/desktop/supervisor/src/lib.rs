//! Pure process control and parsing for the desktop Shell. No Tauri, no clock, no ledger.

pub mod args;
pub mod date;
pub mod locate;
pub mod process;
pub mod ready;

pub use args::dashboard_args;
pub use date::{Ymd, horizon};
pub use locate::{LocateError, locate_traj};
pub use process::{Running, StartError, start, start_with};
pub use ready::parse_ready_line;
