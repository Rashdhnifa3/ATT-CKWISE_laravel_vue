<?php

namespace App\Http\Controllers;

use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Mime\MimeTypes;

/**
 * Serves the built Angular frontend so it shares an origin with the API.
 * Files outside the build directory and dotfiles are never served.
 */
final class FrontendController extends Controller
{
    public function __invoke(string $path = ''): Response
    {
        $root = realpath((string) config('frontend.dist_path'));
        if ($root === false || ! is_file($root.DIRECTORY_SEPARATOR.'index.html')) {
            return response('The frontend has not been built. Run `npm run build` in attackwise/frontend.', 503, [
                'Content-Type' => 'text/plain; charset=UTF-8',
            ]);
        }

        $file = $this->resolve($root, $path);
        if ($file === null) {
            // Missing files are 404s; extensionless paths fall back to the app shell.
            abort_if(pathinfo($path, PATHINFO_EXTENSION) !== '', 404);
            $file = $root.DIRECTORY_SEPARATOR.'index.html';
        }

        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $type = MimeTypes::getDefault()->getMimeTypes($ext)[0] ?? 'application/octet-stream';
        if (in_array($ext, ['html', 'json', 'txt', 'css', 'js', 'svg'], true)) {
            $type .= '; charset=UTF-8';
        }

        // Build assets under _nuxt/ have content hashes in their names and never change;
        // index.html and everything else must always be revalidated.
        $hashed = str_starts_with(str_replace('\\', '/', substr($file, strlen($root) + 1)), '_nuxt/');

        return response()->file($file, [
            'Content-Type' => $type,
            'Cache-Control' => $hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function resolve(string $root, string $path): ?string
    {
        if ($path === '' || preg_match('#(^|/)\.#', $path)) {
            return null;
        }

        $file = realpath($root.DIRECTORY_SEPARATOR.$path);

        return $file !== false && is_file($file) && str_starts_with($file, $root.DIRECTORY_SEPARATOR) ? $file : null;
    }
}
