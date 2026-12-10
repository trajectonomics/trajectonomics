//! Pure process control and parsing for the desktop Shell. No Tauri, no clock, no ledger.

pub mod args;
pub mod date;
pub mod feedback;
pub mod locate;
pub mod navigate;
pub mod process;
pub mod ready;
pub mod smoke;
pub mod start_page;

pub use args::{dashboard_args, dashboard_args_without_household, retry_without_household};
pub use date::{Ymd, horizon};
pub use feedback::{
    FeedbackPreview, FeedbackSent, feedback_args, feedback_client, parse_feedback_preview,
    parse_feedback_result, run_traj_json,
};
pub use locate::{LocateError, locate_traj};
pub use navigate::Navigation;
pub use process::{StartError, Supervisor, start};
pub use ready::parse_ready_line;
pub use smoke::is_dashboard_title;
pub use start_page::{StartPageError, locate_error, message_error, start_error};
