//! Every purpose label of the sync key design (ported from `packages/sync-core/src/labels.ts`;
//! ADR 0003, decision 3). Each use is bound to its label's exact UTF-8 text, so a ciphertext made
//! for one purpose cannot be replayed as another. The constant names follow the TypeScript keys,
//! in snake_case.

pub const ARK_PASSWORD: &str = "trajectonomics sync v1 ark password";
pub const ARK_RECOVERY: &str = "trajectonomics sync v1 ark recovery";
pub const ARK_EMERGENCY: &str = "trajectonomics sync v1 ark emergency";
pub const IDENTITY: &str = "trajectonomics sync v1 identity";
pub const ENVELOPE: &str = "trajectonomics sync v1 envelope";
pub const RECORD: &str = "trajectonomics sync v1 record";
pub const CHANGE: &str = "trajectonomics sync v1 change";
pub const LOG: &str = "trajectonomics sync v1 log";
pub const BUNDLE: &str = "trajectonomics sync v1 bundle";
pub const KEY_COMMIT: &str = "trajectonomics sync v1 key commit";
pub const INVITE_ID: &str = "trajectonomics sync v1 invite id";
pub const INVITE_MAC: &str = "trajectonomics sync v1 invite mac";
pub const INVITE_CARD: &str = "trajectonomics sync v1 invite card";
pub const KIT_AUTH: &str = "trajectonomics sync v1 kit auth";
pub const KEY_CHANGE_REQUEST: &str = "trajectonomics sync v1 key change request";
pub const SPACE_DELETE: &str = "trajectonomics sync v1 space delete";

/// Every label under the name `labels.ts` gives it, which is how the vectors name them.
pub const LABELS: [(&str, &str); 16] = [
    ("arkPassword", ARK_PASSWORD),
    ("arkRecovery", ARK_RECOVERY),
    ("arkEmergency", ARK_EMERGENCY),
    ("identity", IDENTITY),
    ("envelope", ENVELOPE),
    ("record", RECORD),
    ("change", CHANGE),
    ("log", LOG),
    ("bundle", BUNDLE),
    ("keyCommit", KEY_COMMIT),
    ("inviteId", INVITE_ID),
    ("inviteMac", INVITE_MAC),
    ("inviteCard", INVITE_CARD),
    ("kitAuth", KIT_AUTH),
    ("keyChangeRequest", KEY_CHANGE_REQUEST),
    ("spaceDelete", SPACE_DELETE),
];

/// The text of the label a name refers to, or `None` for a name `labels.ts` does not define.
pub fn label(name: &str) -> Option<&'static str> {
    LABELS
        .iter()
        .find(|(known, _)| *known == name)
        .map(|(_, text)| *text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn every_label_is_the_exact_text_of_adr_0003_decision_3() {
        assert_eq!(
            label("arkPassword"),
            Some("trajectonomics sync v1 ark password")
        );
        assert_eq!(
            label("spaceDelete"),
            Some("trajectonomics sync v1 space delete")
        );
        assert_eq!(
            label("keyCommit"),
            Some("trajectonomics sync v1 key commit")
        );
        assert_eq!(label("kitAuth"), Some("trajectonomics sync v1 kit auth"));
        assert_eq!(label("record"), Some("trajectonomics sync v1 record"));
        assert_eq!(label("missing"), None);
    }

    #[test]
    fn no_two_labels_are_equal_so_no_purpose_replays_as_another() {
        let texts: HashSet<&str> = LABELS.iter().map(|(_, text)| *text).collect();
        assert_eq!(texts.len(), LABELS.len());
        let names: HashSet<&str> = LABELS.iter().map(|(name, _)| *name).collect();
        assert_eq!(names.len(), LABELS.len());
    }
}
