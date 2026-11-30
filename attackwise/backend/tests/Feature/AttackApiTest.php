<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AttackApiTest extends TestCase
{
    private const INDEX_URL = 'https://upstream.test/index.json';

    private const BUNDLE_URL = 'https://upstream.test/enterprise-attack/enterprise-attack-20.1.json';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'attack.index_url' => self::INDEX_URL,
            'attack.index_ttl' => 3600,
            'attack.disk' => 'attack',
        ]);

        Storage::fake('attack');
    }

    private function index(): array
    {
        return [
            'name' => 'ATT&CK',
            'collections' => [
                [
                    'name' => 'Enterprise ATT&CK',
                    'versions' => [
                        ['version' => '20.1', 'url' => self::BUNDLE_URL],
                        ['version' => '20.0', 'url' => 'https://upstream.test/enterprise-attack/enterprise-attack-20.0.json'],
                    ],
                ],
                [
                    'name' => 'Mobile ATT&CK',
                    'versions' => [['version' => '18.0', 'url' => 'https://upstream.test/mobile-attack/mobile-attack-18.0.json']],
                ],
            ],
        ];
    }

    private function fakeUpstream(): void
    {
        $bundle = json_encode(['type' => 'bundle', 'id' => 'bundle--1', 'objects' => [['type' => 'attack-pattern']]]);

        Http::fake([
            self::INDEX_URL => Http::response($this->index()),
            self::BUNDLE_URL => Http::response($bundle, 200, ['Content-Type' => 'application/json']),
        ]);
    }

    public function test_index_returns_upstream_collection_index_in_data_envelope(): void
    {
        $this->fakeUpstream();

        $this->getJson('/api/v1/attack/index')
            ->assertOk()
            ->assertJsonPath('data.collections.0.name', 'Enterprise ATT&CK')
            ->assertJsonPath('data.collections.1.name', 'Mobile ATT&CK');
    }

    public function test_index_is_cached_on_disk_and_not_refetched_within_ttl(): void
    {
        $this->fakeUpstream();

        $this->getJson('/api/v1/attack/index')->assertOk();
        $this->getJson('/api/v1/attack/index')->assertOk();

        Http::assertSentCount(1);
        Storage::disk('attack')->assertExists('index.json');
    }

    public function test_index_serves_stale_copy_when_upstream_is_down(): void
    {
        Storage::disk('attack')->put('index.json', json_encode($this->index()));
        touch(Storage::disk('attack')->path('index.json'), time() - 7200);

        Http::fake([self::INDEX_URL => Http::response('boom', 500)]);

        $this->getJson('/api/v1/attack/index')
            ->assertOk()
            ->assertJsonPath('data.collections.0.name', 'Enterprise ATT&CK');
    }

    public function test_index_returns_502_json_error_when_upstream_is_down_and_nothing_is_cached(): void
    {
        Http::fake([self::INDEX_URL => Http::response('boom', 500)]);

        $this->getJson('/api/v1/attack/index')
            ->assertStatus(502)
            ->assertExactJson(['error' => [
                'code' => 'upstream_unavailable',
                'message' => 'The ATT&CK data source is unavailable and no cached copy exists.',
            ]]);
    }

    public function test_bundle_is_downloaded_once_then_served_from_disk(): void
    {
        $this->fakeUpstream();

        $response = $this->get('/api/v1/attack/bundles/enterprise-attack/20.1')
            ->assertOk()
            ->assertHeader('Content-Type', 'application/json');

        $this->assertStringContainsString('"type":"bundle"', $response->streamedContent());

        $this->get('/api/v1/attack/bundles/enterprise-attack/20.1')->assertOk();

        Storage::disk('attack')->assertExists('bundles/enterprise-attack/20.1.json');
        Http::assertSent(fn ($request) => $request->url() === self::BUNDLE_URL);
        // One index request and one bundle request in total. The second bundle GET is served from disk.
        Http::assertSentCount(2);
    }

    public function test_unknown_domain_returns_404_json_error(): void
    {
        $this->fakeUpstream();

        $this->getJson('/api/v1/attack/bundles/unknown-attack/20.1')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'domain_not_found');
    }

    public function test_unknown_version_returns_404_json_error(): void
    {
        $this->fakeUpstream();

        $this->getJson('/api/v1/attack/bundles/enterprise-attack/99.0')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'version_not_found');
    }

    public function test_malformed_version_does_not_match_route(): void
    {
        $this->fakeUpstream();

        $this->getJson('/api/v1/attack/bundles/enterprise-attack/..%2Fsecret')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'not_found');
    }

    public function test_unknown_api_route_returns_json_not_found(): void
    {
        $this->getJson('/api/v1/nope')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'not_found');
    }

    public function test_bundle_returns_502_when_download_fails(): void
    {
        Http::fake([
            self::INDEX_URL => Http::response($this->index()),
            self::BUNDLE_URL => Http::response('nope', 503),
        ]);

        $this->getJson('/api/v1/attack/bundles/enterprise-attack/20.1')
            ->assertStatus(502)
            ->assertJsonPath('error.code', 'upstream_unavailable');

        Storage::disk('attack')->assertMissing('bundles/enterprise-attack/20.1.json');
    }

    public function test_wrong_http_method_returns_405_json_error(): void
    {
        $this->postJson('/api/v1/attack/index')
            ->assertStatus(405)
            ->assertJsonPath('error.code', 'method_not_allowed');
    }

    public function test_health_still_works(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertExactJson(['data' => ['status' => 'ok']]);
    }
}
