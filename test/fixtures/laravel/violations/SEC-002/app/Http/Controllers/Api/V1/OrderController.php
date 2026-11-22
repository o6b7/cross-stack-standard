<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

final class OrderController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(['data' => []]);
    }

    public function show(string $order): JsonResponse
    {
        return response()->json(['data' => ['id' => $order]]);
    }

    public function store(): JsonResponse
    {
        return response()->json(['data' => []], 201);
    }

    public function update(string $order): JsonResponse
    {
        return response()->json(['data' => ['id' => $order]]);
    }

    public function destroy(string $order): JsonResponse
    {
        return response()->json(null, 204);
    }

    public function archive(string $order): JsonResponse
    {
        return response()->json(['data' => ['id' => $order, 'archived' => true]]);
    }
}
