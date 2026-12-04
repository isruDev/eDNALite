import { describe, it, expect } from 'vitest';
import {
  projectSchema, createCustomField, missingRequired, BUILTIN_FIELDS,
  resolveChoiceAlias, formatProblems, fieldNameProblem, OTHER_CHOICE, listedChoices,
} from '../js/field-model.js';

describe('projectSchema', () => {
  it('converts a v1 content-only project, using each field name as its key', () => {
    const schema = projectSchema({ id: 'p', content: 'River\nSite\n[checkbox]Gloves Used?' });
    expect(schema).toEqual({
      title: 'River',
      templateId: null,
      fields: [
        { key: 'Site', label: 'Site', type: 'text', status: 'optional' },
        { key: 'Gloves Used?', label: 'Gloves Used?', type: 'checkbox', status: 'optional' },
      ],
    });
  });

  it('returns the stored title, template, and fields for a v2 project', () => {
    const fields = [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }];
    const schema = projectSchema({ id: 'p', title: 'Lake', templateId: 'aquatic', fields, content: 'stale' });
    expect(schema).toEqual({ title: 'Lake', templateId: 'aquatic', fields });
  });
});

describe('projectSchema with damaged records', () => {
  it('returns an empty schema for a record with neither content nor fields', () => {
    expect(projectSchema({})).toEqual({ title: '', templateId: null, fields: [] });
  });

  it('returns an empty title and no template for a v2 record that lacks them', () => {
    expect(projectSchema({ fields: [] })).toEqual({ title: '', templateId: null, fields: [] });
  });

  it('keeps non-ASCII v1 field names as keys and labels', () => {
    const { fields } = projectSchema({ content: 'Étude\nProfondeur (m)\n[checkbox]Témoin utilisé ?' });
    expect(fields.map((f) => [f.key, f.label, f.type])).toEqual([
      ['Profondeur (m)', 'Profondeur (m)', 'text'],
      ['Témoin utilisé ?', 'Témoin utilisé ?', 'checkbox'],
    ]);
  });
});

describe('createCustomField', () => {
  it('creates an optional text field with a stable generated key', () => {
    const field = createCustomField('Water Colour');
    expect(field).toEqual({
      key: expect.stringMatching(/^custom_[0-9a-f]{8}$/),
      label: 'Water Colour',
      type: 'text',
      status: 'optional',
    });
  });

  it('creates a different key each time', () => {
    expect(createCustomField('A').key).not.toBe(createCustomField('A').key);
  });
});

describe('missingRequired', () => {
  const fields = [
    { key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' },
    { key: 'ph', label: 'pH', type: 'number', status: 'optional' },
    { key: 'qaqc_gloves_used', label: 'QA/QC: Sterile Gloves Worn?', type: 'checkbox', status: 'qaqc' },
  ];

  it('lists required fields left blank and QA/QC boxes left unchecked', () => {
    expect(missingRequired(fields, { samplers: '  ', ph: '', qaqc_gloves_used: 'false' }))
      .toEqual(['Sampler(s)', 'QA/QC: Sterile Gloves Worn?']);
  });

  it('treats a field with no stored value as blank', () => {
    expect(missingRequired(fields, {})).toEqual(['Sampler(s)', 'QA/QC: Sterile Gloves Worn?']);
  });

  it('requires a required checkbox to be checked', () => {
    const consent = [{ key: 'permit', label: 'Permit Checked?', type: 'checkbox', status: 'required' }];
    expect(missingRequired(consent, { permit: 'false' })).toEqual(['Permit Checked?']);
    expect(missingRequired(consent, { permit: 'true' })).toEqual([]);
  });

  it('accepts a value that was stored as a number', () => {
    const depth = [{ key: 'depth', label: 'Depth', type: 'number', status: 'required' }];
    expect(missingRequired(depth, { depth: 0 })).toEqual([]);
  });

  it('returns an empty list when every required value is present', () => {
    expect(missingRequired(fields, { samplers: 'LS', qaqc_gloves_used: 'true' })).toEqual([]);
  });
});

describe('BUILTIN_FIELDS', () => {
  it('lists the locked fields every sample records automatically', () => {
    expect(BUILTIN_FIELDS.map((f) => f.label)).toEqual([
      'Sample ID', 'Collection Date & Time', 'Latitude', 'Longitude',
      'GPS Accuracy (m)', 'Geodetic Datum', 'Site Photo',
    ]);
  });
});

describe('BUILTIN_FIELDS terms', () => {
  it('names only terms that exist in MIxS v7.0.1 (misc_param where there is none)', () => {
    const byLabel = Object.fromEntries(BUILTIN_FIELDS.map((f) => [f.label, f.mixs]));
    expect(byLabel).toEqual({
      'Sample ID': 'samp_name',
      'Collection Date & Time': 'collection_date',
      Latitude: 'lat_lon',
      Longitude: 'lat_lon',
      'GPS Accuracy (m)': 'misc_param',
      'Geodetic Datum': '',
      'Site Photo': 'misc_param',
    });
  });
});

describe('choice aliases', () => {
  it('reads the old "Equipment Blank" choice as "Equipment (Filter) Blank"', () => {
    expect(resolveChoiceAlias('Equipment Blank')).toBe('Equipment (Filter) Blank');
    expect(resolveChoiceAlias('Field Sample')).toBe('Field Sample');
    expect(resolveChoiceAlias('constructor')).toBe('constructor');
  });

  it('shows renamed choices in the pick lists of projects saved before the rename', () => {
    const fields = [{
      key: 'sample_type', label: 'Sample Type', type: 'choice', status: 'required',
      options: ['Field Sample', 'Field Negative Control (Blank)', 'Equipment Blank'],
    }];
    const schema = projectSchema({ title: 'Old', templateId: 'aquatic', fields });
    expect(schema.fields[0].options).toEqual(['Field Sample', 'Field Negative Control (Blank)', 'Equipment (Filter) Blank']);
    expect(fields[0].options[2]).toBe('Equipment Blank');
  });

  it('does not list a renamed choice twice', () => {
    const fields = [{ key: 't', label: 'T', type: 'choice', status: 'optional', options: ['Equipment Blank', 'Equipment (Filter) Blank'] }];
    expect(projectSchema({ fields }).fields[0].options).toEqual(['Equipment (Filter) Blank']);
  });
});

describe('Other choice', () => {
  it('is the word Other', () => {
    expect(OTHER_CHOICE).toBe('Other');
  });

  it('lists the choices without Other, in order, once each', () => {
    expect(listedChoices(['a', 'Other', 'b', 'a'])).toEqual(['a', 'b']);
  });

  it('drops Other in any case and with spaces around it', () => {
    expect(listedChoices(['a', ' other ', 'OTHER'])).toEqual(['a']);
  });

  it('gives an empty list for a field with no choices', () => {
    expect(listedChoices(undefined)).toEqual([]);
  });

  it('counts a required pick list with Other and no typed text as missing', () => {
    const fields = [{ key: 'f', label: 'Filter', type: 'choice', status: 'required', options: ['A', 'Other'] }];
    expect(missingRequired(fields, { f: '' })).toEqual(['Filter']);
    expect(missingRequired(fields, { f: '  ' })).toEqual(['Filter']);
    expect(missingRequired(fields, { f: 'Nylon mesh' })).toEqual([]);
  });
});

describe('formatProblems', () => {
  const fields = [
    { key: 'site_name', label: 'Location', type: 'text', status: 'required', format: 'geo_loc_name' },
    { key: 'notes', label: 'Notes', type: 'text', status: 'optional' },
  ];

  it.each(['Canada: Ontario', 'Canada: Ontario, Lake Opinicon', 'USA:Maryland, Bethesda', "Côte d'Ivoire: Lagunes"])(
    'accepts "%s"', (value) => {
      expect(formatProblems(fields, { site_name: value })).toEqual([]);
    },
  );

  it.each(['Lake Opinicon', 'Canada:', ': Ontario', 'Canada: Ontario: Kingston'])('rejects "%s" with a fix-it message', (value) => {
    expect(formatProblems(fields, { site_name: value })).toEqual([{
      key: 'site_name',
      label: 'Location',
      message: 'Write it as "Country: Region", for example "Canada: Ontario, Lake Opinicon".',
    }]);
  });

  it('leaves blank values to the required check and ignores fields with no format', () => {
    expect(formatProblems(fields, { site_name: '  ', notes: 'x:y:z' })).toEqual([]);
  });
});

describe('fieldNameProblem', () => {
  it('blocks ";" and "|", which separate misc_param entries in exports', () => {
    expect(fieldNameProblem('Ice; depth')).toBe('Field names cannot contain ";" or "|". Use "-" or "/" instead.');
    expect(fieldNameProblem('A|B')).toBe('Field names cannot contain ";" or "|". Use "-" or "/" instead.');
  });

  it('accepts other names', () => {
    expect(fieldNameProblem('Ice depth (cm)')).toBeNull();
  });
});
