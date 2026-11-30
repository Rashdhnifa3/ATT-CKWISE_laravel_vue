<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * An error the API reports to clients as {"error": {"code", "message"}} with the given HTTP status.
 */
abstract class ApiException extends RuntimeException
{
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly int $status,
    ) {
        parent::__construct($message);
    }
}
