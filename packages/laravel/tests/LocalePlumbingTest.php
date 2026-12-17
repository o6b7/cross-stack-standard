<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\LocalePlumbing;
use CrossStackStandard\Laravel\Manifest;

afterEach(fn () => removeProjects());

/**
 * The tables Laravel 13's skeleton migrates, with Sanctum's tokens table.
 *
 * @return array<string, list<string>>
 */
function skeletonSchema(): array
{
    return [
        'users' => ['id', 'name', 'email', 'email_verified_at', 'password', 'remember_token', 'created_at', 'updated_at'],
        'password_reset_tokens' => ['email', 'token', 'created_at'],
        'sessions' => ['id', 'user_id', 'ip_address', 'user_agent', 'payload', 'last_activity'],
        'cache' => ['key', 'value', 'expiration'],
        'cache_locks' => ['key', 'owner', 'expiration'],
        'jobs' => ['id', 'queue', 'payload', 'attempts', 'reserved_at', 'available_at', 'created_at'],
        'job_batches' => ['id', 'name', 'total_jobs', 'pending_jobs', 'failed_jobs', 'failed_job_ids', 'options', 'cancelled_at', 'created_at', 'finished_at'],
        'failed_jobs' => ['id', 'uuid', 'connection', 'queue', 'payload', 'exception', 'failed_at'],
        'personal_access_tokens' => ['id', 'tokenable_type', 'tokenable_id', 'name', 'token', 'abilities', 'last_used_at', 'expires_at', 'created_at', 'updated_at'],
    ];
}

/**
 * The gate's problems for a project holding `$files`, with the skeleton schema and `$tables`.
 *
 * @param  array<string, string>  $files
 * @param  array<string, list<string>>  $tables
 * @return list<string>
 */
function localeProblems(array $files, array $tables = [], string $locale = 'en'): array
{
    $root = project(['.cross-stack/standard.json' => manifest(), ...$files]);

    return LocalePlumbing::problems($root, $locale, $root.'/lang', fn (): array => [...skeletonSchema(), ...$tables], '2026-11-22');
}

it('passes a stock app with only the app locale', function () {
    expect(localeProblems([
        'lang/en/validation.php' => "<?php\n\nreturn [];\n",
        'lang/en.json' => '{}',
        'lang/vendor/acme/en/messages.php' => "<?php\n\nreturn [];\n",
        'lang/README.md' => 'notes',
        'lang/.gitkeep' => '',
        'app/Http/Controllers/HomeController.php' => "<?php\nreturn app()->getLocale().__('home.title').trans('home.body');\n",
        'bootstrap/app.php' => "<?php\nreturn Application::configure(basePath: dirname(__DIR__))->withRouting(api: __DIR__.'/../routes/api.php')->create();\n",
    ]))->toBe([]);
});

it('passes without calling the schema while the i18n module is on', function () {
    $root = project([
        '.cross-stack/standard.json' => manifest(['modules' => ['i18n' => true], 'locales' => ['en', 'ar']]),
        'lang/ar/validation.php' => "<?php\n\nreturn [];\n",
        'app/Http/Middleware/SetLocale.php' => "<?php\napp()->setLocale('ar');\n",
    ]);

    $schema = fn (): array => throw new LogicException('the schema was read');

    expect(LocalePlumbing::problems($root, 'en', $root.'/lang', $schema))->toBe([]);
});

it('reports strings for another locale under lang/', function () {
    expect(localeProblems([
        'lang/en/validation.php' => "<?php\n\nreturn [];\n",
        'lang/ar/validation.php' => "<?php\n\nreturn [];\n",
        'lang/fr.json' => '{}',
        'lang/vendor/acme/en/messages.php' => "<?php\n\nreturn [];\n",
        'lang/vendor/acme/de/messages.php' => "<?php\n\nreturn [];\n",
        'lang/vendor/acme/es.json' => '{}',
    ]))->toBe([
        'lang/ar holds strings for the locale ar, and the app locale is en',
        'lang/fr.json holds strings for the locale fr, and the app locale is en',
        'lang/vendor/acme/de holds strings for the locale de, and the app locale is en',
        'lang/vendor/acme/es.json holds strings for the locale es, and the app locale is en',
    ]);
});

it('compares lang entries with the app locale, whatever it is', function () {
    expect(localeProblems(['lang/ar/validation.php' => "<?php\n\nreturn [];\n", 'lang/en/auth.php' => "<?php\n\nreturn [];\n"], [], 'ar'))
        ->toBe(['lang/en holds strings for the locale en, and the app locale is ar']);
});

it('reports code that switches or negotiates the locale, or localizes recipients and models', function () {
    expect(localeProblems([
        'app/Http/Middleware/SetLocale.php' => implode("\n", [
            '<?php',
            'namespace App\Http\Middleware;',
            'use Illuminate\Support\Facades\App;',
            'final class SetLocale {',
            '    public function handle($request, $next) {',
            "        App::setLocale(\$request->getPreferredLanguage(['en', 'ar']));",
            '        return $next($request);',
            '    }',
            '}',
        ]),
        'app/Models/Post.php' => implode("\n", [
            '<?php',
            'namespace App\Models;',
            'use Spatie\Translatable\HasTranslations;',
            'final class Post { use HasTranslations; }',
        ]),
        'app/Models/Product.php' => implode("\n", [
            '<?php',
            'namespace App\Models;',
            'final class Product { use \Astrotomic\Translatable\Translatable; }',
        ]),
        'app/Models/User.php' => implode("\n", [
            '<?php',
            'namespace App\Models;',
            'final class User implements \Illuminate\Contracts\Translation\HasLocalePreference {',
            '    public function preferredLocale(): string { return $this->locale; }',
            '}',
        ]),
        'app/Providers/AppServiceProvider.php' => implode("\n", [
            '<?php',
            '\Carbon\Carbon::setLocale(\'ar\');',
            '\setlocale(LC_TIME, \'ar_SA\');',
            '\Illuminate\Support\Number::useLocale(\'ar\');',
            'app(\'translator\')->setFallbackLocale(\'ar\');',
        ]),
        'routes/api.php' => "<?php\nRoute::get('/lang/{locale}', fn (string \$locale) => app()->setLocale(\$locale));\n",
    ]))->toBe([
        'app/Http/Middleware/SetLocale.php:6: setLocale() switches or negotiates the locale',
        'app/Http/Middleware/SetLocale.php:6: getPreferredLanguage() switches or negotiates the locale',
        'app/Models/Post.php:3: Spatie\Translatable\HasTranslations localizes recipients or models',
        'app/Models/Post.php:4: HasTranslations localizes recipients or models',
        'app/Models/Product.php:3: \Astrotomic\Translatable\Translatable localizes recipients or models',
        'app/Models/User.php:3: \Illuminate\Contracts\Translation\HasLocalePreference localizes recipients or models',
        'app/Providers/AppServiceProvider.php:2: setLocale() switches or negotiates the locale',
        'app/Providers/AppServiceProvider.php:3: \setlocale() switches or negotiates the locale',
        'app/Providers/AppServiceProvider.php:4: useLocale() switches or negotiates the locale',
        'app/Providers/AppServiceProvider.php:5: setFallbackLocale() switches or negotiates the locale',
        'routes/api.php:2: setLocale() switches or negotiates the locale',
    ]);
});

it('leaves a setlocale() call alone that sets only the character type or reads the setting', function () {
    expect(localeProblems([
        'app/Services/Transcoder.php' => implode("\n", [
            '<?php',
            'namespace App\Services;',
            'final class Transcoder {',
            '    public function run(): void {',
            "        setlocale(LC_CTYPE, 'en_US.UTF-8');",
            "        \\setlocale(\\LC_CTYPE, 'C.UTF-8');",
            "        \$current = setlocale(LC_ALL, '0');",
            '        setlocale(LC_ALL, $current);',
            '    }',
            '}',
        ]),
        'bootstrap/app.php' => "<?php\nsetlocale(LC_CTYPE, 'C.UTF-8');\n",
    ]))->toBe([
        'app/Services/Transcoder.php:8: setlocale() switches or negotiates the locale',
    ]);
});

it('ignores locale names in comments and strings, and reads of the current locale', function () {
    expect(localeProblems([
        'app/Support/Notes.php' => implode("\n", [
            '<?php',
            '// App::setLocale($locale) belongs to the i18n module.',
            '/** @see HasLocalePreference */',
            '$method = \'setLocale\';',
            '$current = app()->getLocale().app()->currentLocale();',
            'final class LocaleNames { public function locales(): array { return []; } }',
        ]),
    ]))->toBe([]);
});

it('reports names in bootstrap/ that wire locale handling, but not bootstrap/cache', function () {
    expect(localeProblems([
        'bootstrap/app.php' => implode("\n", [
            '<?php',
            'return Application::configure(basePath: dirname(__DIR__))',
            '    ->withMiddleware(function (Middleware $middleware) {',
            '        $middleware->append(\App\Http\Middleware\SetLocale::class);',
            '        $middleware->alias([\'localize\' => \Mcamara\LaravelLocalization\Middleware\LaravelLocalizationRoutes::class]);',
            '    })->create();',
        ]),
        'bootstrap/providers.php' => "<?php\nreturn [App\\Providers\\LocalisationServiceProvider::class];\n",
        'bootstrap/cache/packages.php' => "<?php\nreturn [Mcamara\\LaravelLocalization\\LaravelLocalizationServiceProvider::class];\n",
    ]))->toBe([
        'bootstrap/app.php:4: \App\Http\Middleware\SetLocale wires locale handling into the app',
        'bootstrap/app.php:5: \Mcamara\LaravelLocalization\Middleware\LaravelLocalizationRoutes wires locale handling into the app',
        'bootstrap/providers.php:2: App\Providers\LocalisationServiceProvider wires locale handling into the app',
    ]);
});

it('reports per-locale columns, locale columns and translation tables in the schema', function () {
    expect(localeProblems([], [
        'products' => ['id', 'name', 'name_ar', 'sku'],
        'pages' => ['id', 'title_en', 'title_ar', 'slug_pt_br', 'slug'],
        'profiles' => ['id', 'user_id', 'locale', 'preferred_locale'],
        'post_translations' => ['id', 'post_id', 'title'],
        'language_lines' => ['id', 'group', 'key', 'text'],
        'translations' => ['id', 'key', 'value'],
    ]))->toBe([
        'table language_lines stores translations',
        'column pages.title_en holds one locale\'s copy of title',
        'column pages.title_ar holds one locale\'s copy of title',
        'column pages.slug_pt_br holds one locale\'s copy of slug',
        'table post_translations stores translations',
        'column products.name_ar holds one locale\'s copy of name',
        'column profiles.locale stores a locale',
        'column profiles.preferred_locale stores a locale',
        'table translations stores translations',
    ]);
});

it('takes a lone locale-like suffix or a non-language suffix for an ordinary column', function () {
    expect(localeProblems([], [
        'measurements' => ['id', 'size_pt', 'duration_ms', 'phone_no', 'valid_to', 'weight_kg', 'started_at'],
        'orders' => ['id', 'order_no', 'customer_id', 'name_ka', 'name'],
    ]))->toBe([]);
});

it('counts the app locale\'s language as a column suffix', function () {
    expect(localeProblems([], ['products' => ['id', 'name', 'name_ka']], 'ka_GE'))
        ->toBe(['column products.name_ka holds one locale\'s copy of name']);
});

it('fails on an empty schema, which would rule out nothing', function () {
    $root = project(['.cross-stack/standard.json' => manifest()]);

    expect(LocalePlumbing::problems($root, 'en', $root.'/lang', fn (): array => []))->toBe([
        'the migrated schema has no tables, so per-locale columns cannot be ruled out; the test database must hold the migrated schema',
    ]);
});

it('takes a fragment out while an allowlist entry names it, and reports entries that excuse nothing', function () {
    expect(localeProblems([
        '.cross-stack/allowlists/I18N-009.json' => allowlistOf('I18N-009', 'lang/ar', 'app/Http/Middleware/SetLocale.php', 'products.name_ar', 'lang/de'),
        'lang/ar/validation.php' => "<?php\n\nreturn [];\n",
        'app/Http/Middleware/SetLocale.php' => "<?php\napp()->setLocale('ar');\napp()->setLocale('en');\n",
        'routes/api.php' => "<?php\napp()->setLocale('ar');\n",
    ], ['products' => ['id', 'name', 'name_ar']]))->toBe([
        'routes/api.php:2: setLocale() switches or negotiates the locale',
        '.cross-stack/allowlists/I18N-009.json: the entry for lang/de excuses nothing; remove it',
    ]);
});

it('names lang entries and files relative to the project root for an app in a track root', function () {
    $root = project([
        '.cross-stack/standard.json' => manifest(['trackRoots' => ['laravel' => 'api']]),
        'api/lang/ar/validation.php' => "<?php\n\nreturn [];\n",
        'api/routes/api.php' => "<?php\napp()->setLocale('ar');\n",
    ]);

    expect(LocalePlumbing::problems($root.'/api', 'en', $root.'/api/lang', fn (): array => skeletonSchema()))->toBe([
        'api/lang/ar holds strings for the locale ar, and the app locale is en',
        'api/routes/api.php:2: setLocale() switches or negotiates the locale',
    ]);
});

it('passes a missing lang directory', function () {
    $root = project(['.cross-stack/standard.json' => manifest()]);

    expect(LocalePlumbing::inLang(Manifest::load($root), $root.'/lang', 'en'))->toBe([]);
});

it('stops with an error instead of a verdict without a manifest', function () {
    $root = project(['lang/ar/validation.php' => '']);

    expect(fn () => LocalePlumbing::problems($root, 'en', $root.'/lang', fn (): array => skeletonSchema()))
        ->toThrow(ConfigurationError::class, 'adopt the Standard first');
});
