<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/ErrorResponsesTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Route;

use function Pest\Laravel\get;
use function Pest\Laravel\withExceptionHandling;

/*
 * SEC-012: with debug off, an error response tells the client nothing about the exception. The
 * test raises a RuntimeException and a QueryException through an api/ route and a web route,
 * asks for JSON, for HTML and for anything, and fails when a body holds the exception's message
 * (which carries the SQL), an exception class name, the file that threw or a stack trace, or
 * when the response is not a server error, because then the renderer was never reached.
 */
test('[SEC-012] error responses hide exception internals when debug is off', function () {
    withExceptionHandling();
    Exceptions::fake();
    config(['app.debug' => false]);
    $marker = 'cross-stack-standard-'.bin2hex(random_bytes(8));
    $actions = [
        'runtime' => fn () => throw new RuntimeException("internal detail {$marker}"),
        'query' => fn () => throw new QueryException(
            'testing',
            "select * from {$marker}",
            [],
            new RuntimeException("driver detail {$marker}"),
        ),
    ];
    $secrets = [
        $marker => 'the exception message',
        'RuntimeException' => 'an exception class name',
        'QueryException' => 'an exception class name',
        basename(__FILE__) => 'the file that threw',
        '{main}' => 'a stack trace',
    ];

    $problems = [];
    foreach ($actions as $name => $action) {
        foreach (["api/cross-stack-standard/sec-012/{$name}", "cross-stack-standard/sec-012/{$name}"] as $uri) {
            Route::get($uri, $action);
            foreach (['application/json', 'text/html', '*/*'] as $accept) {
                $response = get($uri, ['Accept' => $accept]);
                $request = "GET /{$uri} with Accept: {$accept} answered {$response->getStatusCode()}";
                if ($response->getStatusCode() < 500) {
                    $problems[] = "{$request}, not a server error";
                }
                $body = (string) $response->getContent();
                foreach ($secrets as $secret => $what) {
                    if (str_contains($body, (string) $secret)) {
                        $problems[] = "{$request} with {$what}";
                    }
                }
            }
        }
    }

    expect(array_values(array_unique($problems)))->toBe([]);
});
