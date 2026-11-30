<?php

namespace App\Services;

use App\Exceptions\AttackDataException;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Serves the official MITRE ATT&CK collection index and STIX bundles.
 *
 * Upstream data is cached on disk. Bundles are versioned and immutable, so once
 * stored they are never re-downloaded. The index is refreshed after `attack.index_ttl`
 * seconds. If upstream is unreachable, the last cached copy is served instead.
 */
final class AttackDataService
{
    private const INDEX_FILE = 'index.json';

    public function index(): array
    {
        $raw = $this->indexBody();
        $data = json_decode($raw, true);

        if (! is_array($data) || ! isset($data['collections']) || ! is_array($data['collections'])) {
            throw AttackDataException::upstreamUnavailable();
        }

        return $data;
    }

    /**
     * Returns the cached bundle path (relative to the disk root) for a domain and version.
     *
     * @throws AttackDataException
     */
    public function bundlePath(string $domain, string $version): string
    {
        $url = $this->bundleUrl($this->index(), $domain, $version);
        $file = "bundles/{$domain}/{$version}.json";
        $disk = $this->disk();

        if ($disk->exists($file) && $disk->size($file) > 0) {
            return $file;
        }

        $this->downloadTo($url, $file);

        return $file;
    }

    public function disk(): Filesystem
    {
        return Storage::disk(config('attack.disk'));
    }

    /**
     * Maps a domain slug (e.g. "enterprise-attack") and version to its upstream URL.
     * The slug rule matches the frontend's getDomainIdentifier(): spaces become dashes,
     * "&" becomes "a", and the result is lowercase.
     */
    public function bundleUrl(array $index, string $domain, string $version): string
    {
        $collection = collect($index['collections'])->first(
            fn ($c) => is_array($c) && $this->slug($c['name'] ?? '') === $domain,
        );

        if ($collection === null) {
            throw AttackDataException::domainNotFound($domain);
        }

        $entry = collect($collection['versions'] ?? [])->first(
            fn ($v) => is_array($v) && ($v['version'] ?? null) === $version && is_string($v['url'] ?? null),
        );

        if ($entry === null) {
            throw AttackDataException::versionNotFound($domain, $version);
        }

        return $entry['url'];
    }

    public function slug(string $name): string
    {
        return strtolower(str_replace('&', 'a', str_replace(' ', '-', $name)));
    }

    private function indexBody(): string
    {
        $disk = $this->disk();
        $fresh = $disk->exists(self::INDEX_FILE)
            && $disk->lastModified(self::INDEX_FILE) > time() - (int) config('attack.index_ttl');

        if ($fresh) {
            return $disk->get(self::INDEX_FILE);
        }

        try {
            $response = Http::timeout((int) config('attack.timeout'))->get(config('attack.index_url'));
            if ($response->successful()) {
                $disk->put(self::INDEX_FILE, $response->body());

                return $response->body();
            }
            Log::warning('ATT&CK index request failed', ['status' => $response->status()]);
        } catch (Throwable $e) {
            Log::warning('ATT&CK index request errored', ['error' => $e->getMessage()]);
        }

        // Serve the stale copy when upstream is down.
        if ($disk->exists(self::INDEX_FILE)) {
            return $disk->get(self::INDEX_FILE);
        }

        throw AttackDataException::upstreamUnavailable();
    }

    private function downloadTo(string $url, string $file): void
    {
        $disk = $this->disk();
        $tmp = $file.'.part';

        // Streams straight to disk so large bundles never sit fully in memory.
        // Requires a local disk, which the default `attack` disk is.
        $disk->makeDirectory(dirname($file));

        try {
            $response = Http::timeout((int) config('attack.timeout'))
                ->withOptions(['sink' => $disk->path($tmp)])
                ->get($url);

            if (! $response->successful()) {
                $disk->delete($tmp);
                Log::warning('ATT&CK bundle request failed', ['url' => $url, 'status' => $response->status()]);
                throw AttackDataException::upstreamUnavailable();
            }

            if ($disk->size($tmp) === 0) {
                $disk->delete($tmp);
                throw AttackDataException::upstreamUnavailable();
            }

            $disk->move($tmp, $file);
        } catch (AttackDataException $e) {
            throw $e;
        } catch (Throwable $e) {
            Log::warning('ATT&CK bundle download errored', ['url' => $url, 'error' => $e->getMessage()]);
            $disk->delete($tmp);
            throw AttackDataException::upstreamUnavailable();
        }
    }
}
