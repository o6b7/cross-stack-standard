<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to app/Models/Concerns/StampsServerOwnedFields.php by /cross-stack-standard:adopt when
// a model guards only its key; the project owns it afterwards.

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;

/**
 * SEC-014: stamps the columns the server owns when a model is created, from the authenticated
 * user. A model that guards only its key uses it, usually through its base model, which returns
 * from serverOwnedFields() each column with the attribute of the user that supplies it, as
 * rules.SEC-014.serverOwnedFields in .cross-stack/standard.json names them. A column that the
 * model's table does not have is skipped, and a value the code sets explicitly is kept. With no
 * authenticated user, as in a seeder, a console command or a queued job, nothing is stamped.
 *
 * The strip middleware (App\Http\Middleware\StripServerOwnedFields) keeps these fields out of
 * request input, so an explicit value comes from the server's own code. The kit's SEC-014 test
 * creates each model that guards only its key while a user is authenticated, and fails when a
 * server-owned column of its table is not stamped.
 *
 * @phpstan-require-extends Model
 */
trait StampsServerOwnedFields
{
    /** @var array<class-string, list<string>> The columns of each model's table, read once. */
    private static array $serverOwnedColumns = [];

    /**
     * The columns the server owns, each with the attribute of the authenticated user that
     * supplies it, as in ['user_id' => 'id'].
     *
     * @return array<string, string>
     */
    abstract public function serverOwnedFields(): array;

    public static function bootStampsServerOwnedFields(): void
    {
        static::creating(function (self $model): void {
            $user = Auth::user();
            if ($user === null) {
                return;
            }
            $columns = self::$serverOwnedColumns[$model::class]
                ??= $model->getConnection()->getSchemaBuilder()->getColumnListing($model->getTable());
            foreach ($model->serverOwnedFields() as $column => $attribute) {
                if (in_array($column, $columns, true) && ! array_key_exists($column, $model->getAttributes())) {
                    $model->setAttribute($column, data_get($user, $attribute));
                }
            }
        });
    }
}
