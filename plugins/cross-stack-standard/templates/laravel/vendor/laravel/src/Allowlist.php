<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use InvalidArgumentException;
use stdClass;

/**
 * A rule's dated allowlist, `<allowlistsDir>/<RULE-ID>.json`. An entry allows its `match`
 * through its `expires` date (UTC), as in the project tool's check-allowlists; an expired entry
 * allows nothing. What a `match` means is the rule's gate's to define, such as a project-relative
 * path or a route name.
 *
 * Only the fields a gate needs are read here. check-allowlists validates the whole file: the
 * schema, the reason and owner of every entry, duplicates and the expiry horizon.
 */
final class Allowlist
{
    private const RULE_ID = '/^(?:BE|WEB|MOB|SEC|I18N|UI|PROC|CI)-[0-9]{3}$/D';

    private const DATE = '/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/D';

    /**
     * The environment variable that names a file to record findings in. Adopting the Standard in
     * an existing project reads that file to write the project's first allowlist entries.
     */
    public const RECORD_ENV = 'CROSS_STACK_STANDARD_RECORD_FINDINGS';

    /**
     * @param  list<string>  $matches
     * @param  string  $file  The allowlist's project-relative path.
     */
    private function __construct(
        private readonly string $ruleId,
        private readonly array $matches,
        private readonly string $file,
    ) {}

    /**
     * Reads the rule's allowlist of the project. A missing file is an empty allowlist.
     *
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     */
    public static function read(Manifest $manifest, string $ruleId, ?string $today = null): self
    {
        if (preg_match(self::RULE_ID, $ruleId) !== 1) {
            throw new InvalidArgumentException(
                "{$ruleId} is not a rule ID (a track prefix and three digits)",
            );
        }
        $today ??= gmdate('Y-m-d');
        if (! self::isDate($today)) {
            throw new InvalidArgumentException("{$today} is not a date (YYYY-MM-DD)");
        }
        $relative = $manifest->allowlistsDir().'/'.$ruleId.'.json';
        $file = $manifest->root().'/'.$relative;
        if (is_link($file)) {
            // A link could point anywhere; check-allowlists refuses it too.
            throw new ConfigurationError("{$relative} is a symbolic link, not a regular file");
        }
        if (! file_exists($file)) {
            return new self($ruleId, [], $relative);
        }

        $document = JsonFile::readObject($file, $relative);
        if (($document->rule ?? null) !== $ruleId) {
            throw new ConfigurationError("{$relative}: rule must be \"{$ruleId}\"");
        }
        $entries = $document->entries ?? null;
        if (! is_array($entries)) {
            throw new ConfigurationError("{$relative}: entries must be a list");
        }
        $matches = [];
        foreach (array_values($entries) as $index => $entry) {
            $at = "{$relative}: entries[{$index}]";
            if (! $entry instanceof stdClass) {
                throw new ConfigurationError("{$at} must be an object");
            }
            $match = $entry->match ?? null;
            if (! is_string($match) || $match === '') {
                throw new ConfigurationError("{$at}.match must be a non-empty string");
            }
            $expires = $entry->expires ?? null;
            if (! is_string($expires) || ! self::isDate($expires)) {
                throw new ConfigurationError("{$at}.expires must be a date (YYYY-MM-DD)");
            }
            if ($expires >= $today && ! in_array($match, $matches, true)) {
                $matches[] = $match;
            }
        }

        return new self($ruleId, $matches, $relative);
    }

    public function ruleId(): string
    {
        return $this->ruleId;
    }

    /**
     * The `match` of every entry still valid, in file order.
     *
     * @return list<string>
     */
    public function matches(): array
    {
        return $this->matches;
    }

    /** Whether an entry still valid has exactly this `match`. */
    public function allows(string $match): bool
    {
        return in_array($match, $this->matches, true);
    }

    /**
     * A gate's verdict: the message of each finding that no entry still valid excuses, then a line
     * for each such entry that excuses no finding, so that the allowlist only shrinks. Empty when
     * the gate passes.
     *
     * When the environment variable {@see RECORD_ENV} names a file, each finding that no entry
     * excuses is also appended to it, as a line of JSON with the rule, the `match` an entry would
     * name and the message. Recording changes no verdict: the findings are returned all the same.
     *
     * @param  list<Finding>  $findings
     * @return list<string>
     */
    public function problems(array $findings): array
    {
        $problems = [];
        $excused = [];
        $open = [];
        foreach ($findings as $finding) {
            if ($this->allows($finding->match)) {
                $excused[$finding->match] = true;
            } else {
                $problems[] = $finding->message;
                $open[] = $finding;
            }
        }
        foreach ($this->matches as $match) {
            if (! isset($excused[$match])) {
                $problems[] = "{$this->file}: the entry for {$match} excuses nothing; remove it";
            }
        }
        $this->record($open);

        return $problems;
    }

    /** @param  list<Finding>  $open */
    private function record(array $open): void
    {
        $file = getenv(self::RECORD_ENV);
        if (! is_string($file) || $file === '' || $open === []) {
            return;
        }
        $lines = '';
        foreach ($open as $finding) {
            $lines .= json_encode(
                ['rule' => $this->ruleId, 'match' => $finding->match, 'message' => $finding->message],
                JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE,
            )."\n";
        }
        // The directory is checked first: a failed write raises a warning even when suppressed.
        if (! is_dir(dirname($file)) || @file_put_contents($file, $lines, FILE_APPEND | LOCK_EX) === false) {
            throw new ConfigurationError(
                "could not record the findings in {$file}, which ".self::RECORD_ENV.' names',
            );
        }
    }

    private static function isDate(string $text): bool
    {
        return preg_match(self::DATE, $text, $parts) === 1
            && checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]);
    }
}
