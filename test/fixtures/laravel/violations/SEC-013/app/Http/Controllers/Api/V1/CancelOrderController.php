<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateOrderRequest;
use App\Models\Order;
use Illuminate\Http\JsonResponse;

final class CancelOrderController extends Controller
{
    public function __invoke(UpdateOrderRequest $request, Order $order): JsonResponse
    {
        $order->forceFill(['reference' => $request->input('reference')])->save();

        return response()->json(['data' => $order]);
    }
}
