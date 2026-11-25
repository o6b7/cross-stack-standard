<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\RouteEntry;

require_once __DIR__.'/Framework.php';

/*
 * Temporary projects: each test builds the files it needs in a directory of its own under the
 * system temp directory, and the test file's afterEach hook removes them.
 */

final class TemporaryProjects
{
    /** @var list<string> */
    public static array $dirs = [];
}

/**
 * Creates a project directory holding `$files` (project-relative path => contents) and returns
 * its real path.
 *
 * @param  array<string, string>  $files
 */
function project(array $files = []): string
{
    $dir = sys_get_temp_dir().'/csf-laravel-package-'.bin2hex(random_bytes(6));
    mkdir($dir, 0777, true);
    $dir = (string) realpath($dir);
    TemporaryProjects::$dirs[] = $dir;
    foreach ($files as $path => $contents) {
        $file = $dir.'/'.$path;
        if (! is_dir(dirname($file))) {
            mkdir(dirname($file), 0777, true);
        }
        file_put_contents($file, $contents);
    }

    return $dir;
}

/** A JSON document as a project file holds it. */
function json(mixed $value): string
{
    return json_encode($value, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n";
}

/**
 * A manifest that declares the laravel track, with `$fields` added.
 *
 * @param  array<string, mixed>  $fields
 */
function manifest(array $fields = []): string
{
    return json(['version' => '0.0.0', 'tracks' => ['laravel'], ...$fields]);
}

/**
 * An allowlist entry with the fields the schema requires.
 *
 * @return array<string, string>
 */
function entry(string $match, string $expires): array
{
    return ['match' => $match, 'reason' => 'converted in a later change', 'expires' => $expires, 'owner' => '@team'];
}

/**
 * The rule's allowlist document holding one entry, valid through 2999, per match.
 */
function allowlistOf(string $ruleId, string ...$matches): string
{
    return json(['rule' => $ruleId, 'entries' => array_map(fn (string $match): array => entry($match, '2999-12-31'), $matches)]);
}

/**
 * A route of a route table, as the kit's route tests build one, with a stand-in for the
 * framework's route object that names the route.
 *
 * @param  array<mixed>  $methods
 * @param  array<mixed>  $stack  The middleware a request to the route passes through.
 * @param  array<mixed>  $declared  The middleware declared for the route.
 * @return RouteEntry<TestRoute>
 */
function route(
    array $methods,
    string $uri,
    mixed $uses,
    array $stack = [],
    array $declared = [],
    bool $fallback = false,
    ?string $domain = null,
): RouteEntry {
    $method = is_string($methods[0] ?? null) ? strtoupper($methods[0]) : '';

    return new RouteEntry(new TestRoute("{$method} {$uri}"), $methods, $uri, $uses, $declared, $stack, $fallback, $domain);
}

/** The closure `$key` among those the app's function `$function` returns. */
function closureOf(string $function, string $key): Closure
{
    $closures = is_callable($function) ? $function() : null;
    $closure = is_array($closures) ? ($closures[$key] ?? null) : null;
    if (! $closure instanceof Closure) {
        throw new LogicException("{$function}() returns no closure {$key}");
    }

    return $closure;
}

/** The stand-in for the framework's route object in the route gates' tests. */
final class TestRoute
{
    public function __construct(public readonly string $name) {}
}

function removeProjects(): void
{
    foreach (TemporaryProjects::$dirs as $dir) {
        removeTree($dir);
    }
    TemporaryProjects::$dirs = [];
}

function removeTree(string $path): void
{
    if (is_link($path) || is_file($path)) {
        unlink($path);

        return;
    }
    if (! is_dir($path)) {
        return;
    }
    foreach (scandir($path) ?: [] as $name) {
        if ($name !== '.' && $name !== '..') {
            removeTree($path.'/'.$name);
        }
    }
    rmdir($path);
}
