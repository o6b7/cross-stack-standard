<?php

declare(strict_types=1);

namespace App\Services;

final class PasswordResetTokens
{
    public function issue(): string
    {
        return md5(uniqid());
    }
}
