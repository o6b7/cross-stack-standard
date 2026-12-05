<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Pest.php by /cross-stack-standard:adopt when the project has none. The
// project's own from then on: /cross-stack-standard:upgrade leaves it alone.

use Tests\TestCase;

/*
 * Pest's bootstrap. The Feature tests run in the app, booted through the project's TestCase; the
 * Standard's gates under tests/Feature/CrossStackStandard/ need exactly that binding.
 */
pest()->extend(TestCase::class)->in('Feature');
