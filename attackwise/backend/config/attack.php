<?php

return [

    /*
    | Official MITRE ATT&CK collection index. Only URLs listed in this index
    | are ever fetched, so the API can not be used as an open proxy.
    */
    'index_url' => env('ATTACK_INDEX_URL', 'https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/index.json'),

    /* Seconds before the collection index is re-fetched from upstream. */
    'index_ttl' => (int) env('ATTACK_INDEX_TTL', 3600),

    /* Seconds allowed for each upstream HTTP request. Bundles are large. */
    'timeout' => (int) env('ATTACK_HTTP_TIMEOUT', 120),

    /* Disk (see config/filesystems.php) where the index and bundles are cached. */
    'disk' => env('ATTACK_CACHE_DISK', 'attack'),

];
