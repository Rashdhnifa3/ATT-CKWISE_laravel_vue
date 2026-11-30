<?php

use App\Http\Controllers\Api\AttackBundleController;
use App\Http\Controllers\Api\AttackIndexController;
use App\Http\Controllers\Api\D3fendMappingController;
use App\Http\Controllers\Api\D3fendTechniqueController;
use App\Http\Controllers\Api\D3fendVersionController;
use App\Http\Controllers\Api\HealthController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->middleware('throttle:120,1')->group(function (): void {
    Route::get('health', HealthController::class);

    Route::get('attack/index', AttackIndexController::class);

    Route::get('attack/bundles/{domain}/{version}', AttackBundleController::class)
        ->where(['domain' => '[a-z0-9-]+', 'version' => '[0-9]+(\.[0-9]+)*']);

    Route::get('d3fend/version', D3fendVersionController::class);

    Route::get('d3fend/mapping', D3fendMappingController::class);

    Route::get('d3fend/attack/{attackId}', D3fendTechniqueController::class)
        ->where('attackId', 'T[0-9]{4}(\.[0-9]{3})?');
});
