<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Invoice extends Model
{
    public function total(): float
    {
        return round($this->getAttribute('total'), 2);
    }

    public function currency(): string
    {
        return (string) $this->getAttribute('currency'); // @phpstan-ignore cast.string (the column is a non-null ISO code)
    }
}
