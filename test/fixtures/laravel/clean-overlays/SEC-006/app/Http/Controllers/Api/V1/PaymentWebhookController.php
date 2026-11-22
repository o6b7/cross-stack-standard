<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

final class PaymentWebhookController extends Controller
{
    public function __invoke(): JsonResponse
    {
        return response()->json(['message' => 'Accepted.'], 202);
    }
}
