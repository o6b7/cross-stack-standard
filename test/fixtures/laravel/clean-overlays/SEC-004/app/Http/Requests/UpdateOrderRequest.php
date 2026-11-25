<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class UpdateOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('update', $this->route('order')) ?? false;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['reference' => ['sometimes', 'string', 'max:64']];
    }
}
