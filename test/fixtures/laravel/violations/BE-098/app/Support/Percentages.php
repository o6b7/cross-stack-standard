<?php

declare(strict_types=1);

namespace App\Support;

final class Percentages
{
    public static function of(int $part, int $whole): float
    {
        // @phpstan-ignore-next-line
        return round($part / $whole * 100, 1);
    }
}
