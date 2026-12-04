import { describe, it, expect, beforeEach } from 'vitest';
import {
  renderMetadataInputs, enterMovesToNextField, readMetadataInputs, flagMissing, missingMessage, readSampleForm,
  readSampleEntries, sampleEntriesFromDraft,
} from '../../js/views/metadata-inputs.js';

const FIELDS = [
  { key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' },
  { key: 'volume_filtered_ml', label: 'Volume Filtered (mL)', type: 'number', status: 'required', unit: 'mL' },
  { key: 'sample_type', label: 'Sample Type', type: 'choice', status: 'required', options: ['Field Sample', 'Equipment Blank'] },
  { key: 'notes', label: 'Notes', type: 'text', status: 'optional' },
  { key: 'qaqc_gloves_used', label: 'QA/QC: Sterile Gloves Worn?', type: 'checkbox', status: 'qaqc' },
];

let container;
beforeEach(() => {
  document.body.innerHTML = '<div id="c"></div>';
  container = document.getElementById('c');
});

describe('renderMetadataInputs', () => {
  it('renders one control per field, keyed by field key', () => {
    renderMetadataInputs(container, FIELDS);
    const keys = [...container.querySelectorAll('[data-field]')].map((el) => el.dataset.field);
    expect(keys).toEqual(['samplers', 'volume_filtered_ml', 'sample_type', 'notes', 'qaqc_gloves_used']);
  });

  it('uses a select with a blank first option and Other last for choice fields', () => {
    renderMetadataInputs(container, FIELDS);
    const select = container.querySelector('select[data-field="sample_type"]');
    expect([...select.options].map((o) => o.value)).toEqual(['', 'Field Sample', 'Equipment Blank', 'Other']);
  });

  it('opens the decimal keypad for number fields', () => {
    renderMetadataInputs(container, FIELDS);
    const input = container.querySelector('[data-field="volume_filtered_ml"]');
    expect(input.getAttribute('inputmode')).toBe('decimal');
  });

  it('marks required and QA/QC fields in their labels, not optional ones', () => {
    renderMetadataInputs(container, FIELDS);
    const marked = [...container.querySelectorAll('.required-mark')].map((m) => m.closest('.form-field').querySelector('[data-field]').dataset.field);
    expect(marked).toEqual(['samplers', 'volume_filtered_ml', 'sample_type', 'qaqc_gloves_used']);
  });

  it('pre-fills stored values, including checkboxes and selects', () => {
    renderMetadataInputs(container, FIELDS, { samplers: 'LS', sample_type: 'Equipment Blank', qaqc_gloves_used: 'true' });
    expect(container.querySelector('[data-field="samplers"]').value).toBe('LS');
    expect(container.querySelector('[data-field="sample_type"]').value).toBe('Equipment Blank');
    expect(container.querySelector('[data-field="qaqc_gloves_used"]').checked).toBe(true);
  });

  it('keeps a stored value that is no longer in the choice list, as Other with the text typed in', () => {
    renderMetadataInputs(container, FIELDS, { sample_type: 'Legacy Value' });
    expect(container.querySelector('[data-field="sample_type"]').value).toBe('Other');
    expect(container.querySelector('[data-other-for="sample_type"]').value).toBe('Legacy Value');
    expect(readMetadataInputs(container).sample_type).toBe('Legacy Value');
  });

  it('labels each control so tapping the label focuses it', () => {
    renderMetadataInputs(container, FIELDS, {}, 'edit-field');
    const input = container.querySelector('[data-field="samplers"]');
    expect(input.id).toBe('edit-field-samplers');
    expect(container.querySelector('label[for="edit-field-samplers"]')).not.toBeNull();
  });
});

describe('renderMetadataInputs: standard terms', () => {
  const TERM_FIELDS = [
    {
      key: 'env_local_scale', label: 'Local Environment', type: 'choice', status: 'required',
      options: ['lake [ENVO:00000020]', 'river [ENVO:00000022]'],
    },
    {
      key: 'sample_type', label: 'Sample Type', type: 'choice', status: 'required',
      options: ['Field Sample', 'Equipment (Filter) Blank'],
    },
    { key: 'site_name', label: 'Location', type: 'text', status: 'required', format: 'geo_loc_name' },
  ];

  it('shows ENVO choices without their id but stores the full term', () => {
    renderMetadataInputs(container, TERM_FIELDS);
    const select = container.querySelector('[data-field="env_local_scale"]');
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([
      ['', 'Select...'], ['lake [ENVO:00000020]', 'lake'], ['river [ENVO:00000022]', 'river'], ['Other', 'Other'],
    ]);
  });

  it('selects the renamed choice for a sample stored with the old name', () => {
    renderMetadataInputs(container, TERM_FIELDS, { sample_type: 'Equipment Blank' });
    const select = container.querySelector('[data-field="sample_type"]');
    expect(select.value).toBe('Equipment (Filter) Blank');
    expect(select.options).toHaveLength(4);
  });

  it('shows the expected location form as a placeholder', () => {
    renderMetadataInputs(container, TERM_FIELDS);
    expect(container.querySelector('[data-field="site_name"]').placeholder).toBe('Canada: Ontario, Lake Opinicon');
  });

  it('says how to fix a location as soon as the user leaves the field, and clears it when fixed', () => {
    renderMetadataInputs(container, TERM_FIELDS);
    const input = container.querySelector('[data-field="site_name"]');
    input.value = 'Lake Opinicon';
    input.dispatchEvent(new Event('change'));
    const error = container.querySelector('.field-error');
    expect(error.textContent).toBe('Write it as "Country: Region", for example "Canada: Ontario, Lake Opinicon".');
    expect(error.getAttribute('role')).toBe('alert');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);

    input.value = 'Canada: Ontario, Lake Opinicon';
    input.dispatchEvent(new Event('change'));
    expect(container.querySelector('.field-error')).toBeNull();
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
});

describe('Other on pick lists', () => {
  const OTHER_FIELDS = [
    { key: 'site', label: 'Site', type: 'text', status: 'optional' },
    {
      key: 'filter', label: 'Filter Material & Pore Size', type: 'choice', status: 'required',
      options: ['0.22 µm Sterivex (PES)', 'Other', '0.8 µm MCE'],
    },
    { key: 'custom_ab12cd34', label: 'Bottle Colour', type: 'choice', status: 'optional', options: ['Amber', 'Clear'] },
  ];

  /**
   * Returns the select and the Other text box of a field.
   *
   * @param {string} key - Field key.
   * @returns {{ select: HTMLSelectElement, box: HTMLInputElement, row: HTMLElement }} Controls of the field.
   */
  function controls(key) {
    const select = /** @type {HTMLSelectElement} */ (container.querySelector(`select[data-field="${key}"]`));
    const box = /** @type {HTMLInputElement} */ (container.querySelector(`[data-other-for="${key}"]`));
    return { select, box, row: /** @type {HTMLElement} */ (box.closest('.other-value')) };
  }

  /**
   * Picks a choice the way a user does: sets the value and fires change.
   *
   * @param {HTMLSelectElement} select - The pick list.
   * @param {string} value - Option value.
   * @returns {void}
   */
  function pick(select, value) {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('lists Other once, as the last choice, even when the field already has it', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    expect([...controls('filter').select.options].map((o) => o.value))
      .toEqual(['', '0.22 µm Sterivex (PES)', '0.8 µm MCE', 'Other']);
  });

  it('gives custom pick lists Other too', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    expect([...controls('custom_ab12cd34').select.options].map((o) => o.value)).toEqual(['', 'Amber', 'Clear', 'Other']);
  });

  it('hides the text box until Other is chosen; the box is labelled in plain words', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    const { box, row } = controls('filter');
    expect(row.hidden).toBe(true);
    expect(box.disabled).toBe(true);
    expect(container.querySelector(`label[for="${box.id}"]`).textContent).toBe('Type the value');
  });

  it('shows the text box right under the field when Other is chosen, and the typed text is the value', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    const { select, box, row } = controls('filter');
    pick(select, 'Other');
    expect(row.hidden).toBe(false);
    expect(box.disabled).toBe(false);
    expect(select.nextElementSibling).toBe(row);
    box.value = 'Nylon mesh 20 µm';
    expect(readMetadataInputs(container).filter).toBe('Nylon mesh 20 µm');
  });

  it('reads the listed choice again and hides the box when the user picks a listed choice', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    const { select, box, row } = controls('filter');
    pick(select, 'Other');
    box.value = 'Nylon';
    pick(select, '0.8 µm MCE');
    expect(row.hidden).toBe(true);
    expect(readMetadataInputs(container).filter).toBe('0.8 µm MCE');
  });

  it('reads the box only for its own field (the box has no data-field)', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    expect(Object.keys(readMetadataInputs(container))).toEqual(['site', 'filter', 'custom_ab12cd34']);
  });

  it('opens a stored value that is not listed as Other with the box filled in', () => {
    renderMetadataInputs(container, OTHER_FIELDS, { filter: 'Nylon mesh', custom_ab12cd34: 'Amber' });
    const { select, box, row } = controls('filter');
    expect(select.value).toBe('Other');
    expect(row.hidden).toBe(false);
    expect(box.value).toBe('Nylon mesh');
    expect(controls('custom_ab12cd34').select.value).toBe('Amber');
  });

  it('keeps an old stored "Other" as typed text, so a save does not erase it', () => {
    renderMetadataInputs(container, OTHER_FIELDS, { filter: 'Other' });
    expect(controls('filter').box.value).toBe('Other');
    expect(readMetadataInputs(container).filter).toBe('Other');
  });

  it('counts a required field with Other and an empty box as missing', () => {
    document.body.insertAdjacentHTML('beforeend', '<input id="dt" value="2026-06-12T09:14"><div id="toast-container"></div>');
    renderMetadataInputs(container, OTHER_FIELDS);
    pick(controls('filter').select, 'Other');
    const dt = /** @type {HTMLInputElement} */ (document.getElementById('dt'));
    expect(readSampleForm(container, OTHER_FIELDS, dt)).toBeNull();
    expect(controls('filter').select.closest('.form-field').classList.contains('field-missing')).toBe(true);
    controls('filter').box.value = 'Nylon';
    expect(readSampleForm(container, OTHER_FIELDS, dt).metadata.filter).toBe('Nylon');
  });

  it('puts the visible box in the Enter key order, and leaves a hidden box out', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    const site = container.querySelector('[data-field="site"]');
    expect(site.getAttribute('enterkeyhint')).toBe('done');
    const { select, box } = controls('filter');
    pick(select, 'Other');
    expect(site.getAttribute('enterkeyhint')).toBe('next');
    expect(box.getAttribute('enterkeyhint')).toBe('done');
  });

  it('moves focus into the box when Other is chosen', () => {
    renderMetadataInputs(container, OTHER_FIELDS);
    const { select, box } = controls('filter');
    pick(select, 'Other');
    expect(document.activeElement).toBe(box);
  });
});

describe('readSampleForm: formats', () => {
  const FORMAT_FIELDS = [
    { key: 'site_name', label: 'Location', type: 'text', status: 'required', format: 'geo_loc_name' },
  ];

  /**
   * Renders the format fields and a filled datetime input.
   *
   * @param {string} site - Location typed by the user.
   * @returns {HTMLInputElement} The datetime input.
   */
  function fill(site) {
    document.body.innerHTML = '<div id="c"></div><input id="dt" value="2026-06-12T09:14"><div id="toast-container"></div>';
    container = document.getElementById('c');
    renderMetadataInputs(container, FORMAT_FIELDS);
    container.querySelector('[data-field="site_name"]').value = site;
    return /** @type {HTMLInputElement} */ (document.getElementById('dt'));
  }

  it('blocks the save and marks a location that is not "Country: Region"', () => {
    const dt = fill('Lake Opinicon');
    expect(readSampleForm(container, FORMAT_FIELDS, dt)).toBeNull();
    expect(container.querySelector('.form-field.field-invalid .field-error')).not.toBeNull();
  });

  it('saves a location in the right form', () => {
    const dt = fill('Canada: Ontario');
    expect(readSampleForm(container, FORMAT_FIELDS, dt)).toEqual({
      scannedAt: '2026-06-12T09:14', metadata: { site_name: 'Canada: Ontario' },
    });
    expect(container.querySelector('.field-error')).toBeNull();
  });
});

describe('readMetadataInputs', () => {
  it('reads every control into a key -> string map', () => {
    renderMetadataInputs(container, FIELDS);
    container.querySelector('[data-field="samplers"]').value = 'LS';
    container.querySelector('[data-field="sample_type"]').value = 'Field Sample';
    container.querySelector('[data-field="qaqc_gloves_used"]').checked = true;
    expect(readMetadataInputs(container)).toEqual({
      samplers: 'LS', volume_filtered_ml: '', sample_type: 'Field Sample', notes: '', qaqc_gloves_used: 'true',
    });
  });
});

describe('missingMessage', () => {
  it('names up to two missing fields', () => {
    expect(missingMessage(['Sampler(s)', 'Sample Type'])).toBe('Fill in before saving: Sampler(s), Sample Type');
  });

  it('gives a count instead of a long list for three or more', () => {
    expect(missingMessage(['A', 'B', 'C'])).toBe('Fill in 3 required fields (marked in red)');
  });
});

describe('flagMissing', () => {
  it('scrolls the first missing field into view', () => {
    renderMetadataInputs(container, FIELDS);
    const scrolled = [];
    container.querySelectorAll('.form-field').forEach((el) => {
      el.scrollIntoView = () => scrolled.push(el.querySelector('[data-field]').dataset.field);
    });
    flagMissing(container, FIELDS, ['Sample Type', 'Sampler(s)']);
    expect(scrolled).toEqual(['samplers']);
  });

  it('marks the fields with the given labels as invalid and clears the rest', () => {
    renderMetadataInputs(container, FIELDS);
    flagMissing(container, FIELDS, ['Sampler(s)']);
    flagMissing(container, FIELDS, ['Sample Type']);
    const invalid = [...container.querySelectorAll('.form-field.field-missing [data-field]')].map((el) => el.dataset.field);
    expect(invalid).toEqual(['sample_type']);
  });
});

describe('keyboard behaviour of the metadata controls', () => {
  const TEXT_FIELDS = [
    { key: 'site', label: 'Site', type: 'text', status: 'optional' },
    { key: 'blank', label: 'Blank Used', type: 'checkbox', status: 'optional' },
    { key: 'depth', label: 'Depth (m)', type: 'number', status: 'optional' },
  ];

  /**
   * Builds a form holding the rendered controls and attaches the Enter handler.
   *
   * @returns {HTMLFormElement} The form, attached to the page.
   */
  function buildForm() {
    document.body.innerHTML = '<form id="f"><div id="c"></div><button type="submit">Save</button></form>';
    const form = document.getElementById('f');
    renderMetadataInputs(document.getElementById('c'), TEXT_FIELDS);
    enterMovesToNextField(form);
    return form;
  }

  /**
   * Presses Enter in a control.
   *
   * @param {HTMLElement} el - Focused control.
   * @returns {KeyboardEvent} The dispatched event.
   */
  function pressEnter(el) {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
  }

  it('labels the keyboard action Next on every typed field but the last, Done on the last', () => {
    buildForm();
    expect(document.getElementById('field-site').getAttribute('enterkeyhint')).toBe('next');
    expect(document.getElementById('field-depth').getAttribute('enterkeyhint')).toBe('done');
  });

  it('Enter in a typed field moves to the next typed field and does not submit', () => {
    buildForm();
    const site = document.getElementById('field-site');
    site.focus();

    const event = pressEnter(site);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('field-depth'));
  });

  it('Enter in the last typed field closes the keyboard and does not submit', () => {
    buildForm();
    const depth = document.getElementById('field-depth');
    depth.focus();

    const event = pressEnter(depth);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(depth);
  });

  it('Enter on the Save button is left alone', () => {
    const form = buildForm();
    expect(pressEnter(form.querySelector('button')).defaultPrevented).toBe(false);
  });

  it('number fields ask for the decimal keypad', () => {
    buildForm();
    expect(document.getElementById('field-depth').getAttribute('inputmode')).toBe('decimal');
    expect(document.getElementById('field-site').hasAttribute('inputmode')).toBe(false);
  });

  it('reads a number typed with a decimal comma as a decimal point', () => {
    buildForm();
    document.getElementById('field-depth').value = ' 12,5 ';
    document.getElementById('field-site').value = 'Bank 1,5 km north';

    const values = readMetadataInputs(document.getElementById('c'));

    expect(values.depth).toBe('12.5');
    expect(values.site).toBe('Bank 1,5 km north');
  });

  it('leaves a number field value that is not a plain decimal as typed', () => {
    buildForm();
    document.getElementById('field-depth').value = '1,234,567';
    expect(readMetadataInputs(document.getElementById('c')).depth).toBe('1,234,567');
  });
});

describe('readSampleEntries', () => {
  it('reads the date and time and every metadata control, without checks', () => {
    renderMetadataInputs(container, FIELDS, { samplers: 'LS' });
    const dt = document.createElement('input');
    dt.value = '2026-03-01T10:00';
    expect(readSampleEntries(container, dt)).toEqual({
      scannedAt: '2026-03-01T10:00',
      metadata: { samplers: 'LS', volume_filtered_ml: '', sample_type: '', notes: '', qaqc_gloves_used: 'false' },
    });
  });
});

describe('sampleEntriesFromDraft', () => {
  it('returns the entries of a well-formed draft', () => {
    const state = { scannedAt: '2026-03-01T10:00', metadata: { samplers: 'LS' } };
    expect(sampleEntriesFromDraft(state)).toEqual(state);
  });

  it('keeps only string metadata values', () => {
    expect(sampleEntriesFromDraft({ scannedAt: '', metadata: { a: 'x', b: 5, c: null } }))
      .toEqual({ scannedAt: '', metadata: { a: 'x' } });
  });

  it.each([null, 'text', [], { scannedAt: 5, metadata: {} }, { scannedAt: '', metadata: [] }, { scannedAt: '' }])(
    'returns null for a damaged draft (%j)',
    (state) => {
      expect(sampleEntriesFromDraft(state)).toBeNull();
    },
  );
});

describe('minus sign on number fields (the iOS decimal keypad has no minus key)', () => {
  const NUMBER_FIELDS = [
    { key: 'water_temp_c', label: 'Water Temperature (°C)', type: 'number', status: 'optional', unit: '°C' },
    { key: 'volume_filtered_ml', label: 'Volume Filtered (mL)', type: 'number', status: 'required', unit: 'mL' },
    { key: 'ph', label: 'pH', type: 'number', status: 'optional' },
    { key: 'f_custom', label: 'Air Temperature', type: 'number', status: 'optional' },
    { key: 'notes', label: 'Notes', type: 'text', status: 'optional' },
  ];

  /**
   * Renders NUMBER_FIELDS and returns the minus button of one field.
   *
   * @param {string} key - Field key.
   * @param {Record<string, string>} [values] - Stored values.
   * @returns {HTMLButtonElement|null} The field's minus button, or null when it has none.
   */
  function signButton(key, values = {}) {
    renderMetadataInputs(container, NUMBER_FIELDS, values);
    return container.querySelector(`[data-field="${key}"]`).closest('.form-field').querySelector('.btn-sign');
  }

  it('gives a minus button to temperature and to custom number fields', () => {
    expect(signButton('water_temp_c')).not.toBeNull();
    expect(signButton('f_custom')).not.toBeNull();
  });

  it('gives no minus button to amounts that cannot be negative, or to text fields', () => {
    expect(signButton('volume_filtered_ml')).toBeNull();
    expect(signButton('ph')).toBeNull();
    expect(signButton('notes')).toBeNull();
  });

  it('is a plain button with a spoken name, so it never submits the form', () => {
    const btn = signButton('water_temp_c');
    expect(btn.type).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Minus sign for Water Temperature (°C)');
    expect(btn.textContent).toBe('+/−');
  });

  it('keeps the decimal keypad on the field', () => {
    signButton('water_temp_c');
    expect(container.querySelector('[data-field="water_temp_c"]').getAttribute('inputmode')).toBe('decimal');
  });

  it('adds a minus sign, and a second tap takes it away', () => {
    const btn = signButton('water_temp_c', { water_temp_c: '4.5' });
    const input = container.querySelector('[data-field="water_temp_c"]');
    btn.click();
    expect(input.value).toBe('-4.5');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    btn.click();
    expect(input.value).toBe('4.5');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the pressed state for a stored negative value, and follows typing', () => {
    const btn = signButton('water_temp_c', { water_temp_c: '-2' });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const input = container.querySelector('[data-field="water_temp_c"]');
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('puts a minus sign in an empty field so the number can be typed after it', () => {
    const btn = signButton('water_temp_c');
    btn.click();
    expect(container.querySelector('[data-field="water_temp_c"]').value).toBe('-');
  });

  it('tells the form the value changed', () => {
    const btn = signButton('water_temp_c', { water_temp_c: '3' });
    let inputs = 0;
    container.addEventListener('input', () => { inputs += 1; });
    btn.click();
    expect(inputs).toBe(1);
  });

  it('keeps the keyboard open: pressing the button does not take focus from the field', () => {
    const btn = signButton('water_temp_c');
    const press = new Event('pointerdown', { bubbles: true, cancelable: true });
    btn.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('reads a negative number with a decimal comma as a decimal point', () => {
    signButton('water_temp_c');
    container.querySelector('[data-field="water_temp_c"]').value = '-1,5';
    expect(readMetadataInputs(container).water_temp_c).toBe('-1.5');
  });

  it('reads a minus sign with no number as empty', () => {
    signButton('water_temp_c');
    container.querySelector('[data-field="water_temp_c"]').value = ' - ';
    expect(readMetadataInputs(container).water_temp_c).toBe('');
  });
});
