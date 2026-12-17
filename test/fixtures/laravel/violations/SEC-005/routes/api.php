<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\LoginController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\ReportController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::post('login', LoginController::class);
    Route::get('reports', [ReportController::class, 'index']);
    Route::get('customers', [CustomerController::class, 'index']);

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::apiResource('orders', OrderController::class)->only(['index', 'show', 'store']);
    });
});
