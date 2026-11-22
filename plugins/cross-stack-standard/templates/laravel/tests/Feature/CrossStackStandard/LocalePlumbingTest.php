<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/LocalePlumbingTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\LocalePlumbing;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;

/*
 * I18N-009: while the i18n module is off, the server carries no locale plumbing: no strings for
 * a second locale under lang/, no code in app/, routes/ or bootstrap/ that switches or negotiates
 * the locale, and no per-locale columns, locale columns or translation tables in the schema. The
 * schema is read from the test database once `php artisan migrate` has run its pending
 * migrations there. A fragment kept on purpose has an entry in
 * .cross-stack/allowlists/I18N-009.json; the test also fails on an entry that excuses nothing.
 */
test('[I18N-009] ships no server locale plumbing without the i18n module', function () {
    $schema = function (): array {
        try {
            Artisan::call('migrate', ['--force' => true]);
        } catch (Throwable $error) {
            throw new RuntimeException(
                'I18N-009 reads the migrated schema, and migrating the test database failed: '
                    .$error->getMessage(),
                0,
                $error,
            );
        }
        // database.migrations is the table name, or an array that holds it, as Laravel reads it.
        $setting = config('database.migrations');
        $setting = is_array($setting) ? ($setting['table'] ?? null) : $setting;
        $migrations = is_string($setting) ? $setting : 'migrations';
        $tables = [];
        foreach (Schema::getTables() as $table) {
            if ($table['name'] !== $migrations) {
                $tables[$table['name']] = Schema::getColumnListing($table['name']);
            }
        }

        return $tables;
    };

    expect(LocalePlumbing::problems(base_path(), app()->getLocale(), lang_path(), $schema))->toBe([]);
});
