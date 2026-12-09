pub mod analytics;
pub mod banks;
pub mod cards;
pub mod categorizer;
pub mod commands;
pub mod db;
pub mod donation;
pub mod donation_send;
pub mod holdings;
pub mod intake;
pub mod invest_apps;
pub mod legs;
pub mod debts;
pub mod prices;
pub mod slip_parser;
pub mod slip_reread;
pub mod statement;
pub mod suggest;
pub mod sync;
pub mod wallet;

use std::sync::{Mutex, OnceLock};
use tauri::Manager;

use crate::db::{init_db, DbState};

/// The moment this process opened its database. Home's slip-feedback card only
/// asks about corrections made before it, so a change in this session waits for
/// the next launch.
pub static APP_STARTED_AT: OnceLock<String> = OnceLock::new();

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    // Fingerprint / phone-PIN app lock (#79). The plugin only exists on phones.
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_biometric::init());
    builder
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("resolve app_data_dir: {e}"))?;
            let db_path = data_dir.join("moojot.sqlite3");
            let conn = init_db(&db_path)?;
            let _ = APP_STARTED_AT.get_or_init(|| {
                chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
            });
            app.manage(DbState(Mutex::new(conn)));
            app.manage(sync::adapter::SyncService::new(Some(
                data_dir.join(sync::adapter::copy::FOLDER),
            )));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_home_data,
            commands::get_summary_data,
            commands::get_compare_data,
            commands::get_budgets,
            commands::upsert_budget,
            commands::delete_budget,
            commands::save_record,
            commands::set_record_category,
            commands::delete_record,
            commands::list_people,
            commands::suggest_debt_person,
            commands::save_person,
            commands::archive_person,
            commands::list_debts,
            commands::pay_back,
            commands::set_debt_forgiven,
            commands::photo_paths_in_use,
            commands::delete_recurring_rule,
            commands::post_due_recurring_records,
            commands::search_records,
            commands::get_record,
            commands::get_last_salary,
            commands::get_accounts,
            commands::toggle_account_enabled,
            commands::get_wallets,
            commands::create_pocket,
            commands::rename_pocket,
            commands::update_pocket,
            commands::archive_pocket,
            commands::remove_wallet,
            commands::remove_pocket,
            commands::reconcile_guess,
            commands::reconcile_balance,
            commands::add_holding,
            commands::buy_holding,
            commands::update_holding,
            commands::remove_holding,
            commands::refresh_prices,
            commands::price_feed_instruments,
            commands::get_categories,
            commands::create_category,
            commands::delete_category,
            commands::get_tags,
            commands::create_tag,
            commands::toggle_tag_disabled,
            commands::get_settings,
            commands::update_settings,
            commands::get_album_scan_keywords,
            commands::list_known_slip_media_ids,
            commands::remember_scanned_media,
            commands::list_scanned_months,
            commands::remember_scanned_months,
            commands::import_slip_candidates,
            commands::reparse_all_slips,
            slip_reread::slip_reread_preview,
            slip_reread::slip_reread_apply,
            commands::slip_feedback_prompt,
            commands::slip_feedback_answer,
            commands::get_backfill_targets,
            commands::apply_slip_backfill,
            commands::list_payee_rules,
            commands::upsert_payee_rule,
            commands::delete_payee_rule,
            commands::auto_categorize_uncategorized,
            commands::suggest_categories,
            commands::export_records_csv,
            commands::export_backup_json,
            commands::import_statement_pdf,
            commands::send_feedback,
            donation_send::donation_candidates,
            donation_send::donation_image,
            donation_send::send_donation,
            donation_send::intake_receipts,
            donation_send::intake_receipts_status,
            donation_send::delete_intake_receipt,
            sync::adapter::commands::sync_status,
            sync::adapter::commands::sync_turn_on,
            sync::adapter::commands::sync_add_phone,
            sync::adapter::commands::sync_unlock,
            sync::adapter::commands::sync_now,
            sync::adapter::commands::sync_decide_hold,
            sync::adapter::commands::sync_turn_off,
            sync::adapter::share::commands::sync_space_create,
            sync::adapter::share::commands::sync_spaces,
            sync::adapter::share::commands::sync_invite,
            sync::adapter::share::commands::sync_join_space,
            sync::adapter::share::commands::sync_requests,
            sync::adapter::share::commands::sync_admit,
            sync::adapter::share::commands::sync_decline,
            sync::adapter::share::commands::sync_accept,
            sync::adapter::share::commands::sync_members,
            sync::adapter::share::commands::sync_remove,
            sync::adapter::share::commands::sync_leave,
            sync::adapter::share::commands::sync_set_role,
            sync::adapter::share::commands::sync_summaries,
            sync::adapter::share::commands::sync_shared,
            sync::adapter::password::sync_check_password,
            sync::adapter::passphrase::sync_generate_passphrase,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenJot Tauri application");
}
