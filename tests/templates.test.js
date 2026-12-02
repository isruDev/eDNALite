import { describe, it, expect } from 'vitest';
import { TEMPLATES, PRESETS } from '../js/templates.js';
import { parseProject } from '../js/db.js';

describe('TEMPLATES', () => {
  it('offers the Sample Project', () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual(['Sample Project']);
  });

  it.each(TEMPLATES)('$name parses into a project titled after the template', (template) => {
    expect(parseProject(template.content).title).toBe(template.name);
  });

  it.each(TEMPLATES)('$name has no repeated field name, so no two fields share a storage key', (template) => {
    const names = parseProject(template.content).fields.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('Sample Project records the measurements as text and the contamination checks as checkboxes', () => {
    const { fields } = parseProject(TEMPLATES[0].content);
    expect(fields.filter((f) => f.type === 'text').map((f) => f.name)).toEqual([
      'Samplers', 'pH', 'Conductivity', 'Water Temperature', 'Turbidity', 'Site depth',
      'Filtration Volume', 'Site Description',
    ]);
    expect(fields.filter((f) => f.type === 'checkbox').map((f) => f.name)).toEqual([
      'Sample Collected Before Measurements?', 'Field Blank Used?', 'Filtration Blank Used?',
      'Waders Bleached?', 'Fresh Gloves Used?',
    ]);
  });
});

describe('PRESETS', () => {
  it.each(Object.entries(PRESETS))('%s is stored under its own id', (id, preset) => {
    expect(preset.id).toBe(id);
  });

  it.each(Object.values(PRESETS))('$id gives every pick list at least two choices and no other field any', (preset) => {
    for (const f of preset.fields) {
      if (f.type === 'choice') expect(f.options.length).toBeGreaterThanOrEqual(2);
      else expect(f.options).toBeUndefined();
    }
  });
});
