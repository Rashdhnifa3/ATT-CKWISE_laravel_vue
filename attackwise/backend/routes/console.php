<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Rebuild the D3FEND mapping once a day. It is skipped when the D3FEND version is unchanged.
// Production needs the scheduler running: `* * * * * php artisan schedule:run`.
\Illuminate\Support\Facades\Schedule::command('d3fend:sync')->dailyAt('03:00')->withoutOverlapping();
