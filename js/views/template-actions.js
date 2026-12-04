// js/views/template-actions.js
// Dashboard actions: share a project's template file, copy its metadata summary.
import { showToast } from '../ui.js';
import { shareOrDownload } from '../export.js';
import { sanitizeFilename } from '../util.js';
import { templateToJSON, metadataSummary } from '../template-share.js';
import { SHARE_OUTCOME } from '../file-share.js';
import { askIfDownloadSaved, nameWithoutExtension } from './file-handover.js';

/**
 * Hands the template file to the share sheet, or downloads it.
 *
 * @param {import('../field-model.js').ProjectSchema} schema - Project schema to share.
 * @param {string} name - File name, '<project>_template.json'.
 * @returns {Promise<import('../file-share.js').SHARE_OUTCOME|null>} What
 *   happened to the file, or null when the hand-over failed.
 * @remarks Never rejects: a failure is logged and reported with a toast.
 */
async function handOverTemplate(schema, name) {
  try {
    return await shareOrDownload(templateToJSON(schema), name, 'application/json');
  } catch (err) {
    showToast('Template share failed. Try again, or check storage space for the download.', 'error');
    console.error('Template share error:', err);
    return null;
  }
}

/**
 * Tells whether a hand-over ended in a download, which gives the page no sign
 * whether the file was written.
 *
 * @param {import('../file-share.js').SHARE_OUTCOME|null} outcome - Result of handOverTemplate.
 * @returns {boolean} True for DOWNLOADED and REFUSED_DOWNLOADED.
 */
function endedInDownload(outcome) {
  return outcome === SHARE_OUTCOME.DOWNLOADED || outcome === SHARE_OUTCOME.REFUSED_DOWNLOADED;
}

/**
 * Sends the project's field list as a template file through the share sheet,
 * or downloads it when sharing files is not supported.
 *
 * @param {import('../field-model.js').ProjectSchema} schema - Project schema to share.
 * @returns {Promise<void>} Resolves when the share sheet closes, the hand-over
 *   fails, or the "Did the template file save?" question is answered.
 * @remarks Errors are reported with a toast, never thrown. A download gives
 * no sign that the file was written (a cancelled browser prompt looks the
 * same), so the user is asked (askIfDownloadSaved) and only "Yes, it saved"
 * says the file saved. Try again hands the file over again inside the tap.
 * @example
 * shareBtn.onclick = () => shareTemplate(projectSchema(project));
 */
export async function shareTemplate(schema) {
  const name = `${sanitizeFilename(schema.title)}_template.json`;
  let outcome = await handOverTemplate(schema, name);
  while (endedInDownload(outcome)) {
    const answer = await askIfDownloadSaved({
      title: 'Did the template file save?',
      namePrefix: nameWithoutExtension(name),
      retry: () => handOverTemplate(schema, name),
    });
    if (answer.value === 'yes') {
      showToast('Template file saved.');
      return;
    }
    outcome = answer.value === 'retry' ? answer.result ?? null : null;
  }
}

/**
 * Copies the project's plain-text metadata summary to the clipboard.
 *
 * @param {import('../field-model.js').ProjectSchema} schema - Project schema to describe.
 * @returns {Promise<void>} Resolves after the copy succeeds or the error toast shows.
 * @remarks Errors are reported with a toast, never thrown.
 * @example
 * copyBtn.onclick = () => copySummary(projectSchema(project));
 */
export async function copySummary(schema) {
  try {
    await navigator.clipboard.writeText(metadataSummary(schema));
    showToast('Summary copied');
  } catch (err) {
    showToast('Copy failed. Allow clipboard access for this site, then try again.', 'error');
    console.error('Summary copy error:', err);
  }
}
