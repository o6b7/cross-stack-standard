# cross-stack-standard-laravel

Helpers for the Cross-Stack Standard's Pest gates, and its PHPStan extension, for Laravel JSON
APIs. The Composer package is `o6b7/cross-stack-standard-laravel`.

The package is not published. The plugin's kit carries a copy of it
(`templates/laravel/vendor/laravel/`), for a project to install from a Composer path repository
pinned to the kit's version, so that the gate code matches the Standard version the project adopted
([decision record 0017](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0017-vendored-gate-packages.md)).

## What it holds

| Part                                        | What it does                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CrossStackStandard\Laravel\Manifest`       | Finds the project's `.cross-stack/standard.json` from the Laravel app's directory (the project root or one of its `trackRoots.laravel` directories), reads the modules and the allowlist directory, and names a file by its path from the project root.                                      |
| `CrossStackStandard\Laravel\Allowlist`      | Reads a rule's dated allowlist, `<allowlistsDir>/<RULE-ID>.json`. An entry allows its `match` through its `expires` date (UTC); an expired entry allows nothing. `problems()` turns a gate's findings into its verdict: each finding no entry excuses, then each entry that excuses nothing. |
| `CrossStackStandard\Laravel\Finding`        | One finding of a gate: the `match` an allowlist entry would name, and the message.                                                                                                                                                                                                           |
| `CrossStackStandard\Laravel\StrictTypes`    | BE-001: every namespaced PHP file that Pint formats by default declares `strict_types=1`, read with PHP's tokenizer as PHP reads it.                                                                                                                                                         |
| `CrossStackStandard\Laravel\LocalePlumbing` | I18N-009: while the `i18n` module is off, no strings for a second locale under `lang/`, no code in `app/`, `routes/` and `bootstrap/` that switches or negotiates the locale, and no per-locale columns, locale columns or translation tables in the schema the gate passes in.              |
| `CrossStackStandard\Laravel\PhpFiles`       | Lists the PHP files Pint formats by default, for the gates that read them. Internal.                                                                                                                                                                                                         |
| `extension.neon`                            | The PHPStan extension that registers the Standard's PHPStan rules. It holds no rules yet.                                                                                                                                                                                                    |

The classes read configuration the way the project tool (`.cross-stack/bin/cross-stack.mjs`)
does. The tool validates the files in full (`check-standard-config`, `check-allowlists`); these
classes read only what a gate needs and throw `CrossStackStandard\Laravel\ConfigurationError` on
anything they cannot read, so a gate stops with an error instead of a verdict.

```php
use CrossStackStandard\Laravel\Manifest;
use CrossStackStandard\Laravel\StrictTypes;

$manifest = Manifest::find(base_path());

$manifest->moduleEnabled('i18n');           // true only when the manifest turns the module on
$manifest->allowlist('BE-001')->matches(); // the `match` of every entry still valid today

StrictTypes::problems(base_path());        // BE-001's verdict: [] when the gate passes
```

PHP 8.3 or later. The package has no runtime dependencies.

## Development

```sh
composer install
composer test      # Pest
composer analyse   # PHPStan at level max, for PHP 8.3
composer lint      # Pint
```

From the repository root, `npm test` runs all three when the package's development dependencies
are installed. The repository's CI installs them and requires the run.

## License

MIT. See [LICENSE](LICENSE).
