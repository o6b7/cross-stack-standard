<?php

namespace App\Legacy;

final class PriceRounding
{
    /**
     * The old importer still passes prices as numeric strings, which loose typing converts.
     */
    public static function toCents(float $price): int
    {
        return (int) round($price * 100);
    }
}
