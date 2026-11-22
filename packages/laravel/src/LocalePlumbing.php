<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use PhpToken;

/**
 * The I18N-009 gate: while the i18n module is off, the server carries no locale plumbing, the
 * no-half-state rule of decision record 0077. It looks in three places:
 *
 * - the lang directory: strings for a locale other than the app locale, as a directory, a JSON
 *   file or a package's override under `lang/vendor/`;
 * - the PHP files of `app/`, `routes/` and `bootstrap/`: calls that switch or negotiate the
 *   locale, the contract and traits that localize recipients and models, and in `bootstrap/`
 *   any name that mentions a locale or localization, such as a locale middleware;
 * - the migrated schema: per-locale copies of a column, locale columns and translation tables.
 *
 * Each place is a heuristic with known gaps, which the rule registry lists as the gate's
 * evasions.
 */
final class LocalePlumbing
{
    public const RULE = 'I18N-009';

    public const MODULE = 'i18n';

    /** Functions and methods, compared case-insensitively, that switch or negotiate the locale. */
    private const CALLS = ['getpreferredlanguage', 'setfallbacklocale', 'setlocale', 'uselocale'];

    /** The contract and traits, by their last name segment, that localize recipients and models. */
    private const LOCALIZING_TYPES = ['haslocalepreference', 'hastranslations', 'translatable'];

    /**
     * ISO 639-1 codes of widely used languages that mark a per-locale column, as in `title_de`.
     * Codes that also read as English column suffixes are left out, such as id, no, to, ms, hr,
     * km, kg, mg, ml, lb, os, as, ts, mi, ha and sq; the app locale's language is always added.
     */
    private const LANGUAGES = [
        'ar', 'bg', 'bn', 'cs', 'da', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fr', 'he', 'hi', 'hu', 'it',
        'ja', 'ko', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sr', 'sv', 'th', 'tr', 'uk', 'ur', 'vi', 'zh',
    ];

    /** Tables that store translations, besides the `*_translations` tables of a model. */
    private const TRANSLATION_TABLES = ['language_lines', 'translations'];

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}):
     * none while the manifest turns the i18n module on, and a problem when the schema has no
     * tables, because a check of an empty schema would pass whatever the migrations hold. An
     * allowlist entry names a lang entry or a PHP file by its path relative to the project
     * root, a column as `table.column` and a table by its name.
     *
     * `$schema` returns the migrated tables other than the migrations table, each with its
     * columns. It is called only while the module is off.
     *
     * @param  string  $locale  The app locale, `config('app.locale')`.
     * @param  string  $langPath  The app's lang directory, `lang_path()`.
     * @param  callable(): array<string, list<string>>  $schema
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(
        string $appPath,
        string $locale,
        string $langPath,
        callable $schema,
        ?string $today = null,
    ): array {
        $manifest = Manifest::find($appPath);
        if ($manifest->moduleEnabled(self::MODULE)) {
            return [];
        }
        $tables = $schema();
        $problems = $manifest->allowlist(self::RULE, $today)->problems([
            ...self::inLang($manifest, $langPath, $locale),
            ...self::inCode($manifest, $appPath),
            ...self::inSchema($tables, $locale),
        ]);
        if ($tables === []) {
            $problems[] = 'the migrated schema has no tables, so per-locale columns cannot be ruled out; '
                .'the test database must hold the migrated schema';
        }

        return $problems;
    }

    /**
     * Strings for locales other than `$locale`: a directory or a JSON file of the lang
     * directory, and a package's locale directory or JSON file under `lang/vendor/<package>/`.
     *
     * @return list<Finding>
     */
    public static function inLang(Manifest $manifest, string $langPath, string $locale): array
    {
        $langPath = rtrim($langPath, '/\\');
        $entries = [];
        foreach (self::entries($langPath) as $name) {
            if ($name !== 'vendor') {
                $entries[] = $langPath.'/'.$name;

                continue;
            }
            foreach (self::entries($langPath.'/vendor') as $package) {
                foreach (self::entries($langPath.'/vendor/'.$package) as $packageEntry) {
                    $entries[] = $langPath.'/vendor/'.$package.'/'.$packageEntry;
                }
            }
        }
        $findings = [];
        foreach ($entries as $entry) {
            $name = basename($entry);
            $entryLocale = is_dir($entry) ? $name : (str_ends_with($name, '.json') ? substr($name, 0, -5) : null);
            if ($entryLocale !== null && $entryLocale !== $locale) {
                $path = $manifest->relativePath($entry);
                $findings[] = new Finding($path, "{$path} holds strings for the locale {$entryLocale}, and the app locale is {$locale}");
            }
        }

        return $findings;
    }

    /**
     * Locale plumbing in the PHP files of `app/`, `routes/` and `bootstrap/`.
     *
     * @return list<Finding>
     */
    public static function inCode(Manifest $manifest, string $appPath): array
    {
        $findings = [];
        foreach (['app', 'routes', 'bootstrap'] as $dir) {
            foreach (PhpFiles::under($appPath, $dir) as $file) {
                $path = $manifest->relativePath($file);
                foreach (self::localeCode(PhpFiles::read($file, $path), $dir === 'bootstrap') as [$line, $what]) {
                    $findings[] = new Finding($path, "{$path}:{$line}: {$what}");
                }
            }
        }

        return $findings;
    }

    /**
     * The locale plumbing in a PHP source, in source order, as line and description: a call to
     * or a declaration of a function or method that switches or negotiates the locale, a name of
     * a localizing contract or trait, and with `$bootstrap` any name that mentions a locale or
     * localization. Names in comments and strings do not count, and neither does a `setlocale()`
     * call that leaves the app's locale alone ({@see leavesTheAppLocale()}).
     *
     * @return list<array{int, string}>
     */
    public static function localeCode(string $code, bool $bootstrap = false): array
    {
        $tokens = array_values(array_filter(
            PhpToken::tokenize($code),
            static fn (PhpToken $token): bool => ! $token->isIgnorable(),
        ));
        $found = [];
        foreach ($tokens as $index => $token) {
            if (! $token->is([T_STRING, T_NAME_QUALIFIED, T_NAME_FULLY_QUALIFIED, T_NAME_RELATIVE])) {
                continue;
            }
            $segments = explode('\\', $token->text);
            $last = strtolower((string) array_pop($segments));
            if (in_array($last, self::CALLS, true) && ($tokens[$index + 1] ?? null)?->is('(') === true) {
                if (! self::leavesTheAppLocale($tokens, $index)) {
                    $found[] = [$token->line, "{$token->text}() switches or negotiates the locale"];
                }
            } elseif (in_array($last, self::LOCALIZING_TYPES, true)) {
                $found[] = [$token->line, "{$token->text} localizes recipients or models"];
            } elseif ($bootstrap && preg_match('/locale|locali[sz]/i', $token->text) === 1) {
                $found[] = [$token->line, "{$token->text} wires locale handling into the app"];
            }
        }

        return $found;
    }

    /**
     * Whether the locale call at `$index` leaves the app's locale alone: PHP's own `setlocale()`
     * setting only the process's character type, as `setlocale(LC_CTYPE, 'en_US.UTF-8')` does
     * before a shell command, or reading the current setting, as `setlocale(LC_ALL, '0')` does.
     * The app's own calls, such as `App::setLocale('ar')`, take no category, so they never match.
     *
     * @param  list<PhpToken>  $tokens
     */
    private static function leavesTheAppLocale(array $tokens, int $index): bool
    {
        return ltrim($tokens[$index + 2]->text ?? '', '\\') === 'LC_CTYPE'
            || in_array(($tokens[$index + 4] ?? null)?->text, ["'0'", '"0"', '0'], true);
    }

    /**
     * Locale plumbing in the schema: a column copied per locale (`name_ar` beside `name`, or
     * beside another locale's copy such as `name_en`; a region may follow, as in `name_pt_br`), a
     * `locale` or `*_locale` column, and a translations table (`*_translations`, `translations`,
     * `language_lines`).
     *
     * @param  array<string, list<string>>  $schema  Tables and their columns.
     * @param  string  $locale  The app locale, whose language counts as a column suffix.
     * @return list<Finding>
     */
    public static function inSchema(array $schema, string $locale): array
    {
        $languages = self::LANGUAGES;
        $appLanguage = strtolower(strtok($locale, '-_') ?: '');
        if (preg_match('/\A[a-z]{2,3}\z/', $appLanguage) === 1 && ! in_array($appLanguage, $languages, true)) {
            $languages[] = $appLanguage;
        }
        $copy = '/\A(.+)_('.implode('|', $languages).')(?:_([a-z]{2}))?\z/';
        ksort($schema, SORT_STRING);
        $findings = [];
        foreach ($schema as $table => $columns) {
            $table = (string) $table;
            $lowerTable = strtolower($table);
            if (in_array($lowerTable, self::TRANSLATION_TABLES, true) || str_ends_with($lowerTable, '_translations')) {
                $findings[] = new Finding($table, "table {$table} stores translations");
            }
            $names = array_map(strtolower(...), $columns);
            $copies = [];
            foreach ($columns as $column) {
                $name = strtolower($column);
                if ($name === 'locale' || str_ends_with($name, '_locale')) {
                    $findings[] = new Finding("{$table}.{$column}", "column {$table}.{$column} stores a locale");
                } elseif (preg_match($copy, $name, $parts) === 1) {
                    $copies[$parts[1]][] = [$column, $parts[2].(isset($parts[3]) ? '_'.$parts[3] : '')];
                }
            }
            foreach ($copies as $base => $variants) {
                $base = (string) $base;
                if (! in_array($base, $names, true) && count(array_unique(array_column($variants, 1))) < 2) {
                    continue;
                }
                foreach ($variants as [$column]) {
                    $findings[] = new Finding("{$table}.{$column}", "column {$table}.{$column} holds one locale's copy of {$base}");
                }
            }
        }

        return $findings;
    }

    /**
     * The names in a directory, in byte order, without hidden ones; none when it is not a
     * directory.
     *
     * @return list<string>
     */
    private static function entries(string $dir): array
    {
        $names = is_dir($dir) ? scandir($dir) : false;

        return $names === false
            ? []
            : array_values(array_filter($names, static fn (string $name): bool => ! str_starts_with($name, '.')));
    }
}
