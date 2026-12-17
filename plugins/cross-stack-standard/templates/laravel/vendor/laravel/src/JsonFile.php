<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use JsonException;
use stdClass;

/**
 * Reads a project JSON file the way the project tool does: a leading byte-order mark is ignored,
 * and JSON objects stay objects, so an empty object is not mistaken for an empty list.
 *
 * @internal
 */
final class JsonFile
{
    /**
     * @param  string  $file  Absolute path.
     * @param  string  $display  The path used in messages.
     */
    public static function readObject(string $file, string $display): stdClass
    {
        if (is_dir($file)) {
            throw new ConfigurationError("{$display} is a directory, not a file");
        }
        if (! is_file($file) || ! is_readable($file)) {
            throw new ConfigurationError("{$display} does not exist or cannot be read");
        }
        $text = file_get_contents($file);
        if ($text === false) {
            throw new ConfigurationError("{$display} cannot be read");
        }
        if (str_starts_with($text, "\u{FEFF}")) {
            $text = substr($text, 3);
        }
        try {
            $value = json_decode($text, false, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $error) {
            throw new ConfigurationError("{$display} is not valid JSON: {$error->getMessage()}", 0, $error);
        }
        if (! $value instanceof stdClass) {
            throw new ConfigurationError("{$display} must hold a JSON object");
        }

        return $value;
    }
}
