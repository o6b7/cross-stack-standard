<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use FilesystemIterator;
use RecursiveCallbackFilterIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/**
 * Lists the PHP source files of a Laravel app with Pint's default finder settings, so that a
 * gate reads the files the formatter formats: `*.php` files other than Blade templates and the
 * IDE helper files, skipping hidden files and directories, the directories named vendor, build,
 * node_modules and storage at any depth, and the app's `bootstrap/cache`. Links to directories
 * are not followed.
 *
 * @internal
 */
final class PhpFiles
{
    private const SKIPPED_DIRS = ['build', 'node_modules', 'storage', 'vendor'];

    private const SKIPPED_FILES = ['_ide_helper.php', '_ide_helper_actions.php', '_ide_helper_models.php'];

    private const SKIPPED_PATH = 'bootstrap/cache';

    /**
     * The PHP files of the app in `$appPath`, or of its directory `$dir`, as absolute paths with
     * forward slashes, in byte order. A missing directory has none.
     *
     * @param  string  $dir  An app-relative directory, such as `routes`; empty for the whole app.
     * @return list<string>
     */
    public static function under(string $appPath, string $dir = ''): array
    {
        $app = realpath($appPath);
        if ($app === false) {
            return [];
        }
        $app = str_replace('\\', '/', $app);
        $start = $dir === '' ? $app : $app.'/'.trim($dir, '/');
        if (! is_dir($start) || is_link($start)) {
            return [];
        }
        $skippedPath = $app.'/'.self::SKIPPED_PATH;
        $tree = new RecursiveCallbackFilterIterator(
            new RecursiveDirectoryIterator($start, FilesystemIterator::SKIP_DOTS),
            static function (SplFileInfo $entry) use ($skippedPath): bool {
                $name = $entry->getFilename();
                if (str_starts_with($name, '.')) {
                    return false;
                }
                if ($entry->isDir()) {
                    return ! $entry->isLink()
                        && ! in_array($name, self::SKIPPED_DIRS, true)
                        && str_replace('\\', '/', $entry->getPathname()) !== $skippedPath;
                }

                return str_ends_with($name, '.php')
                    && ! str_ends_with($name, '.blade.php')
                    && ! in_array($name, self::SKIPPED_FILES, true);
            },
        );
        $files = [];
        foreach (new RecursiveIteratorIterator($tree) as $file) {
            if ($file instanceof SplFileInfo) {
                $files[] = str_replace('\\', '/', $file->getPathname());
            }
        }
        sort($files, SORT_STRING);

        return $files;
    }

    /**
     * The contents of a file the scan found.
     *
     * @param  string  $display  The path used in messages.
     */
    public static function read(string $file, string $display): string
    {
        $code = is_readable($file) ? file_get_contents($file) : false;
        if ($code === false) {
            throw new ConfigurationError("{$display} cannot be read");
        }

        return $code;
    }
}
