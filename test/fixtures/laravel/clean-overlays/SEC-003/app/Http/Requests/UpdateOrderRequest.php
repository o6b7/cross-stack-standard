<?php

declare(strict_types=1);

namespace App\Http\Requests;

final class UpdateOrderRequest extends OrderOwnerRequest
{
    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['reference' => ['sometimes', 'string', 'max:64']];
    }
}
