<?php

namespace App\Exceptions;

final class AttackDataException extends ApiException
{
    public static function domainNotFound(string $domain): self
    {
        return new self('domain_not_found', "Unknown ATT&CK domain [{$domain}].", 404);
    }

    public static function versionNotFound(string $domain, string $version): self
    {
        return new self('version_not_found', "ATT&CK version [{$version}] is not available for domain [{$domain}].", 404);
    }

    public static function upstreamUnavailable(): self
    {
        return new self('upstream_unavailable', 'The ATT&CK data source is unavailable and no cached copy exists.', 502);
    }
}
