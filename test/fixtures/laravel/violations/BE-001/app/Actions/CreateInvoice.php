<?php

namespace App\Actions;

final class CreateInvoice
{
    public function total(int $quantity, int $unitPriceInCents): int
    {
        return $quantity * $unitPriceInCents;
    }
}
