<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

/**
 * Something a gate found. An allowlist entry excuses it by naming its `match`, such as a
 * project-relative path or a `table.column`; `message` says what was found and where.
 */
final class Finding
{
    public function __construct(
        public readonly string $match,
        public readonly string $message,
    ) {}
}
