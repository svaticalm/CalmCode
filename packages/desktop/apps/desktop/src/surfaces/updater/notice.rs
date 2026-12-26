use super::{UpdaterPhase, UpdaterState};

/// Explicit per-window state machine tracking which externally-installed version has already
/// woken this window, so the 10-minute background re-check (`Installed -> Checking -> Installed`
/// for the same version) does not re-wake a dormant `updater` VM and repeat the toast, while a
/// newer `Installed` version or any pill-visible phase wakes it immediately.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(super) enum InstalledNoticeState {
    #[default]
    None,
    Announced { version: String },
}

pub(super) enum InstalledNoticeEvent<'a> {
    StateChanged(Option<&'a UpdaterState>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum InstalledNoticeEffect {
    None,
    Wake,
}

pub(super) fn step_installed_notice(
    state: &mut InstalledNoticeState,
    event: InstalledNoticeEvent<'_>,
) -> InstalledNoticeEffect {
    let InstalledNoticeEvent::StateChanged(Some(st)) = event else {
        return InstalledNoticeEffect::None;
    };
    match st.phase {
        UpdaterPhase::Ready | UpdaterPhase::DownloadRequired | UpdaterPhase::Installing => {
            if matches!(state, InstalledNoticeState::Announced { version } if st.version.as_deref() != Some(version.as_str())) {
                *state = InstalledNoticeState::None;
            }
            InstalledNoticeEffect::Wake
        }
        UpdaterPhase::Installed => {
            let Some(v) = st.version.as_deref().filter(|v| !v.is_empty()) else {
                return InstalledNoticeEffect::None;
            };
            match state {
                InstalledNoticeState::Announced { version } if version == v => InstalledNoticeEffect::None,
                _ => {
                    *state = InstalledNoticeState::Announced { version: v.to_owned() };
                    InstalledNoticeEffect::Wake
                }
            }
        }
        UpdaterPhase::Checking | UpdaterPhase::Idle | UpdaterPhase::Error => InstalledNoticeEffect::None,
        UpdaterPhase::Disabled | UpdaterPhase::UpToDate | UpdaterPhase::Downloading => {
            *state = InstalledNoticeState::None;
            InstalledNoticeEffect::None
        }
    }
}
