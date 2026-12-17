<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

final class UserPolicy
{
    /** A user sees their own account. */
    public function view(User $user, User $model): bool
    {
        return $user->is($model);
    }
}
