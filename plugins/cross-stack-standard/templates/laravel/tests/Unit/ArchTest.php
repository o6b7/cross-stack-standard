<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Unit/ArchTest.php by /cross-stack-standard:adopt and replaced by
// /cross-stack-standard:upgrade. Keep the project's own architecture tests in a file of their own.

/*
 * The Standard's architecture tests. Each test is named after the gate it is: the rule ID in
 * brackets, then what the rule requires, exactly as the rule registry records the gate id. The
 * registry check finds each test by that name, and the fixture matrix runs it alone, so renaming
 * a test or moving it out of a configured test suite turns its rule's gate off.
 */
