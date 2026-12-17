<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Unit/ArchTest.php by /cross-stack-standard:adopt and replaced by
// /cross-stack-standard:upgrade. Keep the project's own architecture tests in a file of their own.

use CrossStackStandard\Laravel\Manifest;
use Pest\Preset;

/*
 * The Standard's architecture tests. Each test is named after the gate it is: the rule ID in
 * brackets, then what the rule requires, exactly as the rule registry records the gate id. The
 * registry check finds each test by that name, and the fixture matrix runs it alone, so renaming
 * a test or moving it out of a configured test suite turns its rule's gate off.
 */

/*
 * SEC-001, through Pest's security preset over the application's namespaces. Factories and
 * seeders are left out: rand(), shuffle() and array_rand() pick their sample data, and they never
 * run in production. The preset also ignores the match of every entry still valid in
 * .cross-stack/allowlists/SEC-001.json, as Pest's ignoring() takes it: a function the preset
 * lists, or a class or namespace name, which covers every class whose name starts with it (end a
 * namespace with a backslash to leave out a sibling that shares its start). The allowlist is read
 * when the test runs, not when Pest loads the file, so a broken allowlist fails this test only.
 * `new Preset` is what `$this->preset()` returns; PHPStan has no type for `$this` in an arch()
 * closure.
 */
arch('[SEC-001] application code uses no insecure PHP functions', function () {
    (new Preset)->security()->ignoring([
        'Database\Factories',
        'Database\Seeders',
        ...Manifest::find(dirname(__DIR__, 2))->allowlist('SEC-001')->matches(),
    ]);
});
