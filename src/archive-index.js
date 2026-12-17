import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR } from './config.js';

export const PART_PATTERN = /^javhd_enriched_part(\d+)\.json$/;
export const ARCHIVE_FILENAME = 'archived-enrichment.json';

export function readArchiveIndex(file) {
    if (!fs.existsSync(file)) return { ids: [], codes: [], slugs: [], lastPart: 0 };
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (index?.version !== 1 || !Number.isSafeInteger(index.lastPart) || index.lastPart < 0 ||
        !['ids', 'codes', 'slugs'].every(key =>
            Array.isArray(index[key]) && index[key].every(value => typeof value === 'string')
        )) {
        throw new Error(`Invalid archived enrichment index: ${file}`);
    }
    return index;
}

export function indexArchivedParts(file, parts) {
    const previous = readArchiveIndex(file);
    const ids = new Set(previous.ids);
    const codes = new Set(previous.codes);
    const slugs = new Set(previous.slugs);
    let lastPart = previous.lastPart;

    for (const part of parts) {
        const match = path.basename(part).match(PART_PATTERN);
        const number = match && Number(match[1]);
        if (!Number.isSafeInteger(number) || number < 1) {
            throw new Error(`Invalid enrichment partition filename: ${part}`);
        }
        const items = JSON.parse(fs.readFileSync(part, 'utf8'));
        if (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object' ||
            Array.isArray(item) || (item.id == null && !item.code && !item.slug))) {
            throw new Error(`Invalid enrichment partition data: ${part}`);
        }
        for (const item of items) {
            if (item.id != null) ids.add(String(item.id));
            if (item.code) codes.add(String(item.code).toUpperCase());
            if (item.slug) slugs.add(String(item.slug).toLowerCase());
        }
        lastPart = Math.max(lastPart, number);
    }

    const index = {
        version: 1,
        lastPart,
        ids: [...ids].sort(),
        codes: [...codes].sort(),
        slugs: [...slugs].sort(),
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    try {
        fs.writeFileSync(temp, JSON.stringify(index) + '\n', { flag: 'wx' });
        fs.renameSync(temp, file);
    } finally {
        fs.rmSync(temp, { force: true });
    }
    return index;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [backupDir] = process.argv.slice(2);
    try {
        if (!backupDir || process.argv.length !== 3) {
            throw new Error('Usage: node src/archive-index.js <directory containing archived partition files>');
        }
        const parts = fs.readdirSync(backupDir, { withFileTypes: true })
            .filter(entry => entry.isFile() && PART_PATTERN.test(entry.name))
            .map(entry => path.join(backupDir, entry.name));
        if (!parts.length) throw new Error('No enrichment partitions found in the backup directory');
        const index = indexArchivedParts(path.join(DATA_DIR, ARCHIVE_FILENAME), parts);
        console.log(`Archive index updated from ${parts.length} partition(s): ${index.ids.length} IDs, ${index.codes.length} codes, ${index.slugs.length} slugs.`);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
