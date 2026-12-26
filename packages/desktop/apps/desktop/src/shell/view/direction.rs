use super::Align;

/// CSS `text-left` in a right-to-left window: the left edge, which a right-to-left text's
/// `End` is. `Start` left to right.
pub(crate) fn text_left() -> Align {
    match opencode_i18n::direction() {
        opencode_i18n::Direction::Ltr => Align::Start,
        opencode_i18n::Direction::Rtl => Align::End,
    }
}

/// The window's layout direction: the language's (`language.direction()`).
pub(crate) fn ui_direction() -> rune::Direction {
    match opencode_i18n::direction() {
        opencode_i18n::Direction::Ltr => rune::Direction::Ltr,
        opencode_i18n::Direction::Rtl => rune::Direction::Rtl,
    }
}
