<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

final class RefundOrderController extends Controller
{
    public function __invoke(Order $order): JsonResponse
    {
        Gate::authorize('refund', $order);

        return response()->json(['data' => $order], 202);
    }
}
