<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\ForgotPasswordController;
use App\Http\Controllers\Api\V1\LoginController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\PaymentWebhookController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::post('login', LoginController::class)->middleware('throttle:login');
    Route::post('password/forgot', ForgotPasswordController::class);
    Route::post('webhooks/payments', PaymentWebhookController::class);

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::apiResource('orders', OrderController::class)->only(['index', 'store']);
    });
});
