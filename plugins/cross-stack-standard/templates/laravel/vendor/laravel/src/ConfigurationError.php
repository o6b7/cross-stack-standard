<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use RuntimeException;

/**
 * The project's Standard configuration is missing or cannot be read. A gate that meets it stops
 * with an error instead of a verdict; the project tool's check-standard-config and
 * check-allowlists describe the problem in full.
 */
final class ConfigurationError extends RuntimeException {}
