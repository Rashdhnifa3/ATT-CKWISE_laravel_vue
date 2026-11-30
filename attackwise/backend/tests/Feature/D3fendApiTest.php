<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class D3fendApiTest extends TestCase
{
    private const BASE = 'https://d3fend.test';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'd3fend.base_url' => self::BASE,
            'd3fend.disk' => 'attack',
            'd3fend.concurrency' => 2,
        ]);

        Storage::fake('attack');
    }

    private function binding(array $values): array
    {
        return array_map(fn ($v) => ['type' => 'literal', 'value' => $v], $values);
    }

    /** One SPARQL row as D3FEND returns it from /api/offensive-technique/attack/{ID}.json. */
    private function row(string $attackId, string $attackName, string $attackTactic, string $defense, string $label, string $d3fendId, string $tactic, string $parent, string $defRel, string $offRel, string $artifact): array
    {
        return $this->binding([
            'off_tech_id' => $attackId,
            'off_tech_label' => $attackName,
            'off_tactic_label' => $attackTactic,
            'def_tech' => "http://d3fend.mitre.org/ontologies/d3fend.owl#{$defense}",
            'def_tech_label' => $label,
            'def_tech_id' => $d3fendId,
            'def_tactic_label' => $tactic,
            'def_tech_parent_label' => $parent,
            'def_artifact_rel_label' => $defRel,
            'off_artifact_rel_label' => $offRel,
            'off_artifact_label' => $artifact,
        ]);
    }

    private function techniqueResponse(array $rows): array
    {
        return ['off_to_def' => ['head' => ['vars' => []], 'results' => ['bindings' => $rows]]];
    }

    private function fakeD3fend(string $version = '1.6.0'): void
    {
        $phishing = $this->techniqueResponse([
            $this->row('T1566', 'Phishing', 'Initial Access', 'NetworkTrafficFiltering', 'Network Traffic Filtering', 'D3-NTF', 'Isolate', 'Network Isolation', 'filters', 'produces', 'Inbound Internet Mail Traffic'),
            // Same evidence under a second ATT&CK tactic: must merge into one relation.
            $this->row('T1566', 'Phishing', 'Execution', 'NetworkTrafficFiltering', 'Network Traffic Filtering', 'D3-NTF', 'Isolate', 'Network Isolation', 'filters', 'produces', 'Inbound Internet Mail Traffic'),
            $this->row('T1566', 'Phishing', 'Initial Access', 'FileAnalysis', 'File Analysis', 'D3-FA', 'Detect', 'File Analysis', 'analyzes', 'produces', 'File'),
            // Unknown D3FEND tactic: rejected, as in the import script.
            $this->row('T1566', 'Phishing', 'Initial Access', 'Weird', 'Weird', 'D3-W', 'Imagine', 'Weird', 'x', 'y', 'z'),
            // Offensive-only row without a defense: dropped.
            ['off_tech_id' => ['type' => 'literal', 'value' => 'T1566'], 'off_artifact_label' => ['type' => 'literal', 'value' => 'Email']],
        ]);

        Http::fake([
            self::BASE.'/api/version.json' => Http::response(['version' => $version, 'release_date' => '2026-08-31T00:12:00Z']),
            self::BASE.'/api/offensive-technique/all.json' => Http::response(['@graph' => [
                ['@id' => 'd3f:T1566', 'd3f:attack-id' => 'T1566'],
                ['@id' => 'd3f:T1999', 'd3f:attack-id' => 'T1999'],
                ['@id' => 'd3f:bad', 'd3f:attack-id' => 'not-an-id'],
            ]]),
            self::BASE.'/ontologies/d3fend.json' => Http::response(['@graph' => [
                ['@id' => 'd3f:NetworkTrafficFiltering', 'd3f:definition' => 'Restricting network traffic originating from any location.'],
                ['@id' => 'd3f:FileAnalysis', 'd3f:definition' => 'File Analysis is an analytic process.'],
            ]]),
            self::BASE.'/api/offensive-technique/attack/T1566.json' => Http::response($phishing),
            self::BASE.'/api/offensive-technique/attack/T1999.json' => Http::response('Not Found', 404),
        ]);
    }

    public function test_mapping_returns_503_before_first_sync(): void
    {
        $this->getJson('/api/v1/d3fend/mapping')
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'd3fend_not_synced');
    }

    public function test_sync_builds_mapping_in_frontend_format(): void
    {
        $this->fakeD3fend();

        $this->artisan('d3fend:sync')->assertSuccessful();

        $response = $this->get('/api/v1/d3fend/mapping')->assertOk()->assertHeader('Content-Type', 'application/json');
        $doc = json_decode($response->streamedContent(), true);

        $this->assertSame('attackwise-d3fend-v1', $doc['format']);
        $this->assertSame('1.6.0', $doc['source']['d3fendVersion']);
        $this->assertSame(['FileAnalysis', 'NetworkTrafficFiltering'], array_keys($doc['defenses']));
        $this->assertSame([
            'd3fendId' => 'D3-NTF',
            'name' => 'Network Traffic Filtering',
            'tactic' => 'Isolate',
            'query' => 'Network Isolation',
            'description' => 'Restricting network traffic originating from any location.',
        ], $doc['defenses']['NetworkTrafficFiltering']);
        $this->assertSame(['name' => 'Phishing', 'tactics' => ['Execution', 'Initial Access']], $doc['attacks']['T1566']);

        $this->assertSame([
            ['d' => 'FileAnalysis', 't' => 'D3FEND inferred mapping', 'e' => [['analyzes', 'produces', 'File', ['Initial Access']]]],
            ['d' => 'NetworkTrafficFiltering', 't' => 'D3FEND inferred mapping', 'e' => [['filters', 'produces', 'Inbound Internet Mail Traffic', ['Execution', 'Initial Access']]]],
        ], $doc['mappings']['T1566']);
        $this->assertArrayNotHasKey('T1999', $doc['mappings']);
    }

    public function test_sync_report_counts_rejections_and_missing_techniques(): void
    {
        $this->fakeD3fend();
        $this->artisan('d3fend:sync')->assertSuccessful();

        $report = json_decode(Storage::disk('attack')->get('d3fend/sync-report.json'), true);
        $this->assertSame(2, $report['attackIdsRequested']);
        $this->assertSame(1, $report['attackIdsWithoutData']);
        $this->assertSame(1, $report['rejectedRows']);
        $this->assertSame(2, $report['uniqueRelationships']);
        $this->assertSame([], $report['defensesWithoutDefinition']);
    }

    public function test_sync_is_skipped_when_version_is_unchanged_and_forced_rebuild_works(): void
    {
        $this->fakeD3fend();
        $this->artisan('d3fend:sync')->assertSuccessful();

        $this->artisan('d3fend:sync')->expectsOutputToContain('already synced')->assertSuccessful();
        $this->artisan('d3fend:sync --force')->doesntExpectOutputToContain('already synced')->assertSuccessful();
    }

    public function test_failed_sync_keeps_previous_mapping(): void
    {
        $this->fakeD3fend();
        $this->artisan('d3fend:sync')->assertSuccessful();
        $before = Storage::disk('attack')->get('d3fend/attack-d3fend.json');

        // A fresh client: further Http::fake() calls would only append to the earlier stubs.
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::fake([
            self::BASE.'/api/version.json' => Http::response(['version' => '1.7.0']),
            self::BASE.'/api/offensive-technique/all.json' => Http::response(['@graph' => [['d3f:attack-id' => 'T1566']]]),
            self::BASE.'/ontologies/d3fend.json' => Http::response(['@graph' => []]),
            self::BASE.'/api/offensive-technique/attack/*' => Http::response('down', 503),
        ]);

        $this->artisan('d3fend:sync --force')->assertFailed();
        $this->assertSame($before, Storage::disk('attack')->get('d3fend/attack-d3fend.json'));
    }

    public function test_technique_endpoint_returns_live_readable_relations(): void
    {
        $this->fakeD3fend();

        $this->getJson('/api/v1/d3fend/attack/T1566')
            ->assertOk()
            ->assertJsonPath('data.attack_id', 'T1566')
            ->assertJsonPath('data.name', 'Phishing')
            ->assertJsonPath('data.tactics', ['Execution', 'Initial Access'])
            ->assertJsonCount(2, 'data.relations')
            ->assertJsonPath('data.relations.1.defense.id', 'd3f:NetworkTrafficFiltering')
            ->assertJsonPath('data.relations.1.defense.d3fend_id', 'D3-NTF')
            ->assertJsonPath('data.relations.1.evidence.0.artifact', 'Inbound Internet Mail Traffic')
            ->assertJsonPath('data.relations.1.evidence.0.attack_tactics', ['Execution', 'Initial Access']);
    }

    public function test_technique_endpoint_is_cached(): void
    {
        $this->fakeD3fend();

        $this->getJson('/api/v1/d3fend/attack/T1566')->assertOk();
        $this->getJson('/api/v1/d3fend/attack/T1566')->assertOk();

        Http::assertSentCount(1);
    }

    public function test_unknown_technique_returns_404(): void
    {
        $this->fakeD3fend();

        $this->getJson('/api/v1/d3fend/attack/T1999')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'technique_not_found');
    }

    public function test_malformed_technique_id_does_not_match_route(): void
    {
        $this->getJson('/api/v1/d3fend/attack/..%2Fetc')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'not_found');
    }

    public function test_technique_returns_502_when_upstream_down_and_nothing_cached(): void
    {
        Http::fake([self::BASE.'/*' => Http::response('down', 503)]);

        $this->getJson('/api/v1/d3fend/attack/T1566')
            ->assertStatus(502)
            ->assertJsonPath('error.code', 'upstream_unavailable');
    }

    public function test_version_endpoint_reports_upstream_and_synced(): void
    {
        $this->fakeD3fend();

        $this->getJson('/api/v1/d3fend/version')
            ->assertOk()
            ->assertJsonPath('data.upstream.version', '1.6.0')
            ->assertJsonPath('data.synced', null);

        $this->artisan('d3fend:sync')->assertSuccessful();

        $this->getJson('/api/v1/d3fend/version')
            ->assertJsonPath('data.synced.d3fend_version', '1.6.0')
            ->assertJsonPath('data.synced.unique_relationships', 2);
    }
}
