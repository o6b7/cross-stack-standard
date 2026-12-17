<?php

declare(strict_types=1);

namespace App\Support;

final class Money
{
    public static function cents(int $amount):int{
        return $amount*100;
    }
}
