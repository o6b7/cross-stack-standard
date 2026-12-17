<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\ImportOrdersController;
use App\Http\Controllers\Api\V1\LoginController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\RefundOrderController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::post('login', LoginController::class);

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('orders', [OrderController::class, 'index']);
        Route::get('orders/{order}', [OrderController::class, 'show'])->can('view', 'order');
        Route::post('orders', [OrderController::class, 'store']);
        Route::patch('orders/{order}', [OrderController::class, 'update']);
        Route::delete('orders/{order}', [OrderController::class, 'destroy']);
        Route::post('orders/import', ImportOrdersController::class);
        Route::post('orders/{order}/refund', RefundOrderController::class);
    });
});
