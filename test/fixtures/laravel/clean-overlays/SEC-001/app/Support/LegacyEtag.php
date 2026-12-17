<?php

declare(strict_types=1);

namespace App\Support;

final class LegacyEtag
{
    /**
     * The CDN still compares these tags with the ones it stored before the move to xxh128.
     */
    public static function for(string $contents): string
    {
        return '"'.md5($contents).'"';
    }
}
