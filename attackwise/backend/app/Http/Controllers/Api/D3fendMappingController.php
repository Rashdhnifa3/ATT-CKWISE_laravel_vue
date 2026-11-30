<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\D3fendService;
use Symfony\Component\HttpFoundation\Response;

/** The full ATT&CK ↔ D3FEND mapping in the attackwise-d3fend-v1 format the frontend loads. */
final class D3fendMappingController extends Controller
{
    public function __invoke(D3fendService $d3fend): Response
    {
        return $d3fend->disk()->response($d3fend->mappingPath(), null, [
            'Content-Type' => 'application/json',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }
}
