//! The sync password's rule (`docs/sync-adapter.md`, "Password"; `docs/sync-screens.md`, section 0). A password has 12 to 1024
//! code points after NFC normalisation, and zxcvbn scores it 4 out of 4: the rule of the CLI
//! (`apps/cli/src/sync/keys/password.ts`). It is checked here, where the keys are made, so the WebView holds no dictionary.
//! Neither the password nor zxcvbn's feedback leaves this module: a result carries the length, the score and the verdict.

use serde::Serialize;
use unicode_normalization::UnicodeNormalization;
use zeroize::Zeroizing;

/// The fewest code points a sync password may have.
const MIN_PASSWORD_CHARACTERS: usize = 12;

/// The most code points a sync password may have. zxcvbn's time grows with the input, so a longer password is refused
/// without being scored.
const MAX_PASSWORD_CHARACTERS: usize = 1024;

/// The zxcvbn score a sync password must reach, out of 4 (root ADR 0003, decision 7).
const REQUIRED_SCORE: u8 = 4;

/// The fixed code of a meter check whose blocking thread failed.
const PASSWORD_CHECK_FAILED: &str = "password-check-failed";

/// What the password meter shows: the length in code points, zxcvbn's score and whether the password may be used.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordCheck {
    /// The number of code points in the NFC form.
    pub length: usize,
    /// zxcvbn's score, from 0 to 4. It is 0 for a password longer than 1024 code points, which zxcvbn is not run on.
    pub score: u8,
    /// True when the length is from 12 to 1024 and the score is 4.
    pub ok: bool,
}

/// Checks a sync password. It is normalised to NFC first, so a password typed on two keyboards has one length, one score and
/// one key. It is never trimmed, and the CLI does not trim it either.
///
/// zxcvbn 3.1.2 reads only the first 100 characters of its input (a guard of its own against long input), so a longer
/// password is scored on that prefix.
pub fn check(password: &str) -> PasswordCheck {
    // Zeroed when it goes, and sized up front (NFC grows a string at most threefold) so no reallocation leaves a copy.
    let mut nfc = Zeroizing::new(String::with_capacity(password.len() * 3));
    nfc.extend(password.nfc());
    let length = nfc.chars().count();
    let score = if length > MAX_PASSWORD_CHARACTERS {
        0
    } else {
        u8::from(zxcvbn::zxcvbn(&nfc, &[]).score())
    };
    PasswordCheck {
        length,
        score,
        ok: (MIN_PASSWORD_CHARACTERS..=MAX_PASSWORD_CHARACTERS).contains(&length)
            && score == REQUIRED_SCORE,
    }
}

/// The password meter (`sync_check_password`). zxcvbn runs on a blocking thread, so a long password never holds the app's
/// main thread, and the password is zeroed when the command returns.
#[tauri::command]
pub async fn sync_check_password(password: String) -> Result<PasswordCheck, String> {
    let password = Zeroizing::new(password);
    tauri::async_runtime::spawn_blocking(move || check(&password))
        .await
        .map_err(|_| PASSWORD_CHECK_FAILED.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::adapter::passphrase;
    use crate::sync::core::bytes::FixedRandom;

    /// Eleven code points that zxcvbn scores 4: only the length refuses them.
    const ELEVEN_STRONG: &str = "vK7#qLp2!wX";

    /// Sixteen code points that zxcvbn scores below 4: only the score refuses them.
    const WEAK: &str = "passwordpassword";

    /// Printable ASCII from a fixed seed, so the boundary tests never depend on a random source.
    fn printable(length: usize) -> String {
        let mut state: u64 = 0x2545_F491_4F6C_DD1D;
        (0..length)
            .map(|_| {
                state = state
                    .wrapping_mul(6_364_136_223_846_793_005)
                    .wrapping_add(1_442_695_040_888_963_407);
                char::from(b'!' + ((state >> 33) % 94) as u8)
            })
            .collect()
    }

    #[test]
    fn an_eleven_code_point_password_is_refused_by_its_length_alone() {
        let checked = check(ELEVEN_STRONG);
        assert_eq!(checked.length, 11);
        assert_eq!(checked.score, 4, "{checked:?}");
        assert!(!checked.ok, "{checked:?}");
    }

    #[test]
    fn a_weak_password_of_twelve_or_more_code_points_is_refused_by_its_score() {
        let checked = check(WEAK);
        assert_eq!(checked.length, 16);
        assert!(checked.score < 4, "{checked:?}");
        assert!(!checked.ok, "{checked:?}");
    }

    #[test]
    fn a_passphrase_from_generate_is_ok() {
        // Six 2-byte draws, all below 62208, so none is redrawn.
        let stream: [u8; 12] = [
            0x12, 0x34, 0x0F, 0x0F, 0x3C, 0x3C, 0x5A, 0x5A, 0x11, 0x11, 0x6E, 0x6E,
        ];
        let passphrase = passphrase::generate(&mut FixedRandom::new(&stream)).expect("six words");
        let checked = check(&passphrase);
        assert!(checked.ok, "{passphrase:?} gave {checked:?}");
    }

    #[test]
    fn a_password_of_1024_code_points_is_scored_and_1025_is_not() {
        let checked = check(&printable(1024));
        assert_eq!(checked.length, 1024);
        assert!(checked.ok, "{checked:?}");
        assert_eq!(
            check(&printable(1025)),
            PasswordCheck {
                length: 1025,
                score: 0,
                ok: false
            }
        );
    }

    #[test]
    fn a_decomposed_password_has_the_length_and_verdict_of_its_nfc_form() {
        let composed = "vK\u{e9}7#qLp2!wX"; // 12 code points
        let decomposed = "vKe\u{301}7#qLp2!wX"; // 13 code points until NFC joins the accent to the e
        assert_eq!(decomposed.chars().count(), 13);
        assert_eq!(check(decomposed).length, 12);
        assert_eq!(check(decomposed), check(composed));
    }

    #[test]
    fn the_command_answers_what_check_answers() {
        let answer = tauri::async_runtime::block_on(sync_check_password(ELEVEN_STRONG.to_string()));
        assert_eq!(answer, Ok(check(ELEVEN_STRONG)));
    }
}
