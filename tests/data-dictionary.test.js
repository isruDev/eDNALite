// Keeps docs/data-dictionary.md in step with the export code.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  EXPORT_COLUMNS, LEGACY_PRESERVATION, fieldExport, derivePreparations, deriveDynamicProperties,
} from '../js/export-terms.js';
import { PRESETS } from '../js/templates.js';

const DOC = readFileSync(resolve(__dirname, '../docs/data-dictionary.md'), 'utf8');

/**
 * Parses the table under a "## " heading into rows of cell text.
 *
 * @param {string} heading - Heading text after "## ".
 * @returns {string[][]} Body rows; each row is its cells with backticks removed.
 */
function table(heading) {
  const section = DOC.split('\n## ').find((s) => s.startsWith(heading));
  return section.split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| :') && !line.startsWith('| Column |')
      && !line.startsWith('| Name |') && !line.startsWith('| Old choice |') && !line.startsWith('| Field |'))
    .map((line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/`/g, '').replace(/\\\|/g, '|')));
}

describe('docs/data-dictionary.md', () => {
  it('describes every export column, in export order', () => {
    expect(table('Columns').map((r) => r[0])).toEqual(EXPORT_COLUMNS.map((c) => c.name));
  });

  it('gives each standard column its term page', () => {
    for (const [name, , standard, url] of table('Columns')) {
      if (standard.startsWith('MIxS')) expect([name, url]).toEqual([name, expect.stringMatching(/^https:\/\/genomicsstandardsconsortium\.github\.io\/mixs\/\d{7}\/$/)]);
      else if (standard.startsWith('Darwin Core')) expect([name, url]).toEqual([name, `http://rs.tdwg.org/dwc/terms/${name}`]);
      else expect([name, standard]).toEqual(['edit_log', 'eDNALite']);
    }
  });

  it('names every misc_param entry the presets and locked fields write', () => {
    const documented = table('misc_param entries').map((r) => r[0]);
    const written = new Set(['GPS accuracy', 'Site photo', 'Preservation']);
    for (const preset of Object.values(PRESETS)) {
      for (const f of preset.fields) {
        fieldExport(f, true).map('1').misc.forEach(([name]) => { if (name !== f.label) written.add(name); });
      }
    }
    expect(documented).toEqual(expect.arrayContaining([...written]));
  });

  it('gives the export rule for text typed after Other, for every preset pick list', () => {
    const choiceLabels = new Set();
    for (const preset of Object.values(PRESETS)) {
      preset.fields.filter((f) => f.type === 'choice').forEach((f) => choiceLabels.add(f.label));
    }
    const rows = table('Text typed after Other');
    expect(rows.map((r) => r[0]).sort()).toEqual([...choiceLabels].sort());
    for (const [label, columns, rule] of rows) {
      const f = Object.values(PRESETS).flatMap((p) => p.fields).find((x) => x.label === label);
      const written = fieldExport(f, true).map('Typed text');
      const typed = { [f.key]: 'Typed text' };
      const derived = [
        ['preparations', derivePreparations('aquatic', typed) !== derivePreparations('aquatic', {})],
        ['dynamicProperties', deriveDynamicProperties('aquatic', typed) !== deriveDynamicProperties('aquatic', {})],
      ].filter(([, changed]) => changed).map(([name]) => name);
      const filled = [...Object.keys(written.cells), ...written.misc.map(([name]) => `misc_param (${name})`), ...derived];
      expect([label, columns.split(', ').filter((c) => c !== '-').sort()]).toEqual([label, filled.sort()]);
      expect([label, rule.length > 0]).toEqual([label, true]);
    }
  });

  it('lists how every old Preservation choice is split', () => {
    const rows = table('Old Preservation choices');
    expect(rows.map((r) => r[0]).sort()).toEqual(Object.keys(LEGACY_PRESERVATION).sort());
    for (const [choice, sol, temp, device] of rows) {
      const split = LEGACY_PRESERVATION[choice];
      expect([choice, sol, temp, device]).toEqual([
        choice, split.samp_store_sol ?? '-', split.samp_store_temp ?? '-', split.samp_stor_device ?? '-',
      ]);
    }
  });
});
