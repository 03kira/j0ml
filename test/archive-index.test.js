import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ARCHIVE_FILENAME, indexArchivedParts } from '../src/archive-index.js';
import { PartitionManager } from '../src/partition.js';

test('archived partitions preserve pending decisions and partition numbering', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'javhd-archive-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const enriched = path.join(root, 'enriched');
    fs.mkdirSync(enriched);
    const archived = path.join(enriched, 'javhd_enriched_part7.json');
    const retained = path.join(enriched, 'javhd_enriched_part2.json');
    fs.writeFileSync(archived, JSON.stringify([{ id: 7, code: 'xyz', slug: 'Archived' }]));
    fs.writeFileSync(retained, JSON.stringify([{ id: 2 }]));
    const manager = () => new PartitionManager(enriched, undefined, { silent: true });
    const catalog = [[7], [null, 'Xyz'], [null, null, 'ARCHIVED'], [2], [8, 'xyz'], [9]];
    const pending = partition => catalog.filter(keys => !partition.has(...keys));
    const before = pending(manager());

    const archive = path.join(root, ARCHIVE_FILENAME);
    indexArchivedParts(archive, [archived]);
    fs.unlinkSync(archived);
    const after = manager();
    assert.deepEqual(pending(after), before);
    assert.equal(after.allIds.size, 2);
    assert.equal(after.activePart.partNum, 8);
    after.add({ id: 8 });
    after.flush();
    assert.equal(manager().has(8), true);

    const next = path.join(enriched, 'javhd_enriched_part8.json');
    indexArchivedParts(archive, [next]);
    fs.unlinkSync(next);
    fs.unlinkSync(retained);
    const archivedAgain = manager();
    assert.equal(archivedAgain.has(7), true);
    assert.equal(archivedAgain.has(8), true);
    assert.equal(archivedAgain.activePart.partNum, 9);
});
