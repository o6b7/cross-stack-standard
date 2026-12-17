<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

final class ForgotPasswordController extends Controller
{
    public function __invoke(): JsonResponse
    {
        return response()->json(['message' => 'If the address is known, a reset link is on its way.'], 202);
    }
}
