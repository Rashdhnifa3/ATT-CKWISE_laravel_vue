<?php

return [

    /*
    | Directory holding the production build of the Nuxt frontend (attackwise/frontend).
    | Build it with `npm run build` in attackwise/frontend.
    | Serving the frontend from Laravel keeps it on the same origin as /api.
    */
    'dist_path' => env('FRONTEND_DIST_PATH', base_path('../frontend/.output/public')),

];
