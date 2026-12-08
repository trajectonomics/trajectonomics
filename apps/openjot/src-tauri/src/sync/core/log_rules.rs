//! The roles and kinds of a space's membership log, and the rules that say who may do what (ported
//! from `packages/sync-core/src/log-rules.ts`; ADR 0004, decisions 1 and 2).

/// The five roles of a space (ADR 0004, decision 1).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Owner,
    Admin,
    Writer,
    Reader,
    Emergency,
}

/// Every role, in the order `ROLES` lists them.
pub const ROLES: [Role; 5] = [
    Role::Owner,
    Role::Admin,
    Role::Writer,
    Role::Reader,
    Role::Emergency,
];

impl Role {
    /// The role's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Admin => "admin",
            Self::Writer => "writer",
            Self::Reader => "reader",
            Self::Emergency => "emergency",
        }
    }

    /// The role a spelling names, or `None` for any other text.
    pub fn parse(text: &str) -> Option<Self> {
        ROLES.into_iter().find(|role| role.as_str() == text)
    }

    /// The order owner > admin > writer > reader. `emergency` sits outside it.
    fn rank(self) -> i32 {
        match self {
            Self::Owner => 3,
            Self::Admin => 2,
            Self::Writer => 1,
            Self::Reader => 0,
            Self::Emergency => -1,
        }
    }
}

/// The eight kinds of membership entry (ADR 0004, decision 2).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Genesis,
    Add,
    SetRole,
    Remove,
    Leave,
    Rotate,
    KeyChange,
    Transfer,
}

/// Every kind, in the order `KINDS` lists them.
pub const KINDS: [Kind; 8] = [
    Kind::Genesis,
    Kind::Add,
    Kind::SetRole,
    Kind::Remove,
    Kind::Leave,
    Kind::Rotate,
    Kind::KeyChange,
    Kind::Transfer,
];

impl Kind {
    /// The kind's TypeScript spelling.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Genesis => "genesis",
            Self::Add => "add",
            Self::SetRole => "set-role",
            Self::Remove => "remove",
            Self::Leave => "leave",
            Self::Rotate => "rotate",
            Self::KeyChange => "key-change",
            Self::Transfer => "transfer",
        }
    }

    /// The kind a spelling names, or `None` for any other text.
    pub fn parse(text: &str) -> Option<Self> {
        KINDS.into_iter().find(|kind| kind.as_str() == text)
    }
}

/// The owner and admins may administer a space (ADR 0004, decision 1).
pub fn is_administrator(role: Role) -> bool {
    matches!(role, Role::Owner | Role::Admin)
}

/// The owner, admins and writers may write records (ADR 0004, decision 1).
pub fn can_write(role: Role) -> bool {
    matches!(role, Role::Owner | Role::Admin | Role::Writer)
}

/// Ownership passes only to a current admin, writer or reader (ADR 0004, decision 2).
pub fn can_receive_ownership(role: Role) -> bool {
    matches!(role, Role::Admin | Role::Writer | Role::Reader)
}

/// Only the owner grants or takes away an admin or emergency role (ADR 0004, decision 2).
pub fn owner_only(role: Role) -> bool {
    matches!(role, Role::Admin | Role::Emergency)
}

/// True when a change of role takes a right away, which starts a new epoch (ADR 0004, decision 2):
/// any move down the order, and any move to or from `emergency`.
pub fn takes_right_away(from: Role, to: Role) -> bool {
    if from == to {
        return false;
    }
    if from == Role::Emergency || to == Role::Emergency {
        return true;
    }
    to.rank() < from.rank()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roles_and_kinds_parse_their_own_spellings_only() {
        for role in ROLES {
            assert_eq!(Role::parse(role.as_str()), Some(role));
        }
        assert_eq!(Role::parse("Owner"), None);
        assert_eq!(Role::parse(""), None);
        for kind in KINDS {
            assert_eq!(Kind::parse(kind.as_str()), Some(kind));
        }
        assert_eq!(Kind::parse("set_role"), None);
        assert_eq!(Kind::SetRole.as_str(), "set-role");
    }

    #[test]
    fn the_role_predicates_follow_adr_0004() {
        assert!(is_administrator(Role::Owner));
        assert!(is_administrator(Role::Admin));
        assert!(!is_administrator(Role::Writer));
        assert!(can_write(Role::Writer));
        assert!(!can_write(Role::Reader));
        assert!(!can_write(Role::Emergency));
        assert!(can_receive_ownership(Role::Reader));
        assert!(!can_receive_ownership(Role::Emergency));
        assert!(!can_receive_ownership(Role::Owner));
        assert!(owner_only(Role::Admin));
        assert!(owner_only(Role::Emergency));
        assert!(!owner_only(Role::Writer));
    }

    #[test]
    fn a_demotion_or_an_emergency_change_takes_a_right_away() {
        assert!(takes_right_away(Role::Admin, Role::Writer));
        assert!(takes_right_away(Role::Writer, Role::Reader));
        assert!(!takes_right_away(Role::Reader, Role::Writer));
        assert!(!takes_right_away(Role::Writer, Role::Writer));
        assert!(takes_right_away(Role::Writer, Role::Emergency));
        assert!(takes_right_away(Role::Emergency, Role::Reader));
        assert!(!takes_right_away(Role::Emergency, Role::Emergency));
    }
}
