<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Unit/CrossStackStandard/StrictTypesTest.php by /cross-stack-standard:adopt and
// replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\StrictTypes;

/*
 * BE-001: every PHP file of the app that Pint formats and that declares a namespace declares
 * strict_types=1, as PHP's tokenizer reads it. A file that keeps loose typing for now has an
 * entry in .cross-stack/allowlists/BE-001.json naming its path from the project root; the test
 * also fails on an entry that excuses nothing, so the list only shrinks.
 */
test('[BE-001] every namespaced PHP file declares strict types', function () {
    expect(StrictTypes::problems(dirname(__DIR__, 3)))->toBe([]);
});
