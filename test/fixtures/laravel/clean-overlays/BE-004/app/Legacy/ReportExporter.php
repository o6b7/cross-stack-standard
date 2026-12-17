<?php

declare(strict_types=1);

namespace App\Legacy;

final class ReportExporter
{
    /** @param list<array{id: int, total: int}> $rows */
    public function csv(array $rows): string
    {
        return implode("\n", array_map(fn (array $row): string => $row['id'].','.$row['total'], $rows));
    }
}
