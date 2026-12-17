<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Requests\UpdateOrderRequest;
use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Attributes\Controllers\Authorize;
use Illuminate\Support\Facades\Gate;

final class OrderController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', Order::class);

        return response()->json(['data' => []]);
    }

    public function show(Order $order): JsonResponse
    {
        return response()->json(['data' => $order]);
    }

    public function store(StoreOrderRequest $request): JsonResponse
    {
        return response()->json(['data' => $request->validated()], 201);
    }

    public function update(UpdateOrderRequest $request, Order $order): JsonResponse
    {
        return response()->json(['data' => $order->fill($request->validated())]);
    }

    #[Authorize('delete', 'order')]
    public function destroy(Order $order): JsonResponse
    {
        return response()->json(null, 204);
    }
}
