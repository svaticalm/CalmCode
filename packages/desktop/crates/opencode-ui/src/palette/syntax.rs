use rune::Color;
use rune_kit::syntax::SyntaxTheme;

/// A diff's colours (`session-ui/src/pierre/index.ts`, `diff-changes.css`).
#[derive(Clone, Copy, Debug)]
pub struct DiffInk {
    /// `--text-diff-add-base` and `-delete-base`: a count's `+N -M` and a file's status letter.
    /// At run time they resolve to `state-fg-success` and `state-fg-danger`.
    pub add_text: Color,
    pub del_text: Color,
    /// `--icon-diff-add-base` and `-delete-base`: a file row's Created and Deleted
    /// (`message-part.css`, `[data-slot="apply-patch-change"]`), as they resolve at run time.
    pub add_icon: Color,
    pub del_icon: Color,
    /// A changed line's fill, its number cell's too.
    pub add_line: Color,
    pub del_line: Color,
    /// [`Self::add_line`] and [`Self::del_line`] laid over the diff's background, opaque, for a
    /// row drawn on a surface of another colour.
    pub add_row: Color,
    pub del_row: Color,
    /// A changed word's fill, over its line's.
    pub add_word: Color,
    pub del_word: Color,
    /// A changed word's text.
    pub add_word_text: Color,
    pub del_word_text: Color,
    /// A changed line's 2 pt bar and number.
    pub add_bar: Color,
    pub del_bar: Color,
    /// The quiet row between hunks.
    pub separator: Color,
    /// An unchanged line under the pointer (Pierre's `lineHoverHighlight`: the diff's
    /// background mixed 3% toward black, 9% toward white in dark, in Lab). A changed line keeps
    /// its fill, which Pierre mixes toward itself.
    pub hover: Color,
    /// A selected line and its number (`--diffs-bg-selection`: `bg-accent` at 20%, over the
    /// diff's background), its number in `text-accent` (`--diffs-selection-number-fg`).
    pub selected: Color,
    /// The empty side of a split row (`--diffs-bg-context-gutter`, which session-ui puts on
    /// `[data-content-buffer]` in place of Pierre's hatching).
    pub empty: Color,
}

/// `menu-v2`'s standard look: Desktop's v1 tokens, as each theme resolves them.
#[derive(Clone, Copy, Debug)]
pub struct Standard {
    /// `surface-raised-stronger-non-alpha`: the surface.
    pub surface: Color,
    /// `text-strong`: an item's label.
    pub text: Color,
    /// `text-weak`: a group's label and a disabled item's.
    pub weak: Color,
    /// `surface-raised-base-hover`: the lit item.
    pub hover: Color,
    /// `icon-base`: a submenu's chevron.
    pub icon: Color,
}

/// Desktop's `syntax-*` tokens, as `highlight-theme.tsx` assigns them to token kinds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Code {
    pub comment: Color,
    pub string: Color,
    pub keyword: Color,
    pub primitive: Color,
    pub property: Color,
    pub ty: Color,
    pub constant: Color,
    pub punctuation: Color,
    pub variable: Color,
    /// `variable.parameter`: the v1 `text-base`.
    pub parameter: Color,
    /// `link_text` in Markdown.
    pub info: Color,
    pub operator: Color,
    pub regexp: Color,
}

/// Built-in `rune-highlights` names/aliases (`@pierre/highlights` 0.7.0, pinned Rune `974a6c17c2`)
/// whose lexers can emit `title` (`Syntax::Heading`), plus disabled `asciidoc`/`rst` if re-enabled.
static HEADING_LANGS: &[&str] = &[
    "adoc", "asciidoc", "beancount", "cucumber", "feature", "gherkin", "latex", "markdown", "md", "mdc",
    "mdx", "mediawiki", "org", "restructuredtext", "rst", "tex", "typ", "typst", "wiki", "wikitext",
];

/// Whether `lang` (ASCII case- and whitespace-insensitive) can emit `Syntax::Heading` (`title`).
/// `None`, `plain`, and `Lang::AUTO` cannot.
pub fn lang_can_emit_heading(lang: Option<&str>) -> bool {
    let Some(lang) = lang.map(str::trim_ascii) else { return false };
    HEADING_LANGS.iter().any(|&k| k.eq_ignore_ascii_case(lang))
}

impl Code {
    /// Desktop's highlight theme (`highlight-theme.tsx`) on rune-kit's token kinds: functions
    /// `syntax-primitive`, numbers and constants `syntax-constant`, properties and variables
    /// `syntax-variable`, attributes `syntax-property`, headings bold `syntax-keyword`.
    pub fn syntax(&self, base: SyntaxTheme, add: Color, del: Color) -> SyntaxTheme {
        self.syntax_for_lang(base, add, del, Some("markdown"))
    }

    /// Like [`Self::syntax`], omitting the bold `Heading` weight when `lang` cannot emit
    /// `Syntax::Heading` so `SyntaxTheme::has_weights()` stays `false` with identical output.
    pub fn syntax_for_lang(&self, base: SyntaxTheme, add: Color, del: Color, lang: Option<&str>) -> SyntaxTheme {
        use rune_kit::syntax::Syntax as K;
        // `Heading`/`Link` cover `title` and `link_text`.
        let theme = [
            (K::Keyword, self.keyword), (K::String, self.string), (K::Number, self.constant),
            (K::Comment, self.comment), (K::Type, self.ty), (K::Function, self.primitive),
            (K::Property, self.variable), (K::Punctuation, self.punctuation), (K::Inserted, add),
            (K::Deleted, del), (K::Parameter, self.parameter), (K::Heading, self.keyword),
            (K::Link, self.info), (K::Operator, self.operator), (K::Regex, self.regexp),
            (K::Attribute, self.property), (K::Variable, self.variable),
        ].into_iter().fold(base, |t, (k, c)| t.with(k, c));
        if lang_can_emit_heading(lang) { theme.with_weight(K::Heading, 700.0) } else { theme }
    }
}
