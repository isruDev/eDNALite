// js/views/project-form.js
// Project form: create a project from a preset or from scratch, or edit one.
import { createProjectFromSchema, getProject, updateProjectSchema, getAllProjects } from '../db.js';
import { projectSchema, createCustomField, fieldNameProblem, BUILTIN_FIELDS } from '../field-model.js';
import { PRESETS } from '../templates.js';
import { showView, showToast, clearElement, createElement } from '../ui.js';
import { navigate } from '../app.js';
import { submitOnce, enterMovesToNextField } from './metadata-inputs.js';
import { guardFormState, readFormDraft, confirmLeave } from './unsaved-guard.js';

/**
 * One custom (non-preset) field row in the form. `key` is set for fields
 * loaded from a saved project; renaming changes only the name, so stored
 * sample values stay attached to the key.
 *
 * @typedef {{ name: string, type: 'text'|'checkbox', key?: string }} CustomFieldRow
 */

/**
 * The custom field rows being edited.
 *
 * @type {CustomFieldRow[]}
 */
let _fields = [];

/**
 * The project ID being edited, or null when creating a new project.
 *
 * @type {string|null}
 */
let _editingId = null;

/**
 * Preset the project uses: 'aquatic', 'organismal', or 'custom'.
 *
 * @type {string}
 */
let _templateId = 'custom';

/**
 * Keys of the preset fields currently switched on.
 *
 * @type {Set<string>}
 */
let _presetKeys = new Set();

/**
 * Saved field definitions by key (edit mode), so attributes not shown in the
 * form survive a save.
 *
 * @type {Map<string, import('../field-model.js').FieldDef>}
 */
let _existingFields = new Map();

/** @type {ReadonlyArray<{ id: string, name: string, description: string }>} */
const PICKER_CHOICES = Object.freeze([
  ...Object.values(PRESETS).map((p) => ({ id: p.id, name: p.name, description: p.description })),
  { id: 'custom', name: 'Custom', description: 'Start empty and add your own fields' },
]);

/**
 * Builds a toggle-style button (aria-pressed) used for presets and field chips.
 *
 * @param {string} text - Visible label.
 * @param {boolean} pressed - Whether the toggle is on.
 * @param {string} className - CSS class.
 * @returns {HTMLButtonElement} The button.
 */
function toggleButton(text, pressed, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.setAttribute('aria-pressed', String(pressed));
  btn.textContent = text;
  return btn;
}

/**
 * Renders the Aquatic / Organismal / Custom picker into #preset-picker.
 *
 * @returns {void}
 */
function renderPresetPicker() {
  const container = document.getElementById('preset-picker');
  if (!container) return;
  container.innerHTML = '';
  PICKER_CHOICES.forEach((choice) => {
    const btn = toggleButton('', _templateId === choice.id, 'preset-choice');
    btn.dataset.preset = choice.id;
    const name = document.createElement('strong');
    name.textContent = choice.name;
    const desc = document.createElement('span');
    desc.textContent = choice.description;
    btn.append(name, desc);
    btn.addEventListener('click', () => selectPreset(choice.id));
    container.appendChild(btn);
  });
}

/**
 * Switches the form to a preset and turns all of its fields on.
 *
 * @param {string} id - 'aquatic', 'organismal', or 'custom'.
 * @returns {void}
 */
function selectPreset(id) {
  _templateId = id;
  _presetKeys = new Set((PRESETS[id]?.fields ?? []).map((f) => f.key));
  renderPresetPicker();
  renderPresetFields();
}

/**
 * Renders the always-recorded fields as locked (on, disabled) chips.
 *
 * @returns {void}
 */
function renderBuiltinFields() {
  const container = document.getElementById('builtin-fields');
  if (!container) return;
  container.innerHTML = '';
  BUILTIN_FIELDS.forEach((f) => {
    const chip = toggleButton(f.label, true, 'field-chip field-chip-locked');
    chip.disabled = true;
    chip.title = 'Always recorded';
    container.appendChild(chip);
  });
}

/**
 * Renders one tap-to-toggle chip per field of the current preset.
 *
 * @returns {void}
 */
function renderPresetFields() {
  const container = document.getElementById('preset-fields');
  if (!container) return;
  container.innerHTML = '';
  const presetFields = PRESETS[_templateId]?.fields ?? [];
  const section = document.getElementById('preset-section');
  if (section) section.hidden = presetFields.length === 0;
  presetFields.forEach((f) => {
    const chip = toggleButton(f.label, _presetKeys.has(f.key), 'field-chip');
    chip.dataset.key = f.key;
    chip.addEventListener('click', () => {
      if (_presetKeys.has(f.key)) _presetKeys.delete(f.key);
      else _presetKeys.add(f.key);
      chip.setAttribute('aria-pressed', String(_presetKeys.has(f.key)));
    });
    container.appendChild(chip);
  });
}

/**
 * Builds the project's field definitions from the form state: switched-on
 * preset fields in preset order, then custom fields in list order.
 *
 * @returns {import('../field-model.js').FieldDef[]} Fields to save.
 * @remarks Custom rows keep their saved key (so stored values stay attached
 * through renames); new rows get a fresh key from createCustomField. The form
 * offers only text and checkbox, so a saved number or pick-list field (from an
 * imported template) shows as text and keeps its saved type unless the user
 * switches it to a checkbox.
 */
function buildSchemaFields() {
  const preset = (PRESETS[_templateId]?.fields ?? []).filter((f) => _presetKeys.has(f.key));
  const custom = _fields
    .map((row) => ({ ...row, name: row.name.trim() }))
    .filter((row) => row.name)
    .map((row) => {
      const saved = row.key ? _existingFields.get(row.key) : undefined;
      const base = saved ?? createCustomField(row.name, row.type);
      const type = saved && saved.type !== 'checkbox' && row.type === 'text' ? saved.type : row.type;
      return { ...base, key: row.key ?? base.key, label: row.name, type };
    });
  return [...preset.map((f) => ({ ...f })), ...custom];
}

/**
 * Returns a new array with a blank text field row appended.
 *
 * @param {CustomFieldRow[]} fields - Current rows.
 * @returns {CustomFieldRow[]} New array ending with an empty text row.
 * @example
 * addField([]); // [{ name: '', type: 'text' }]
 */
export function addField(fields) {
  return [...fields, { name: '', type: 'text' }];
}

/**
 * Returns a new array with the row at the given index removed.
 *
 * @param {CustomFieldRow[]} fields - Current rows.
 * @param {number} index - Zero-based index of the row to remove.
 * @returns {CustomFieldRow[]} New array without the removed row.
 * @example
 * removeField([{ name: 'A', type: 'text' }, { name: 'B', type: 'text' }], 0); // [{ name: 'B', type: 'text' }]
 */
export function removeField(fields, index) {
  return fields.filter((_, i) => i !== index);
}

/**
 * Returns a new array with the row at index swapped with the row above it.
 * If index is 0, returns an unchanged copy.
 *
 * @param {CustomFieldRow[]} fields - Current rows.
 * @param {number} index - Zero-based index of the row to move up.
 * @returns {CustomFieldRow[]} New array with the swap applied.
 * @example
 * moveFieldUp([a, b], 1); // [b, a]
 */
export function moveFieldUp(fields, index) {
  if (index === 0) return [...fields];
  const result = [...fields];
  [result[index - 1], result[index]] = [result[index], result[index - 1]];
  return result;
}

/**
 * Returns a new array with the row at index swapped with the row below it.
 * If index is the last position, returns an unchanged copy.
 *
 * @param {CustomFieldRow[]} fields - Current rows.
 * @param {number} index - Zero-based index of the row to move down.
 * @returns {CustomFieldRow[]} New array with the swap applied.
 * @example
 * moveFieldDown([a, b], 0); // [b, a]
 */
export function moveFieldDown(fields, index) {
  if (index >= fields.length - 1) return [...fields];
  const result = [...fields];
  [result[index], result[index + 1]] = [result[index + 1], result[index]];
  return result;
}

/**
 * Reads the custom field rows shown in #field-list.
 *
 * @returns {CustomFieldRow[]} One row per field, in list order.
 */
function readFieldRows() {
  const rows = document.querySelectorAll('#field-list .field-row');
  return Array.from(rows).map(row => {
    const input = row.querySelector('input');
    const typeBtn = row.querySelector('.btn-field-type');
    /** @type {CustomFieldRow} */
    const field = {
      name: input.value,
      type: typeBtn && typeBtn.dataset.fieldType === 'checkbox' ? 'checkbox' : 'text',
    };
    if (row.dataset.key) field.key = row.dataset.key;
    return field;
  });
}

/**
 * Syncs current input values from the DOM back into the _fields array.
 * Must be called before any reorder/remove operation to preserve typed-but-not-blurred values.
 *
 * @returns {void}
 */
function syncFieldsFromDOM() {
  _fields = readFieldRows();
}

/**
 * The project form's entries, as stored in a draft.
 *
 * @typedef {object} ProjectFormState
 * @property {string} title - Title as typed.
 * @property {string} templateId - 'aquatic', 'organismal', or 'custom'.
 * @property {string[]} presetKeys - Switched-on preset field keys, sorted.
 * @property {CustomFieldRow[]} fields - Custom field rows in list order.
 */

/**
 * Reads the project form's entries from the page.
 *
 * @returns {ProjectFormState} The entries.
 * @remarks Reads only; it changes no module state, because the unsaved-input
 * check calls it at any time.
 */
function readProjectState() {
  return {
    title: document.getElementById('project-title-input').value,
    templateId: _templateId,
    presetKeys: [..._presetKeys].sort(),
    fields: readFieldRows(),
  };
}

/**
 * Checks project form entries read back from a stored draft.
 *
 * @param {unknown} state - Draft state from storage.
 * @returns {ProjectFormState|null} The entries, or null when the draft is
 *   damaged. Preset keys not in the preset are dropped, and a row key that is
 *   not a saved field of this project is dropped (the row gets a new key).
 */
function projectStateFromDraft(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const { title, templateId, presetKeys, fields } = /** @type {Record<string, unknown>} */ (state);
  if (typeof title !== 'string' || typeof templateId !== 'string') return null;
  if (!PICKER_CHOICES.some((c) => c.id === templateId)) return null;
  if (!Array.isArray(presetKeys) || !Array.isArray(fields)) return null;
  const presetFieldKeys = new Set((PRESETS[templateId]?.fields ?? []).map((f) => f.key));
  /** @type {CustomFieldRow[]} */
  const rows = [];
  for (const row of fields) {
    if (!row || typeof row.name !== 'string' || (row.type !== 'text' && row.type !== 'checkbox')) return null;
    /** @type {CustomFieldRow} */
    const restored = { name: row.name, type: row.type };
    if (typeof row.key === 'string' && _existingFields.has(row.key)) restored.key = row.key;
    rows.push(restored);
  }
  return {
    title,
    templateId,
    presetKeys: presetKeys.filter((k) => typeof k === 'string' && presetFieldKeys.has(k)),
    fields: rows,
  };
}

/**
 * The guard of the form on screen, or null before the first render.
 *
 * @type {import('./unsaved-guard.js').GuardedForm|null}
 */
let _guarded = null;

/**
 * Renders the field list into #field-list based on the current _fields state.
 * Attaches up/down/remove handlers to each row.
 *
 * @returns {void}
 */
function renderFieldList() {
  const container = document.getElementById('field-list');
  if (!container) return;
  clearElement(container);

  _fields.forEach((fieldObj, index) => {
    const typeBtn = createElement('button', {
      type: 'button',
      className: `btn-icon btn-field-type ${fieldObj.type === 'checkbox' ? 'field-type-checkbox' : 'field-type-text'}`,
      'aria-label': 'Toggle field type',
    }, fieldObj.type === 'checkbox' ? '\u2611' : 'Aa');
    typeBtn.dataset.fieldType = fieldObj.type;
    typeBtn.addEventListener('click', () => {
      syncFieldsFromDOM();
      _fields[index] = {
        ..._fields[index],
        type: _fields[index].type === 'checkbox' ? 'text' : 'checkbox',
      };
      renderFieldList();
    });

    const input = createElement('input', {
      type: 'text',
      placeholder: 'Field name (e.g., Collector)',
      'aria-label': 'Field name',
      autocomplete: 'off',
      enterkeyhint: 'done',
    }, '');
    input.value = fieldObj.name;

    const upBtn = createElement('button', {
      type: 'button',
      className: 'btn-icon btn-move-up',
      'aria-label': 'Move field up',
    }, '↑');
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', () => {
      syncFieldsFromDOM();
      _fields = moveFieldUp(_fields, index);
      renderFieldList();
    });

    const downBtn = createElement('button', {
      type: 'button',
      className: 'btn-icon btn-move-down',
      'aria-label': 'Move field down',
    }, '↓');
    downBtn.disabled = index === _fields.length - 1;
    downBtn.addEventListener('click', () => {
      syncFieldsFromDOM();
      _fields = moveFieldDown(_fields, index);
      renderFieldList();
    });

    const removeBtn = createElement('button', {
      type: 'button',
      className: 'btn-icon btn-remove-field',
      'aria-label': 'Remove field',
    }, '×');
    removeBtn.addEventListener('click', () => {
      syncFieldsFromDOM();
      _fields = removeField(_fields, index);
      renderFieldList();
    });

    const row = createElement('div', { className: 'field-row' }, [
      typeBtn, input, upBtn, downBtn, removeBtn,
    ]);
    if (fieldObj.key) row.dataset.key = fieldObj.key;
    container.appendChild(row);
    setFieldNameError(row, input, fieldNameProblem(fieldObj.name));

    /**
     * Stores the typed name and shows or clears its error at once.
     *
     * @param {Event} e - The input event of the name input.
     * @returns {void}
     */
    const onNameInput = (e) => {
      _fields[index] = { ..._fields[index], name: e.target.value };
      setFieldNameError(row, input, fieldNameProblem(e.target.value));
    };
    input.addEventListener('input', onNameInput);
  });
}

/**
 * Shows a message under a custom field row, or removes it.
 *
 * @param {HTMLElement} row - The .field-row element.
 * @param {HTMLInputElement} input - The row's name input.
 * @param {string|null} message - Text to show, or null to clear.
 * @returns {void}
 * @remarks The message is an alert tied to the input (aria-describedby), so a
 * screen reader announces it and reads it again on the input.
 */
function setFieldNameError(row, input, message) {
  const next = row.nextElementSibling;
  if (next && next.classList.contains('field-error')) next.remove();
  if (!message) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    return;
  }
  const id = `field-name-error-${[...row.parentElement.children].indexOf(row)}`;
  const error = createElement('p', { className: 'field-error', id, role: 'alert' }, message);
  row.after(error);
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', id);
}

/**
 * Shows a validation message under the title input, or clears it.
 *
 * @param {string|null} message - Text to show, or null to clear the error.
 * @returns {void}
 * @remarks The message is an alert tied to the input (aria-describedby), so
 * a screen reader announces it and reads it again on the input.
 */
function setTitleError(message) {
  const titleInput = document.getElementById('project-title-input');
  const existing = document.getElementById('title-error');
  if (existing) existing.remove();
  if (!message) {
    titleInput.removeAttribute('aria-invalid');
    titleInput.removeAttribute('aria-describedby');
    return;
  }
  const errorEl = createElement('p', { className: 'error-message', id: 'title-error', role: 'alert' }, message);
  titleInput.insertAdjacentElement('afterend', errorEl);
  titleInput.setAttribute('aria-invalid', 'true');
  titleInput.setAttribute('aria-describedby', 'title-error');
}

/**
 * Validates and saves the form, for both create and edit modes.
 *
 * The title must be non-empty and not used by another project
 * (case-insensitive). On success, opens the project dashboard.
 *
 * @returns {Promise<boolean>} True when the project was saved; false when the
 *   save was blocked or failed (the form says why).
 */
async function saveProject() {
  syncFieldsFromDOM();

  const title = document.getElementById('project-title-input').value.trim();
  if (!title) {
    setTitleError('Project title is required.');
    return false;
  }

  const allProjects = await getAllProjects();
  const duplicate = allProjects.some((p) =>
    p.id !== _editingId && projectSchema(p).title.toLowerCase() === title.toLowerCase());
  if (duplicate) {
    setTitleError('A project with this name already exists.');
    return false;
  }
  setTitleError(null);

  if (_fields.some((row) => fieldNameProblem(row.name))) {
    renderFieldList();
    document.querySelector('#field-list [aria-invalid="true"]')?.focus();
    showToast('Fix the field names marked in red, then tap Save Project again.', 'error');
    return false;
  }

  const schema = { title, templateId: _templateId, fields: buildSchemaFields() };

  let savedId = _editingId;
  try {
    if (_editingId) await updateProjectSchema(_editingId, schema);
    else savedId = (await createProjectFromSchema(schema)).id;
  } catch (err) {
    showToast('Project not saved. Check the free storage on this device, then tap Save Project again.', 'error');
    console.error('Project save error:', err);
    return false;
  }
  _guarded?.saved();
  showToast(_editingId ? 'Project updated.' : 'Project created.');
  navigate(`#/project/${savedId}`);
  return true;
}

/**
 * Renders the project create/edit form view.
 *
 * When projectId is provided, loads the existing project and populates the form
 * for editing. When omitted, renders a blank form for creation.
 *
 * @param {string} [projectId] - UUID of the project to edit. Omit for create mode.
 * @returns {Promise<void>}
 * @remarks The form elements stay in the page between visits, so handlers
 * are assigned (onclick, onsubmit), never added: a second render replaces them.
 * The form is guarded: Back with changed entries asks first, and a draft
 * brings the entries back after a page reload. The draft is dropped on a save
 * and on Discard.
 * @example
 * await renderProjectForm();          // new project
 * await renderProjectForm('abc-123'); // edit
 */
export async function renderProjectForm(projectId) {
  showView('project-form');

  _fields = [];
  _editingId = projectId ?? null;
  _templateId = 'custom';
  _presetKeys = new Set();
  _existingFields = new Map();

  document.getElementById('form-title').textContent = projectId ? 'Edit Project' : 'New Project';

  let loadedTitle = '';
  if (projectId) {
    const project = await getProject(projectId);
    if (!project) {
      showToast('Project not found', 'error');
      navigate('#/');
      return;
    }
    const schema = projectSchema(project);
    loadedTitle = schema.title;
    _templateId = schema.templateId ?? 'custom';
    const presetKeys = new Set((PRESETS[_templateId]?.fields ?? []).map((f) => f.key));
    schema.fields.forEach((f) => _existingFields.set(f.key, f));
    _presetKeys = new Set(schema.fields.filter((f) => presetKeys.has(f.key)).map((f) => f.key));
    _fields = schema.fields
      .filter((f) => !presetKeys.has(f.key))
      .map((f) => ({ name: f.label, type: f.type === 'checkbox' ? 'checkbox' : 'text', key: f.key }));
  }

  document.getElementById('form-back-btn').onclick = async () => {
    if (await confirmLeave()) navigate(projectId ? `#/project/${projectId}` : '#/');
  };

  document.getElementById('add-field-btn').onclick = () => {
    syncFieldsFromDOM();
    _fields = addField(_fields);
    renderFieldList();
  };

  const form = document.getElementById('project-form');
  const saveBtn = document.getElementById('save-project-btn');
  saveBtn.disabled = false;
  enterMovesToNextField(form);
  form.onsubmit = (event) => {
    event.preventDefault();
    return submitOnce(saveBtn, saveProject);
  };

  document.getElementById('project-title-input').value = loadedTitle;
  setTitleError(null);
  const picker = document.getElementById('preset-picker');
  picker.hidden = Boolean(projectId);
  renderPresetPicker();
  renderBuiltinFields();
  renderPresetFields();
  renderFieldList();

  // A draft left by a reload or by Keep editing replaces the loaded values.
  const draft = readFormDraft();
  const restored = draft ? projectStateFromDraft(draft.state) : null;
  const baseline = restored ? draft.baseline : readProjectState();
  if (restored) {
    document.getElementById('project-title-input').value = restored.title;
    _templateId = restored.templateId;
    _presetKeys = new Set(restored.presetKeys);
    _fields = restored.fields;
    renderPresetPicker();
    renderPresetFields();
    renderFieldList();
  }

  _guarded = guardFormState({
    root: document.querySelector('[data-view="project-form"]'),
    read: readProjectState,
    baseline,
    title: projectId ? 'Discard your changes?' : 'Discard this project?',
    message: projectId ? 'Your changes to this project will be lost.' : 'Your entries will be lost.',
  });
}
