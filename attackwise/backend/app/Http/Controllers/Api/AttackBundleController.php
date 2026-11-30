<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AttackDataService;
use Symfony\Component\HttpFoundation\Response;

final class AttackBundleController extends Controller
{
    public function __invoke(string $domain, string $version, AttackDataService $attack): Response
    {
        $path = $attack->bundlePath($domain, $version);

        return $attack->disk()->response($path, null, [
            'Content-Type' => 'application/json',
            'Cache-Control' => 'public, max-age=86400',
        ]);
    }
}
