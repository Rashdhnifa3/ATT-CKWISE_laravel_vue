<?php

namespace App\Services;

use App\Exceptions\D3fendException;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Reads ATT&CK ↔ D3FEND mappings from the official MITRE D3FEND API (d3fend.mitre.org).
 *
 * - technique(): live mapping for one ATT&CK technique, cached on disk for `d3fend.technique_ttl`.
 * - sync(): builds the full mapping in the `attackwise-d3fend-v1` format the frontend loads.
 *   The rules match the earlier spreadsheet import, so the frontend sees the same shape.
 *
 * Upstream endpoints used (all JSON, served as static files by MITRE):
 *   /api/version.json                              D3FEND release information
 *   /api/offensive-technique/all.json              every ATT&CK technique D3FEND knows about
 *   /api/offensive-technique/attack/{ID}.json      inferred defenses for one ATT&CK technique
 *   /ontologies/d3fend.json                        the ontology, used for defense definitions
 */
final class D3fendService
{
    public const FORMAT = 'attackwise-d3fend-v1';

    public const MAPPING_TYPE = 'D3FEND inferred mapping';

    public const NOTE = 'D3FEND inferred mappings based on shared digital artifacts. A mapping is not a verified mitigation or evidence of effectiveness.';

    public const ATTACK_ID = '/^T\d{4}(\.\d{3})?$/';

    private const ONTOLOGY_ID = '/^[A-Za-z][A-Za-z0-9-]*$/';

    private const TACTICS = ['Model', 'Harden', 'Detect', 'Isolate', 'Deceive', 'Evict', 'Restore'];

    private const MAPPING_FILE = 'd3fend/attack-d3fend.json';

    private const REPORT_FILE = 'd3fend/sync-report.json';

    private const VERSION_FILE = 'd3fend/version.json';

    public function disk(): Filesystem
    {
        return Storage::disk(config('d3fend.disk'));
    }

    /**
     * Returns the stored mapping path, relative to the disk root.
     *
     * @throws D3fendException when no sync has completed yet
     */
    public function mappingPath(): string
    {
        if (! $this->disk()->exists(self::MAPPING_FILE)) {
            throw D3fendException::notSynced();
        }

        return self::MAPPING_FILE;
    }

    /** Summary of the last successful sync, or null if none has run. */
    public function lastSync(): ?array
    {
        $disk = $this->disk();
        if (! $disk->exists(self::REPORT_FILE) || ! $disk->exists(self::MAPPING_FILE)) {
            return null;
        }
        $report = json_decode($disk->get(self::REPORT_FILE), true);

        return is_array($report) ? $report : null;
    }

    /** Current upstream D3FEND release, cached for `d3fend.version_ttl`. */
    public function upstreamVersion(): array
    {
        $disk = $this->disk();
        $fresh = $disk->exists(self::VERSION_FILE)
            && $disk->lastModified(self::VERSION_FILE) > time() - (int) config('d3fend.version_ttl');

        if (! $fresh) {
            try {
                $version = $this->fetchJson('/api/version.json');
                $disk->put(self::VERSION_FILE, json_encode($version));

                return $version;
            } catch (D3fendException $e) {
                if (! $disk->exists(self::VERSION_FILE)) {
                    throw $e;
                }
            }
        }

        return json_decode($disk->get(self::VERSION_FILE), true);
    }

    /**
     * Live mapping for one ATT&CK technique, in a readable shape.
     *
     * @throws D3fendException
     */
    public function technique(string $attackId): array
    {
        if (! preg_match(self::ATTACK_ID, $attackId)) {
            throw D3fendException::techniqueNotFound($attackId);
        }

        $json = $this->cachedTechniqueResponse($attackId);
        $acc = $this->newAccumulator();
        $this->accumulate($acc, $this->rows($json));

        $attack = $acc['attacks'][$attackId] ?? null;
        $relations = [];
        foreach ($this->buildMappings($acc['relations'])[$attackId] ?? [] as $entry) {
            $defense = $acc['defenses'][$entry['d']];
            $relations[] = [
                'defense' => [
                    'id' => 'd3f:'.$entry['d'],
                    'ontology_id' => $entry['d'],
                    'd3fend_id' => $defense['d3fendId'],
                    'name' => $defense['name'],
                    'tactic' => $defense['tactic'],
                    'query' => $defense['query'],
                ],
                'type' => $entry['t'],
                'evidence' => array_map(fn (array $e) => [
                    'defense_relation' => $e[0],
                    'offensive_relation' => $e[1],
                    'artifact' => $e[2],
                    'attack_tactics' => $e[3],
                ], $entry['e']),
            ];
        }

        return [
            'attack_id' => $attackId,
            'name' => $attack['name'] ?? '',
            'tactics' => $attack ? $this->sortedKeys($attack['tactics']) : [],
            'relations' => $relations,
        ];
    }

    /**
     * Rebuilds the full mapping from the D3FEND API. The previous mapping is kept if anything fails.
     *
     * @param  callable(int $done, int $total): void|null  $progress
     * @return array the sync report; `skipped` is true when the version was unchanged
     *
     * @throws D3fendException
     */
    public function sync(bool $force = false, ?callable $progress = null): array
    {
        $version = $this->fetchJson('/api/version.json');
        $this->disk()->put(self::VERSION_FILE, json_encode($version));

        $last = $this->lastSync();
        if (! $force && $last !== null && ($last['d3fendVersion'] ?? null) === ($version['version'] ?? null)) {
            return ['skipped' => true] + $last;
        }

        $attackIds = $this->attackIds();
        $definitions = $this->definitions();
        $acc = $this->newAccumulator();
        $notFound = [];
        $failed = [];

        $total = count($attackIds);
        $done = 0;
        foreach (array_chunk($attackIds, max(1, (int) config('d3fend.concurrency'))) as $chunk) {
            $responses = Http::pool(fn (Pool $pool) => array_map(
                fn (string $id) => $pool->as($id)->timeout((int) config('d3fend.timeout'))->get($this->techniqueUrl($id)),
                $chunk,
            ));

            foreach ($chunk as $id) {
                $response = $responses[$id] ?? null;
                if (! $response instanceof Response || $response->serverError()) {
                    // One sequential retry for transient errors before giving up.
                    $response = $this->retry($id);
                }

                if ($response instanceof Response && $response->status() === 404) {
                    $notFound[] = $id;
                } elseif ($response instanceof Response && $response->successful() && is_array($response->json())) {
                    $this->accumulate($acc, $this->rows($response->json()));
                } else {
                    $failed[] = $id;
                }
                $done++;
            }

            if ($progress) {
                $progress($done, $total);
            }
        }

        if ($failed !== []) {
            Log::warning('D3FEND sync aborted', ['failed' => $failed]);

            throw D3fendException::upstreamUnavailable(count($failed).' technique request(s) failed; the previous mapping was kept.');
        }

        $mappings = $this->buildMappings($acc['relations']);
        ksort($acc['defenses'], SORT_STRING);
        ksort($acc['attacks'], SORT_STRING);
        $generatedAt = now()->toIso8601String();

        $document = [
            'format' => self::FORMAT,
            'source' => [
                'api' => config('d3fend.base_url'),
                'note' => self::NOTE,
                'attackVersion' => null,
                'd3fendVersion' => $version['version'] ?? null,
                'd3fendReleaseDate' => $version['release_date'] ?? null,
                'generatedAt' => $generatedAt,
            ],
            'defenses' => array_map(
                fn (array $d) => $d + ['description' => $definitions[$d['ontologyId']] ?? ''],
                $acc['defenses'],
            ),
            'attacks' => array_map(
                fn (array $a) => ['name' => $a['name'], 'tactics' => $this->sortedKeys($a['tactics'])],
                $acc['attacks'],
            ),
            'mappings' => $mappings,
        ];
        foreach ($document['defenses'] as &$defense) {
            unset($defense['ontologyId']);
        }
        unset($defense);

        $report = [
            'skipped' => false,
            'd3fendVersion' => $version['version'] ?? null,
            'd3fendReleaseDate' => $version['release_date'] ?? null,
            'generatedAt' => $generatedAt,
            'attackIdsRequested' => $total,
            'attackIdsWithoutData' => count($notFound),
            'attackIdsCovered' => count($acc['attacks']),
            'techniquesCovered' => count(array_filter(array_keys($acc['attacks']), fn ($id) => ! str_contains($id, '.'))),
            'subtechniquesCovered' => count(array_filter(array_keys($acc['attacks']), fn ($id) => str_contains($id, '.'))),
            'uniqueRelationships' => count($acc['relations']),
            'uniqueDefensesWithMappings' => count($acc['defenses']),
            'techniqueDefensePairs' => array_sum(array_map('count', $mappings)),
            'rejectedRows' => $acc['rejected'],
            'defenseConflicts' => $acc['conflicts'],
            'defensesWithoutDefinition' => array_values(array_keys(array_filter(
                $document['defenses'],
                fn (array $d) => $d['description'] === '',
            ))),
        ];

        $this->writeAtomically(self::MAPPING_FILE, json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        $this->disk()->put(self::REPORT_FILE, json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

        return $report;
    }

    /* ------------------------------------------------------------------ upstream */

    private function techniqueUrl(string $attackId): string
    {
        return config('d3fend.base_url')."/api/offensive-technique/attack/{$attackId}.json";
    }

    private function fetchJson(string $path): array
    {
        try {
            $response = Http::timeout((int) config('d3fend.timeout'))->get(config('d3fend.base_url').$path);
        } catch (Throwable $e) {
            Log::warning('D3FEND request errored', ['path' => $path, 'error' => $e->getMessage()]);

            throw D3fendException::upstreamUnavailable();
        }

        $json = $response->successful() ? $response->json() : null;
        if (! is_array($json)) {
            Log::warning('D3FEND request failed', ['path' => $path, 'status' => $response->status()]);

            throw D3fendException::upstreamUnavailable();
        }

        return $json;
    }

    private function retry(string $attackId): ?Response
    {
        try {
            return Http::timeout((int) config('d3fend.timeout'))->get($this->techniqueUrl($attackId));
        } catch (Throwable) {
            return null;
        }
    }

    private function cachedTechniqueResponse(string $attackId): array
    {
        $disk = $this->disk();
        $file = "d3fend/attack/{$attackId}.json";
        $fresh = $disk->exists($file)
            && $disk->lastModified($file) > time() - (int) config('d3fend.technique_ttl');

        if ($fresh) {
            return json_decode($disk->get($file), true);
        }

        try {
            $response = Http::timeout((int) config('d3fend.timeout'))->get($this->techniqueUrl($attackId));
        } catch (Throwable $e) {
            Log::warning('D3FEND technique request errored', ['id' => $attackId, 'error' => $e->getMessage()]);
            $response = null;
        }

        if ($response?->status() === 404) {
            throw D3fendException::techniqueNotFound($attackId);
        }

        if ($response?->successful() && is_array($response->json())) {
            $disk->put($file, $response->body());

            return $response->json();
        }

        // Serve the stale copy when upstream is down.
        if ($disk->exists($file)) {
            return json_decode($disk->get($file), true);
        }

        throw D3fendException::upstreamUnavailable();
    }

    /** @return list<string> sorted unique ATT&CK IDs known to D3FEND */
    private function attackIds(): array
    {
        $graph = $this->fetchJson('/api/offensive-technique/all.json')['@graph'] ?? [];
        $ids = [];
        foreach ($graph as $node) {
            $id = $node['d3f:attack-id'] ?? null;
            if (is_string($id) && preg_match(self::ATTACK_ID, $id)) {
                $ids[$id] = true;
            }
        }
        $ids = array_keys($ids);
        sort($ids, SORT_STRING);

        return $ids;
    }

    /** @return array<string, string> ontology ID => official d3f:definition */
    private function definitions(): array
    {
        $graph = $this->fetchJson('/ontologies/d3fend.json')['@graph'] ?? [];
        $definitions = [];
        foreach ($graph as $node) {
            $id = $node['@id'] ?? null;
            $definition = $node['d3f:definition'] ?? null;
            if (is_array($definition)) {
                $definition = $definition['@value'] ?? ($definition[0]['@value'] ?? ($definition[0] ?? null));
            }
            if (is_string($id) && str_starts_with($id, 'd3f:') && is_string($definition)) {
                $definitions[substr($id, 4)] = $definition;
            }
        }

        return $definitions;
    }

    /* --------------------------------------------------------------- conversion */

    /**
     * Flattens a SPARQL result from /api/offensive-technique/attack/{ID}.json into rows.
     * Rows without a defensive technique (offensive-only artifact rows) are dropped.
     */
    private function rows(array $json): array
    {
        $value = fn (array $b, string $k): string => is_string($b[$k]['value'] ?? null) ? trim($b[$k]['value']) : '';
        $fragment = fn (string $iri): string => str_contains($iri, '#') ? substr($iri, strrpos($iri, '#') + 1) : $iri;

        $rows = [];
        foreach ($json['off_to_def']['results']['bindings'] ?? [] as $b) {
            if (! is_array($b) || $value($b, 'def_tech') === '') {
                continue;
            }
            $rows[] = [
                'attackId' => $value($b, 'off_tech_id'),
                'attackName' => $value($b, 'off_tech_label'),
                'attackTactic' => $value($b, 'off_tactic_label'),
                'defenseId' => $fragment($value($b, 'def_tech')),
                'd3fendId' => $value($b, 'def_tech_id'),
                'defenseName' => $value($b, 'def_tech_label'),
                'defenseTactic' => $value($b, 'def_tactic_label'),
                'defenseQuery' => $value($b, 'def_tech_parent_label'),
                'evidence' => [
                    $value($b, 'def_artifact_rel_label'),
                    $value($b, 'off_artifact_rel_label'),
                    $value($b, 'off_artifact_label'),
                ],
            ];
        }

        return $rows;
    }

    private function newAccumulator(): array
    {
        return ['defenses' => [], 'attacks' => [], 'relations' => [], 'rejected' => 0, 'conflicts' => 0];
    }

    /** Same validation and de-duplication rules as scripts/import-d3fend.mjs. */
    private function accumulate(array &$acc, array $rows): void
    {
        foreach ($rows as $row) {
            $attackId = $row['attackId'];
            $defenseId = $row['defenseId'];
            $tactic = $row['defenseTactic'];

            if (! preg_match(self::ATTACK_ID, $attackId)
                || ! preg_match(self::ONTOLOGY_ID, $defenseId)
                || ($tactic !== '' && ! in_array($tactic, self::TACTICS, true))) {
                $acc['rejected']++;

                continue;
            }

            $defense = [
                'ontologyId' => $defenseId,
                'd3fendId' => $row['d3fendId'],
                'name' => $row['defenseName'] !== '' ? $row['defenseName'] : $defenseId,
                'tactic' => $tactic,
                'query' => $row['defenseQuery'],
            ];
            $known = $acc['defenses'][$defenseId] ?? null;
            if ($known === null) {
                $acc['defenses'][$defenseId] = $defense;
            } elseif ($known['name'] !== $defense['name'] || $known['tactic'] !== $defense['tactic'] || $known['query'] !== $defense['query']) {
                $acc['conflicts']++;
            }

            $acc['attacks'][$attackId] ??= ['name' => $row['attackName'], 'tactics' => []];
            if ($row['attackTactic'] !== '') {
                $acc['attacks'][$attackId]['tactics'][$row['attackTactic']] = true;
            }

            // A relationship is identified by technique, defense, artifact evidence and type.
            // The ATT&CK tactic only records where the technique appears, so it is merged.
            $key = implode("\x01", [$attackId, $defenseId, ...$row['evidence'], self::MAPPING_TYPE]);
            $acc['relations'][$key] ??= [
                'attackId' => $attackId,
                'defenseId' => $defenseId,
                'evidence' => $row['evidence'],
                'type' => self::MAPPING_TYPE,
                'tactics' => [],
            ];
            if ($row['attackTactic'] !== '') {
                $acc['relations'][$key]['tactics'][$row['attackTactic']] = true;
            }
        }
    }

    /** @return array<string, list<array{d: string, t: string, e: list<array>}>> */
    private function buildMappings(array $relations): array
    {
        $sorted = array_values($relations);
        usort($sorted, fn (array $a, array $b) => strcmp($a['attackId'], $b['attackId'])
            ?: strcmp($a['defenseId'], $b['defenseId'])
            ?: strcmp(implode(',', $a['evidence']), implode(',', $b['evidence'])));

        $mappings = [];
        foreach ($sorted as $r) {
            $list = &$mappings[$r['attackId']];
            $list ??= [];
            $index = null;
            foreach ($list as $i => $entry) {
                if ($entry['d'] === $r['defenseId'] && $entry['t'] === $r['type']) {
                    $index = $i;
                    break;
                }
            }
            if ($index === null) {
                $list[] = ['d' => $r['defenseId'], 't' => $r['type'], 'e' => []];
                $index = array_key_last($list);
            }
            $list[$index]['e'][] = [...$r['evidence'], $this->sortedKeys($r['tactics'])];
            unset($list);
        }

        return $mappings;
    }

    private function sortedKeys(array $set): array
    {
        $keys = array_map('strval', array_keys($set));
        sort($keys, SORT_STRING);

        return $keys;
    }

    private function writeAtomically(string $file, string $contents): void
    {
        $disk = $this->disk();
        $tmp = $file.'.part';
        $disk->put($tmp, $contents);
        $disk->delete($file);
        $disk->move($tmp, $file);
    }
}
