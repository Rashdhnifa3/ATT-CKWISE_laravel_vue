<?php

namespace App\Exceptions;

final class D3fendException extends ApiException
{
    public static function techniqueNotFound(string $attackId): self
    {
        return new self('technique_not_found', "D3FEND has no data for ATT&CK technique [{$attackId}].", 404);
    }

    public static function notSynced(): self
    {
        return new self('d3fend_not_synced', 'The D3FEND mapping has not been synced yet. Run `php artisan d3fend:sync`.', 503);
    }

    public static function upstreamUnavailable(string $detail = ''): self
    {
        $message = 'The D3FEND data source is unavailable and no cached copy exists.';

        return new self('upstream_unavailable', $detail === '' ? $message : "{$message} {$detail}", 502);
    }
}
