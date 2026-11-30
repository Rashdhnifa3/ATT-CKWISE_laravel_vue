<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\File;
use Tests\TestCase;

class FrontendTest extends TestCase
{
    private string $dist;

    protected function setUp(): void
    {
        parent::setUp();

        $this->dist = storage_path('framework/testing/frontend-dist');
        File::deleteDirectory($this->dist);
        File::ensureDirectoryExists($this->dist.'/assets');
        File::ensureDirectoryExists($this->dist.'/_nuxt');
        File::put($this->dist.'/index.html', '<!doctype html><title>ATT&CKWISE</title>');
        File::put($this->dist.'/_nuxt/entry.Bx3k9Lq2.js', 'console.log("app")');
        File::put($this->dist.'/d3fend.json', '{}');
        File::put($this->dist.'/.env', 'SECRET=1');

        config(['frontend.dist_path' => $this->dist]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dist);
        parent::tearDown();
    }

    public function test_root_serves_index_html_without_caching(): void
    {
        $response = $this->get('/')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/html; charset=UTF-8');
        $this->assertStringContainsString('no-cache', $response->headers->get('Cache-Control'));

        $this->assertStringContainsString('ATT&CKWISE', file_get_contents($this->get('/')->baseResponse->getFile()->getPathname()));
    }

    public function test_hashed_bundle_is_served_as_javascript_and_cached_long(): void
    {
        $response = $this->get('/_nuxt/entry.Bx3k9Lq2.js')->assertOk();

        $this->assertStringStartsWith('text/javascript', $response->headers->get('Content-Type'));
        $this->assertStringContainsString('immutable', $response->headers->get('Cache-Control'));
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    public function test_non_build_files_are_served_with_their_type_and_revalidated(): void
    {
        $response = $this->get('/d3fend.json')->assertOk();

        $this->assertStringStartsWith('application/json', $response->headers->get('Content-Type'));
        $this->assertStringContainsString('no-cache', $response->headers->get('Cache-Control'));
    }

    public function test_extensionless_paths_fall_back_to_the_app_shell(): void
    {
        $response = $this->get('/plans/123')->assertOk();

        $this->assertSame(realpath($this->dist.'/index.html'), $response->baseResponse->getFile()->getRealPath());
    }

    public function test_missing_file_is_404(): void
    {
        $this->get('/missing-file.js')->assertNotFound();
    }

    public function test_dotfiles_and_path_traversal_are_never_served(): void
    {
        $this->get('/.env')->assertNotFound();
        $this->get('/..%2F..%2Fcomposer.json')->assertNotFound();
        $this->get('/_nuxt/../../../../composer.json')->assertNotFound();
    }

    public function test_api_routes_are_not_shadowed_by_the_frontend(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertExactJson(['data' => ['status' => 'ok']]);
        $this->getJson('/api/v1/not-a-route')->assertNotFound()->assertJsonPath('error.code', 'not_found');
        $this->get('/up')->assertOk();
    }

    public function test_503_with_instructions_when_frontend_not_built(): void
    {
        config(['frontend.dist_path' => $this->dist.'/does-not-exist']);

        $this->get('/')->assertStatus(503)->assertSee('npm run build');
    }
}
