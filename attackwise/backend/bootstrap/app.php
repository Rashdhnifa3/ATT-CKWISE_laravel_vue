<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use App\Exceptions\ApiException;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Exceptions\ThrottleRequestsException;
use Symfony\Component\HttpKernel\Exception\HttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function (): void {
            Route::group([], base_path('routes/frontend.php'));
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        //
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Every API error uses the same shape: {"error": {"code", "message"}}.
        $apiError = function (Request $request, string $code, string $message, int $status, array $headers = []): ?JsonResponse {
            if (! $request->is('api/*')) {
                return null;
            }

            return response()->json(['error' => ['code' => $code, 'message' => $message]], $status, $headers);
        };

        $exceptions->render(function (ApiException $e, Request $request) use ($apiError) {
            return $apiError($request, $e->errorCode, $e->getMessage(), $e->status);
        });

        $exceptions->render(function (ThrottleRequestsException $e, Request $request) use ($apiError) {
            return $apiError($request, 'rate_limited', 'Too many requests. Try again later.', 429, $e->getHeaders());
        });

        $exceptions->render(function (HttpException $e, Request $request) use ($apiError) {
            return match ($e->getStatusCode()) {
                404 => $apiError($request, 'not_found', 'Endpoint not found.', 404),
                405 => $apiError($request, 'method_not_allowed', $e->getMessage(), 405, $e->getHeaders()),
                default => $apiError($request, 'http_error', $e->getMessage(), $e->getStatusCode(), $e->getHeaders()),
            };
        });
    })->create();
