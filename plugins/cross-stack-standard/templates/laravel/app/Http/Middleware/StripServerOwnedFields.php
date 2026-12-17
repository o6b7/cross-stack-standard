<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to app/Http/Middleware/StripServerOwnedFields.php by /cross-stack-standard:adopt when a
// model guards only its key; the project owns it afterwards.

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * SEC-014: removes the fields the server owns from the input of a request, from its body, its
 * query string and a JSON body, before validation or an action can read them. A model that guards
 * only its key leaves these columns mass assignable, so they reach a model only from the server:
 * the creating hook (App\Models\Concerns\StampsServerOwnedFields) or code that sets them
 * explicitly. The fields are the middleware's parameters, the columns that
 * rules.SEC-014.serverOwnedFields names in .cross-stack/standard.json. bootstrap/app.php prepends
 * it to each middleware group that serves write routes:
 *
 *     $middleware->api(prepend: [StripServerOwnedFields::class.':user_id']);
 *
 * The kit's SEC-014 test sends each field to every write route's copy of the middleware and fails
 * when one gets through. A nested key is kept: a list of members may carry each member's user_id.
 */
final class StripServerOwnedFields
{
    public function handle(Request $request, Closure $next, string ...$fields): Response
    {
        foreach ($fields as $field) {
            $request->request->remove($field);
            $request->query->remove($field);
            if ($request->isJson()) {
                $request->json()->remove($field);
            }
        }

        return $next($request);
    }
}
