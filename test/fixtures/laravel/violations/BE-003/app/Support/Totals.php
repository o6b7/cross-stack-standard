<?php

declare(strict_types=1);

namespace App\Support;

final class Totals
{
    /** @param list<int> $amounts */
    public static function sum(array $amounts)
    {
        return array_sum($amounts);
    }
}
