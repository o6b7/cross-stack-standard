<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Requests\UpdateOrderRequest;
use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => Order::query()->where('reference', $request->string('search'))->get()]);
    }

    public function store(StoreOrderRequest $request): JsonResponse
    {
        return response()->json(['data' => Order::query()->create($request->validated())], 201);
    }

    public function update(UpdateOrderRequest $request, Order $order): JsonResponse
    {
        $order->fill($request->safe()->only(['reference']))->save();

        return response()->json(['data' => $order]);
    }
}
