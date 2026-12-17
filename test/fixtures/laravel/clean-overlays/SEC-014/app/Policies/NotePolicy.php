<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

final class NotePolicy
{
    /** Every signed-in user writes notes; the creating hook makes the note theirs. */
    public function create(User $user): bool
    {
        return true;
    }
}
