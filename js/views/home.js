// js/views/home.js
// Home view: the project list and the New Project entry points.
import { getAllProjects, getSamplesByProject } from '../db.js';
import { projectSchema } from '../field-model.js';
import { showView, formatDate, clearElement, createElement } from '../ui.js';
import { navigate } from '../app.js';

/**
 * Builds a single project card: a link to the project's dashboard.
 *
 * @param {import('../db.js').Project} project - Project record from the database (v1 or v2).
 * @param {number} sampleCount - Number of samples associated with this project.
 * @returns {HTMLElement} An anchor element populated with project summary data.
 * @remarks A hash link, so the router opens it and the card is reachable by
 * keyboard and announced as a link with no handler of its own.
 */
function buildProjectCard(project, sampleCount) {
  const { title, fields } = projectSchema(project);

  const heading = createElement('h2', {}, title);

  const meta = createElement('p', { className: 'card-meta' },
    `${fields.length} field${fields.length !== 1 ? 's' : ''} | ${sampleCount} sample${sampleCount !== 1 ? 's' : ''}`
  );

  const dateEl = createElement('p', { className: 'card-date' },
    formatDate(project.updatedAt)
  );

  return createElement('a', {
    className: 'card project-card',
    'data-id': project.id,
    href: `#/project/${project.id}`,
  }, [heading, meta, dateEl]);
}

/**
 * Renders the home view: the New Project button in the header and one card
 * per project with its field and sample counts. With no projects, the list
 * is replaced by an empty state that also opens the new project form.
 *
 * @returns {Promise<void>}
 * @example
 * await renderHome();
 */
export async function renderHome() {
  showView('home');

  const actionsContainer = document.getElementById('home-actions');
  const listContainer = document.getElementById('project-list');

  if (actionsContainer) {
    clearElement(actionsContainer);
    const newBtn = createElement('button', { className: 'btn-primary header-action-btn', id: 'new-project-btn' }, '');
    newBtn.innerHTML = '<span class="btn-label-full">New Project</span><span class="btn-label-short">New</span>';
    newBtn.addEventListener('click', () => {
      navigate('#/project/new');
    });
    actionsContainer.appendChild(newBtn);
  }

  const projects = await getAllProjects();
  clearElement(listContainer);

  if (projects.length === 0) {
    // The empty state is itself a New Project button, so a first-time user
    // does not have to find the small header button on a phone.
    const emptyState = createElement('button', {
      type: 'button',
      className: 'empty-state empty-state-cta',
      'aria-label': 'Create your first project',
    }, 'No projects yet. Tap here to create your first project.');
    emptyState.addEventListener('click', () => {
      navigate('#/project/new');
    });
    listContainer.appendChild(emptyState);
    return;
  }

  const sampleCountResults = await Promise.all(
    projects.map(p => getSamplesByProject(p.id))
  );

  for (let i = 0; i < projects.length; i++) {
    const card = buildProjectCard(projects[i], sampleCountResults[i].length);
    listContainer.appendChild(card);
  }
}
