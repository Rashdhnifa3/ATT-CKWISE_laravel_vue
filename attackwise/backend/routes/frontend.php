<?php

use App\Http\Controllers\FrontendController;
use Illuminate\Support\Facades\Route;

// The Angular app for every path except the API and the /up health check.
// Registered without the `web` group: the frontend needs no session, cookies or CSRF.
Route::get('/{path?}', FrontendController::class)
    ->where('path', '(?!api(?:/|$)|up$).*');
