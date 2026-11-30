<?php

return [

    /* Official MITRE D3FEND site. Only fixed API paths under this host are requested. */
    'base_url' => rtrim(env('D3FEND_BASE_URL', 'https://d3fend.mitre.org'), '/'),

    /* Seconds before a single technique's live mapping is re-fetched. */
    'technique_ttl' => (int) env('D3FEND_TECHNIQUE_TTL', 86400),

    /* Seconds before the upstream version is re-checked. */
    'version_ttl' => (int) env('D3FEND_VERSION_TTL', 3600),

    /* Seconds allowed for each upstream HTTP request. */
    'timeout' => (int) env('D3FEND_HTTP_TIMEOUT', 60),

    /* Parallel requests used by `d3fend:sync`. Kept low to be polite to the public site. */
    'concurrency' => (int) env('D3FEND_SYNC_CONCURRENCY', 8),

    /* Disk where the synced mapping and cached responses are stored. */
    'disk' => env('D3FEND_CACHE_DISK', 'attack'),

];
