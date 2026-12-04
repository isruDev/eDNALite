// js/views/metadata-inputs.js
// Form behaviour shared by the views: metadata controls, validation before a
// save, the latch that stops a double save, and the keyboard Enter key.
import {
  missingRequired, formatProblems, resolveChoiceAlias, listedChoices, OTHER_CHOICE,
} from '../field-model.js';
import { optionText } from '../vocabularies.js';
import { showToast } from '../ui.js';

/**
 * Placeholder shown in an empty input, by field format.
 *
 * @type {Readonly<Record<import('../field-model.js').FieldFormat, string>>}
 */
const FORMAT_PLACEHOLDERS = Object.freeze({
  geo_loc_name: 'Canada: Ontario, Lake Opinicon',
});

/**
 * Template number fields whose value is never below zero: amounts, pH, and
 * depths. They get no minus button. Every other number field (temperature,
 * and any custom number field) can be negative.
 *
 * @type {ReadonlySet<string>}
 */
const NON_NEGATIVE_KEYS = new Set([
  'volume_filtered_ml', 'ph', 'conductivity_us_cm', 'turbidity_ntu', 'secchi_depth_m', 'depth_m',
]);

/**
 * Adds or removes the leading minus sign of a typed number.
 *
 * @param {string} value - The field's current text.
 * @returns {string} The text with its sign switched; '' becomes '-' so the
 *   number can be typed after the sign.
 * @example
 * switchMinus('4.5'); // '-4.5'
 * switchMinus('-4.5'); // '4.5'
 */
function switchMinus(value) {
  const trimmed = value.trim();
  return trimmed.startsWith('-') ? trimmed.slice(1) : `-${trimmed}`;
}

/**
 * Puts a number input in a row with a "+/-" button that switches its minus sign.
 *
 * @param {HTMLInputElement} input - A number field's input (decimal keypad).
 * @param {string} label - The field's label, for the button's spoken name.
 * @returns {HTMLDivElement} The row: input, then button.
 * @remarks The iOS decimal keypad has no minus key, so a negative value
 * cannot be typed there. Pressing the button does not move focus off the
 * input, so the keypad stays open. The switch fires an input event, like
 * typing does. aria-pressed tells whether the value is negative.
 */
function withMinusButton(input, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-sign';
  button.textContent = '+/−';
  button.setAttribute('aria-label', `Minus sign for ${label}`);

  /**
   * Shows whether the value is negative on the button.
   *
   * @returns {void}
   */
  const showSign = () => {
    button.setAttribute('aria-pressed', String(input.value.trim().startsWith('-')));
  };

  /**
   * Stops the press from taking focus (and the keypad) away from the input.
   *
   * @param {Event} event - The pointerdown or mousedown event.
   * @returns {void}
   */
  const keepFocus = (event) => event.preventDefault();
  button.addEventListener('pointerdown', keepFocus);
  button.addEventListener('mousedown', keepFocus);
  button.addEventListener('click', () => {
    input.value = switchMinus(input.value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.addEventListener('input', showSign);
  showSign();

  const row = document.createElement('div');
  row.className = 'signed-number';
  row.append(input, button);
  return row;
}

/**
 * Builds the label for a field, with a required marker for required and QA/QC fields.
 *
 * @param {import('../field-model.js').FieldDef} field - Field definition.
 * @param {string} id - id of the control the label points at.
 * @param {string} [className] - Optional class for the label.
 * @returns {HTMLLabelElement} The label element.
 */
function buildLabel(field, id, className) {
  const label = document.createElement('label');
  label.setAttribute('for', id);
  if (className) label.className = className;
  label.textContent = field.label;
  if (field.status === 'required' || field.status === 'qaqc') {
    const mark = document.createElement('span');
    mark.className = 'required-mark';
    mark.setAttribute('aria-label', 'required');
    mark.textContent = ' *';
    label.appendChild(mark);
  }
  return label;
}

/**
 * Returns the pick-list choice that shows a stored value.
 *
 * @param {string[]} listed - Choices listed above Other (see listedChoices).
 * @param {string} value - Stored value ('' when none).
 * @returns {string} '' for no value; the listed choice for a listed value or
 *   for a value stored under a renamed choice (CHOICE_ALIASES); otherwise
 *   OTHER_CHOICE, because the value was typed after Other (or is an old value
 *   no longer listed, including the word "Other" itself).
 * @example
 * selectedChoice(['Field Sample'], 'Trip blank'); // 'Other'
 */
function selectedChoice(listed, value) {
  if (value === '' || listed.includes(value)) return value;
  const renamed = resolveChoiceAlias(value);
  return listed.includes(renamed) ? renamed : OTHER_CHOICE;
}

/**
 * Builds the "Type the value" box shown under a pick list set to Other.
 *
 * @param {HTMLElement} container - The metadata container (for the Enter key hints).
 * @param {HTMLSelectElement} select - The field's pick list, tagged with data-field.
 * @param {string} typed - Text to show in the box: the stored value when the
 *   pick list opens on Other, otherwise ''.
 * @returns {HTMLDivElement} The row: label, then text box. The box has
 *   data-other-for = the field key and no data-field, so readMetadataInputs
 *   reads it through its pick list.
 * @remarks The row is hidden and the box disabled while another choice is
 * picked, so the Enter key skips it. Picking Other shows the row and moves
 * focus into the box. Text typed in the box is kept when the user picks
 * another choice and then Other again.
 */
function buildOtherRow(container, select, typed) {
  const row = document.createElement('div');
  row.className = 'other-value';
  const box = document.createElement('input');
  box.type = 'text';
  box.id = `${select.id}-other`;
  box.dataset.otherFor = select.dataset.field;
  box.setAttribute('autocomplete', 'off');
  box.value = typed;
  const label = document.createElement('label');
  label.className = 'other-label';
  label.setAttribute('for', box.id);
  label.textContent = 'Type the value';
  row.append(label, box);

  /**
   * Shows the row only while Other is picked.
   *
   * @param {boolean} focus - True to move focus into the box when it shows.
   * @returns {void}
   */
  const sync = (focus) => {
    const other = select.value === OTHER_CHOICE;
    row.hidden = !other;
    box.disabled = !other;
    setEnterKeyHints(container);
    if (other && focus) box.focus();
  };
  select.addEventListener('change', () => sync(true));
  sync(false);
  return row;
}

/**
 * Builds the input control for one field.
 *
 * @param {import('../field-model.js').FieldDef} field - Field definition.
 * @param {string} id - Element id.
 * @param {string} value - Stored value ('' when none).
 * @returns {HTMLInputElement|HTMLSelectElement} The control, tagged with data-field = field.key.
 */
function buildControl(field, id, value) {
  let control;
  if (field.type === 'checkbox') {
    control = document.createElement('input');
    control.type = 'checkbox';
    control.checked = value === 'true';
  } else if (field.type === 'choice') {
    control = document.createElement('select');
    const listed = listedChoices(field.options);
    ['', ...listed, OTHER_CHOICE].forEach((choice) => {
      const opt = document.createElement('option');
      opt.value = choice;
      opt.textContent = choice === '' ? 'Select...' : optionText(choice);
      control.appendChild(opt);
    });
    control.value = selectedChoice(listed, value);
  } else {
    control = document.createElement('input');
    control.type = 'text';
    if (field.type === 'number') {
      control.setAttribute('inputmode', 'decimal');
      control.setAttribute('autocomplete', 'off');
    }
    if (field.format && Object.prototype.hasOwnProperty.call(FORMAT_PLACEHOLDERS, field.format)) {
      control.placeholder = FORMAT_PLACEHOLDERS[field.format];
    }
    control.value = value;
  }
  control.id = id;
  control.dataset.field = field.key;
  return control;
}

/**
 * Renders one labeled control per field into a container, replacing its contents.
 *
 * @param {HTMLElement} container - Element to fill (e.g. #metadata-fields).
 * @param {import('../field-model.js').FieldDef[]} fields - Fields in display order.
 * @param {Record<string, string>} [values={}] - Stored values keyed by field key.
 * @param {string} [idPrefix='field'] - Prefix for element ids (`${idPrefix}-${key}`).
 * @returns {void}
 * @remarks Every pick list ends with Other; picking it shows a "Type the
 * value" box under the field. A stored value that is not listed opens as Other
 * with the box filled in, so editing an old sample never silently changes its
 * data; a value stored under a renamed choice (CHOICE_ALIASES) selects the new name.
 * Ontology choices show their label without the id. A field with a format
 * says how to fix a bad value when the user leaves it. Typed fields get
 * enterkeyhint "next", the last one "done" (see enterMovesToNextField).
 * @example
 * renderMetadataInputs(document.getElementById('metadata-fields'), schema.fields, sample.metadata);
 */
export function renderMetadataInputs(container, fields, values = {}, idPrefix = 'field') {
  container.innerHTML = '';
  fields.forEach((field) => {
    const id = `${idPrefix}-${field.key}`;
    const wrapper = document.createElement('div');
    wrapper.className = 'form-field';
    const control = buildControl(field, id, values[field.key] ?? '');
    if (field.format) {
      /**
       * Shows or clears the field's format message after the user leaves it.
       *
       * @returns {void}
       */
      const checkFormat = () => {
        showFormatProblems(container, [field], formatProblems([field], { [field.key]: control.value }));
      };
      control.addEventListener('change', checkFormat);
    }
    if (field.type === 'checkbox') {
      const row = document.createElement('div');
      row.className = 'checkbox-field';
      row.appendChild(control);
      row.appendChild(buildLabel(field, id, 'checkbox-label'));
      wrapper.appendChild(row);
    } else if (field.type === 'number' && !NON_NEGATIVE_KEYS.has(field.key)) {
      wrapper.appendChild(buildLabel(field, id));
      wrapper.appendChild(withMinusButton(control, field.label));
    } else if (field.type === 'choice') {
      const select = /** @type {HTMLSelectElement} */ (control);
      wrapper.appendChild(buildLabel(field, id));
      wrapper.appendChild(select);
      wrapper.appendChild(buildOtherRow(container, select, select.value === OTHER_CHOICE ? values[field.key] ?? '' : ''));
    } else {
      wrapper.appendChild(buildLabel(field, id));
      wrapper.appendChild(control);
    }
    container.appendChild(wrapper);
  });

  setEnterKeyHints(container);
}

/** Selector for the inputs that bring up the on-screen keyboard. */
const TYPED_INPUT = 'input[type="text"]:not([disabled])';

/**
 * Sets enterkeyhint on the typed inputs of a container: "next" on each, "done" on the last.
 *
 * @param {HTMLElement} container - Element holding the inputs.
 * @returns {void}
 * @remarks Disabled inputs (a hidden "Type the value" box) are skipped. Runs
 * again whenever such a box shows or hides.
 */
function setEnterKeyHints(container) {
  const typed = container.querySelectorAll(TYPED_INPUT);
  typed.forEach((input, i) => {
    input.setAttribute('enterkeyhint', i === typed.length - 1 ? 'done' : 'next');
  });
}

/** A whole number or decimal written with a decimal comma, e.g. "12,5". */
const DECIMAL_COMMA = /^-?\d+,\d+$/;

/**
 * Makes the keyboard Enter key move through a form instead of submitting it.
 *
 * @param {HTMLFormElement} form - The form. Its keydown handler is replaced.
 * @returns {void}
 * @remarks Browsers submit a form when Enter (Go, Done) is pressed in any of
 * its inputs, which saves a record that is still being filled in. Enter in an
 * input now moves focus to the next typed input when the input's enterkeyhint
 * is "next", and otherwise closes the keyboard. Buttons are not affected.
 * @example
 * enterMovesToNextField(document.getElementById('sample-form'));
 */
export function enterMovesToNextField(form) {
  form.onkeydown = (event) => {
    const input = event.target;
    if (event.key !== 'Enter' || !(input instanceof HTMLInputElement)) return;
    event.preventDefault();
    const typed = [...form.querySelectorAll(TYPED_INPUT)];
    const next = typed[typed.indexOf(input) + 1];
    if (input.getAttribute('enterkeyhint') === 'next' && next) next.focus();
    else input.blur();
  };
}

/**
 * Reads every metadata control in a container.
 *
 * @param {HTMLElement} container - Element previously filled by renderMetadataInputs.
 * @returns {Record<string, string>} Values keyed by field key; checkboxes as 'true'/'false'.
 * @remarks A number field typed as "12,5" is read as "12.5": the decimal
 * keypad shows a comma on phones set to a comma-decimal region, and exports
 * need one number format. A number field holding only a minus sign (left by
 * the "+/-" button) is read as empty. A pick list set to Other is read as the
 * text of its "Type the value" box ('' when empty), never as the word Other.
 * Any other text is returned as typed.
 * @example
 * const metadata = readMetadataInputs(document.getElementById('metadata-fields'));
 */
export function readMetadataInputs(container) {
  /** @type {Record<string, string>} */
  const values = {};
  container.querySelectorAll('[data-field]').forEach((el) => {
    if (el.type === 'checkbox') {
      values[el.dataset.field] = String(el.checked);
    } else if (el.tagName === 'SELECT' && el.value === OTHER_CHOICE) {
      const box = el.closest('.form-field')?.querySelector('[data-other-for]');
      values[el.dataset.field] = box instanceof HTMLInputElement ? box.value : '';
    } else if (el.getAttribute('inputmode') === 'decimal' && DECIMAL_COMMA.test(el.value.trim())) {
      values[el.dataset.field] = el.value.trim().replace(',', '.');
    } else if (el.getAttribute('inputmode') === 'decimal' && el.value.trim() === '-') {
      values[el.dataset.field] = '';
    } else {
      values[el.dataset.field] = el.value;
    }
  });
  return values;
}

/**
 * Highlights the fields that block saving and clears earlier highlights.
 *
 * @param {HTMLElement} container - Element previously filled by renderMetadataInputs.
 * @param {import('../field-model.js').FieldDef[]} fields - Fields in the container.
 * @param {string[]} missingLabels - Labels returned by missingRequired().
 * @returns {void}
 * @example
 * flagMissing(container, fields, missingRequired(fields, readMetadataInputs(container)));
 */
export function flagMissing(container, fields, missingLabels) {
  const missingKeys = new Set(fields.filter((f) => missingLabels.includes(f.label)).map((f) => f.key));
  let first = null;
  container.querySelectorAll('[data-field]').forEach((el) => {
    const wrapper = el.closest('.form-field');
    const missing = missingKeys.has(el.dataset.field);
    wrapper.classList.toggle('field-missing', missing);
    if (missing && !first) first = wrapper;
  });
  if (first && typeof first.scrollIntoView === 'function') {
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

/**
 * Shows a message under each field whose value has the wrong format, and
 * removes the messages of the other given fields.
 *
 * @param {HTMLElement} container - Element previously filled by renderMetadataInputs.
 * @param {import('../field-model.js').FieldDef[]} fields - Fields to update.
 * @param {import('../field-model.js').FormatProblem[]} problems - Problems from formatProblems().
 * @returns {void}
 * @remarks The message is an alert tied to its control (aria-describedby), so
 * a screen reader announces it and reads it again on the control.
 * @example
 * showFormatProblems(container, fields, formatProblems(fields, readMetadataInputs(container)));
 */
export function showFormatProblems(container, fields, problems) {
  const byKey = new Map(problems.map((p) => [p.key, p.message]));
  const keys = new Set(fields.map((f) => f.key));
  for (const control of container.querySelectorAll('[data-field]')) {
    const key = control.dataset.field;
    if (!keys.has(key)) continue;
    const wrapper = control.closest('.form-field');
    wrapper.querySelector('.field-error')?.remove();
    const message = byKey.get(key);
    wrapper.classList.toggle('field-invalid', Boolean(message));
    if (!message) {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
      continue;
    }
    const error = document.createElement('p');
    error.className = 'field-error';
    error.id = `${control.id}-error`;
    error.setAttribute('role', 'alert');
    error.textContent = message;
    wrapper.appendChild(error);
    control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', error.id);
  }
}

/**
 * Builds the toast text shown when a save is blocked by missing fields.
 *
 * @param {string[]} missingLabels - Labels returned by missingRequired().
 * @returns {string} Names up to two fields; for three or more, gives a count
 *   so the message fits on a phone screen.
 * @example
 * missingMessage(['Sampler(s)']); // 'Fill in before saving: Sampler(s)'
 */
export function missingMessage(missingLabels) {
  if (missingLabels.length <= 2) return `Fill in before saving: ${missingLabels.join(', ')}`;
  return `Fill in ${missingLabels.length} required fields (marked in red)`;
}

/**
 * The date and time and the metadata of a sample form, as typed.
 *
 * @typedef {{ scannedAt: string, metadata: Record<string, string> }} SampleEntries
 */

/**
 * Reads a sample form's entries without checking them, for a draft.
 *
 * @param {HTMLElement} container - Element previously filled by renderMetadataInputs.
 * @param {HTMLInputElement} datetimeInput - The form's datetime-local input.
 * @returns {SampleEntries} The entries.
 * @example
 * saveDraft(hash, readSampleEntries(container, datetimeInput));
 */
export function readSampleEntries(container, datetimeInput) {
  return { scannedAt: datetimeInput.value, metadata: readMetadataInputs(container) };
}

/**
 * Checks sample entries read back from a stored draft.
 *
 * @param {unknown} state - Draft state from storage.
 * @returns {SampleEntries|null} The entries with only string metadata values,
 *   or null when the draft is damaged.
 * @example
 * const entries = sampleEntriesFromDraft(readFormDraft()?.state);
 */
export function sampleEntriesFromDraft(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const { scannedAt, metadata } = /** @type {Record<string, unknown>} */ (state);
  if (typeof scannedAt !== 'string' || !metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const strings = Object.entries(metadata).filter(([, value]) => typeof value === 'string');
  return { scannedAt, metadata: Object.fromEntries(strings) };
}

/**
 * Reads a sample form and reports what blocks saving.
 *
 * @param {HTMLElement} container - Element previously filled by renderMetadataInputs.
 * @param {import('../field-model.js').FieldDef[]} fields - Fields in the container.
 * @param {HTMLInputElement} datetimeInput - The form's datetime-local input.
 * @returns {{ scannedAt: string, metadata: Record<string, string> }|null} The values to
 *   save, or null when the save is blocked (an error toast says why).
 * @remarks The date and time can be empty: the iOS and Android pickers have a
 * Clear button. Missing fields are highlighted, and values with the wrong
 * format get a message under the field, on every call.
 * @example
 * const values = readSampleForm(container, fields, document.getElementById('sample-datetime'));
 * if (values) await createSample(projectId, { sampleId, ...values });
 */
export function readSampleForm(container, fields, datetimeInput) {
  const scannedAt = datetimeInput.value;
  const metadata = readMetadataInputs(container);
  const missing = missingRequired(fields, metadata);
  const problems = formatProblems(fields, metadata);
  flagMissing(container, fields, missing);
  showFormatProblems(container, fields, problems);
  if (!scannedAt) {
    showToast('Set the date and time before saving.', 'error');
    return null;
  }
  if (missing.length > 0) {
    showToast(missingMessage(missing), 'error');
    return null;
  }
  if (problems.length > 0) {
    showToast(`Fix before saving: ${problems.map((p) => p.label).join(', ')}`, 'error');
    const first = container.querySelector('.form-field.field-invalid');
    if (first && typeof first.scrollIntoView === 'function') first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return null;
  }
  return { scannedAt, metadata };
}

/**
 * Runs a save with its button disabled, and ignores calls made while the
 * button is disabled.
 *
 * @param {HTMLButtonElement} button - The form's submit button.
 * @param {() => Promise<boolean|void>} save - The save. Resolve true when the
 *   form is finished (the view is about to change).
 * @returns {Promise<void>} Resolves when the save settles or the call is ignored.
 * @remarks A second tap on a slow device otherwise stores the record twice.
 * The button stays disabled after a finished save, so a tap that lands before
 * the next view shows is ignored too; the form enables it on its next render.
 * @example
 * form.onsubmit = (e) => {
 *   e.preventDefault();
 *   return submitOnce(saveBtn, async () => { await createSample(projectId, payload); return true; });
 * };
 */
export async function submitOnce(button, save) {
  if (button.disabled) return;
  button.disabled = true;
  let finished = false;
  try {
    finished = (await save()) === true;
  } finally {
    if (!finished) button.disabled = false;
  }
}
