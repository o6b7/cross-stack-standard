<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\StampsServerOwnedFields;
use Illuminate\Database\Eloquent\Attributes\Guarded;
use Illuminate\Database\Eloquent\Model;

#[Guarded(['id'])]
final class Note extends Model
{
    use StampsServerOwnedFields;

    /** @return array<string, string> */
    public function serverOwnedFields(): array
    {
        return ['user_id' => 'id'];
    }
}
