//! The passphrase generator (`sync_generate_passphrase`; `docs/sync-screens.md`, section 0). A passphrase is six words from the
//! EFF large word list: 7,776 words, one for each combination of five dice, under CC BY 4.0 (`THIRD_PARTY_NOTICES.md`). Each
//! word takes two bytes of the operating system's random source. The list is bundled with `include_str!`, and the words are
//! chosen here, so neither the list nor the random source passes through the WebView before a word is picked.

use crate::sync::adapter::OsRandom;
use crate::sync::core::bytes::{Random, draw_bytes};

/// The word list, one word per line: the EFF file with its dice numbers removed (`eff_large_wordlist.txt`).
const WORDS: &str = include_str!("eff_large_wordlist.txt");

/// The words in the list.
const WORD_COUNT: usize = 7776;

/// The words in a passphrase.
const PASSPHRASE_WORDS: usize = 6;

/// A two-byte draw at or above this is redrawn. It is 8 × 7776, the largest multiple of the word count that fits in two bytes,
/// so every word is drawn from the same number of values.
const REJECT_FROM: u16 = 8 * 7776;

/// The fixed code of a random source that cannot supply the bytes, as the core reports it.
const RANDOM_LENGTH: &str = "random-length";

/// Six words of the list, joined by one space, each drawn from `random`.
pub fn generate(random: &mut dyn Random) -> Result<String, &'static str> {
    let words: Vec<&str> = WORDS.lines().collect();
    let mut chosen = Vec::with_capacity(PASSPHRASE_WORDS);
    for _ in 0..PASSPHRASE_WORDS {
        chosen.push(words[draw_index(random)?]);
    }
    Ok(chosen.join(" "))
}

/// A word's index: a two-byte big-endian draw, redrawn while it is at or above `REJECT_FROM`, then taken modulo the word count.
fn draw_index(random: &mut dyn Random) -> Result<usize, &'static str> {
    loop {
        let bytes = draw_bytes(random, 2).map_err(|_| RANDOM_LENGTH)?;
        let value = u16::from_be_bytes([bytes[0], bytes[1]]);
        if value < REJECT_FROM {
            return Ok(usize::from(value) % WORD_COUNT);
        }
    }
}

/// Six words for the Sync screens' "Make one for me" (`sync_generate_passphrase`), drawn from the operating system.
#[tauri::command]
pub async fn sync_generate_passphrase() -> Result<String, String> {
    let mut random = OsRandom;
    generate(&mut random).map_err(|code| code.to_string())
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;
    use crate::sync::core::bytes::FixedRandom;

    fn list() -> Vec<&'static str> {
        WORDS.lines().collect()
    }

    #[test]
    fn the_list_has_7776_distinct_words_with_abacus_first_and_zoom_last() {
        let words = list();
        assert_eq!(words.len(), WORD_COUNT);
        assert!(
            words
                .iter()
                .all(|word| !word.is_empty() && !word.contains(' '))
        );
        assert_eq!(words.iter().collect::<HashSet<_>>().len(), WORD_COUNT);
        assert_eq!(words.first(), Some(&"abacus"));
        assert_eq!(words.last(), Some(&"zoom"));
    }

    #[test]
    fn a_passphrase_is_six_listed_words_joined_by_single_spaces() {
        let words = list();
        let passphrase = tauri::async_runtime::block_on(sync_generate_passphrase())
            .expect("the operating system supplies the bytes");
        let parts: Vec<&str> = passphrase.split(' ').collect();
        assert_eq!(parts.len(), PASSPHRASE_WORDS, "{passphrase:?}");
        assert!(
            parts.iter().all(|part| words.contains(part)),
            "{passphrase:?}"
        );
    }

    #[test]
    fn a_draw_of_62208_is_redrawn_and_the_next_draw_is_the_word() {
        // 0xF300 is 62208, so it is redrawn; the next draw, 0x0000, is word 0, abacus. Both draws are used.
        let mut random = FixedRandom::new(&[0xF3, 0x00, 0x00, 0x00]);
        let index = draw_index(&mut random).expect("a word");
        assert_eq!(list()[index], "abacus");
        assert_eq!(random.remaining(), 0, "the redraw was not made");
    }

    #[test]
    fn a_redraw_takes_the_draw_after_it_and_not_the_rejected_one() {
        let mut random = FixedRandom::new(&[0xF3, 0x00, 0x00, 0x05]);
        assert_eq!(draw_index(&mut random), Ok(5));
    }

    #[test]
    fn a_draw_of_62207_is_taken_and_is_zoom() {
        // 62207 is below 62208, so it is taken: 62207 % 7776 is 7775, the last word.
        let mut random = FixedRandom::new(&[0xF2, 0xFF]);
        let index = draw_index(&mut random).expect("a word");
        assert_eq!(index, 7775);
        assert_eq!(list()[index], "zoom");
    }

    #[test]
    fn generate_takes_six_draws_in_order_and_redraws_where_a_draw_is_too_high() {
        let stream: [u8; 14] = [
            0xF3, 0x00, 0x00, 0x00, 0xF2, 0xFF, 0x00, 0x01, 0x00, 0x02, 0x00, 0x03, 0x00, 0x04,
        ];
        let words = list();
        let expected = ["abacus", "zoom", words[1], words[2], words[3], words[4]].join(" ");
        assert_eq!(generate(&mut FixedRandom::new(&stream)), Ok(expected));
    }

    #[test]
    fn a_source_that_runs_out_is_random_length() {
        let mut random = FixedRandom::new(&[0x00, 0x01, 0x02]);
        assert_eq!(generate(&mut random), Err("random-length"));
    }
}
