<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use InvalidArgumentException;
use stdClass;

/**
 * The project's manifest, `.cross-stack/standard.json`, read the way the project tool
 * (`.cross-stack/bin/cross-stack.mjs`) reads it. The tool validates the file against the
 * published schema; this class reads only what the Pest gates need and fails on what it cannot
 * read.
 */
final class Manifest
{
    public const PATH = '.cross-stack/standard.json';

    public const DEFAULT_ALLOWLISTS_DIR = '.cross-stack/allowlists';

    /** The schema's project-relative directory: no leading slash, drive, `..` or glob characters. */
    private const PROJECT_DIR = '#^(?![/\\\\])(?![A-Za-z]:)(?!(?:.*/)?\.\.(?:/|$))[^\\\\*?{}\[\]]+$#D';

    private function __construct(
        private readonly string $root,
        private readonly stdClass $document,
    ) {}

    /**
     * Finds the manifest of the project that holds the Laravel app in `$appPath` (usually
     * `base_path()`): in that directory or the nearest parent that has one. The app must be the
     * project's laravel track, at the project root or in one of its `trackRoots.laravel`
     * directories.
     */
    public static function find(string $appPath): self
    {
        $app = realpath($appPath);
        if ($app === false || ! is_dir($app)) {
            throw new ConfigurationError("{$appPath} is not a directory");
        }
        $dir = $app;
        // file_exists(), so that a directory in the manifest's place stops the walk and load()
        // reports it.
        while (! file_exists($dir.'/'.self::PATH)) {
            $parent = dirname($dir);
            if ($parent === $dir) {
                throw new ConfigurationError(
                    'no '.self::PATH." in {$app} or any directory above it; adopt the Standard first",
                );
            }
            $dir = $parent;
        }
        $manifest = self::load($dir);
        $manifest->assertLaravelRoot($app);

        return $manifest;
    }

    /** Reads `<root>/.cross-stack/standard.json`. */
    public static function load(string $root): self
    {
        $root = rtrim($root, '/\\');

        return new self($root, JsonFile::readObject($root.'/'.self::PATH, self::PATH));
    }

    /** The project root: the directory that holds `.cross-stack/`. */
    public function root(): string
    {
        return $this->root;
    }

    /**
     * The path of a file or directory inside the project, relative to the project root and with
     * forward slashes, as allowlist entries name paths. Links among its parent directories are
     * resolved; the entry itself is taken as named.
     */
    public function relativePath(string $path): string
    {
        $root = rtrim(str_replace('\\', '/', realpath($this->root) ?: $this->root), '/');
        $parent = realpath(dirname($path));
        $full = str_replace('\\', '/', $parent === false ? $path : $parent.'/'.basename($path));
        if (! str_starts_with($full, $root.'/')) {
            throw new InvalidArgumentException("{$path} is not inside the project in {$this->root}");
        }

        return substr($full, strlen($root) + 1);
    }

    /**
     * The tracks the manifest declares.
     *
     * @return list<string>
     */
    public function tracks(): array
    {
        $tracks = $this->document->tracks ?? null;

        return is_array($tracks) ? array_values(array_filter($tracks, is_string(...))) : [];
    }

    /** Whether a module is on: `true`, or an object whose `enabled` is not `false`. */
    public function moduleEnabled(string $module): bool
    {
        $modules = $this->document->modules ?? null;
        if (! $modules instanceof stdClass || ! property_exists($modules, $module)) {
            return false;
        }
        $setting = $modules->{$module};

        return $setting === true
            || ($setting instanceof stdClass && ($setting->enabled ?? true) !== false);
    }

    /**
     * The project-relative directory of the allowlist files: `allowlistsDir` when it is a valid
     * project directory, the default otherwise (check-standard-config reports an invalid one).
     */
    public function allowlistsDir(): string
    {
        $configured = $this->document->allowlistsDir ?? null;
        if (is_string($configured) && preg_match(self::PROJECT_DIR, $configured) === 1) {
            return rtrim($configured, '/');
        }

        return self::DEFAULT_ALLOWLISTS_DIR;
    }

    /** The rule's dated allowlist, as of `$today` (UTC, `YYYY-MM-DD`; default today). */
    public function allowlist(string $ruleId, ?string $today = null): Allowlist
    {
        return Allowlist::read($this, $ruleId, $today);
    }

    /**
     * A rule's option that holds a list of strings, `rules.<RULE-ID>.<option>`: empty when the
     * manifest does not set it. As the schema requires, `rules` and the rule's entry are objects
     * and the option is a list of distinct strings, each matching `$pattern`, which the gate that
     * reads the option passes in from the schema.
     *
     * @return list<string>
     */
    public function ruleStrings(string $ruleId, string $option, string $pattern): array
    {
        $found = $this->ruleOption($ruleId, $option);
        if ($found === null) {
            return [];
        }
        [$value, $path] = $found;
        if (! is_array($value)) {
            throw new ConfigurationError(self::PATH.": {$path} must be a list");
        }
        $strings = [];
        foreach (array_values($value) as $index => $item) {
            if (! is_string($item) || preg_match($pattern, $item) !== 1) {
                throw new ConfigurationError(self::PATH.": {$path}[{$index}] must be a string that matches {$pattern}");
            }
            if (in_array($item, $strings, true)) {
                throw new ConfigurationError(self::PATH.": {$path} names {$item} twice");
            }
            $strings[] = $item;
        }

        return $strings;
    }

    /**
     * A rule's option that holds one string, `rules.<RULE-ID>.<option>`: `$default` when the
     * manifest does not set it. As the schema requires, the string matches `$pattern`.
     */
    public function ruleString(string $ruleId, string $option, string $pattern, string $default): string
    {
        $found = $this->ruleOption($ruleId, $option);
        if ($found === null) {
            return $default;
        }
        [$value, $path] = $found;
        if (! is_string($value) || preg_match($pattern, $value) !== 1) {
            throw new ConfigurationError(self::PATH.": {$path} must be a string that matches {$pattern}");
        }

        return $value;
    }

    /**
     * A rule's option that maps names to strings, `rules.<RULE-ID>.<option>`: empty when the
     * manifest does not set it. As the schema requires, the option is an object whose values match
     * `$pattern`; each name must match `$namePattern`, which the schema cannot check.
     *
     * @return array<string, string>
     */
    public function ruleStringMap(string $ruleId, string $option, string $namePattern, string $pattern): array
    {
        $found = $this->ruleOption($ruleId, $option);
        if ($found === null) {
            return [];
        }
        [$value, $path] = $found;
        if (! $value instanceof stdClass) {
            throw new ConfigurationError(self::PATH.": {$path} must be an object");
        }
        $map = [];
        foreach (get_object_vars($value) as $name => $item) {
            $name = (string) $name;
            if (preg_match($namePattern, $name) !== 1) {
                throw new ConfigurationError(self::PATH.": {$path} names {$name}, which does not match {$namePattern}");
            }
            if (! is_string($item) || preg_match($pattern, $item) !== 1) {
                throw new ConfigurationError(self::PATH.": {$path}.{$name} must be a string that matches {$pattern}");
            }
            $map[$name] = $item;
        }

        return $map;
    }

    /**
     * The value of `rules.<RULE-ID>.<option>` with its path in the manifest, or null when the
     * manifest does not set it. As the schema requires, `rules` and the rule's entry are objects.
     *
     * @return array{mixed, string}|null
     */
    private function ruleOption(string $ruleId, string $option): ?array
    {
        $value = $this->document;
        $path = '';
        foreach (['rules', $ruleId, $option] as $key) {
            if (! $value instanceof stdClass) {
                throw new ConfigurationError(self::PATH.": {$path} must be an object");
            }
            if (! property_exists($value, $key)) {
                return null;
            }
            $value = $value->{$key};
            $path = ltrim("{$path}.{$key}", '.');
        }

        return [$value, $path];
    }

    private function assertLaravelRoot(string $app): void
    {
        if (! in_array('laravel', $this->tracks(), true)) {
            throw new ConfigurationError(
                "{$this->root}/".self::PATH.' does not declare the laravel track',
            );
        }
        foreach ($this->trackRootDirs('laravel') as $dir) {
            if (realpath($this->root.'/'.$dir) === $app) {
                return;
            }
        }
        throw new ConfigurationError(
            "the Laravel app in {$app} is neither the root of the project in {$this->root} nor one "
            .'of its trackRoots.laravel directories',
        );
    }

    /**
     * The track's project-relative directories: a string or a list, and `.` (the project root)
     * when the manifest names none. Callers compare them through realpath(), which also drops a
     * leading `./` and trailing slashes, as the project tool does.
     *
     * @return list<string>
     */
    private function trackRootDirs(string $track): array
    {
        $roots = $this->document->trackRoots ?? null;
        $value = $roots instanceof stdClass && property_exists($roots, $track)
            ? $roots->{$track}
            : '.';

        return array_values(array_filter(is_array($value) ? $value : [$value], is_string(...)));
    }
}
