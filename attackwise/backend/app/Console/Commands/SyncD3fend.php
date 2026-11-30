<?php

namespace App\Console\Commands;

use App\Exceptions\D3fendException;
use App\Services\D3fendService;
use Illuminate\Console\Command;

final class SyncD3fend extends Command
{
    protected $signature = 'd3fend:sync {--force : Rebuild even when the D3FEND version has not changed}';

    protected $description = 'Rebuild the ATT&CK to D3FEND mapping from the official D3FEND API';

    public function handle(D3fendService $d3fend): int
    {
        $bar = null;

        try {
            $report = $d3fend->sync((bool) $this->option('force'), function (int $done, int $total) use (&$bar): void {
                $bar ??= $this->output->createProgressBar($total);
                $bar->setProgress($done);
            });
        } catch (D3fendException $e) {
            $bar?->clear();
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $bar?->finish();
        $this->newLine();

        if ($report['skipped'] ?? false) {
            $this->info("D3FEND {$report['d3fendVersion']} is already synced. Use --force to rebuild.");

            return self::SUCCESS;
        }

        $this->table(['Metric', 'Value'], collect($report)
            ->except(['skipped', 'defensesWithoutDefinition'])
            ->map(fn ($v, $k) => [$k, is_scalar($v) || $v === null ? (string) $v : json_encode($v)])
            ->values()
            ->all());

        return self::SUCCESS;
    }
}
