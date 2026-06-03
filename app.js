(function () {
  'use strict';

  const STORAGE_KEY = 'taskapp_data';
  const THEME_KEY = 'taskapp_theme';
  const PROGRESS_RADIUS = 42;
  const PROGRESS_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RADIUS;

  let state = {
    tasks: [],
    filter: 'all',
    editingId: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const els = {
    themeToggle: $('#themeToggle'),
    todayDate: $('#todayDate'),
    dailyProgressWrap: $('#dailyProgressWrap'),
    oneTimeProgressWrap: $('#oneTimeProgressWrap'),
    dailyProgressFill: $('#dailyProgressFill'),
    oneTimeProgressFill: $('#oneTimeProgressFill'),
    dailyProgressValue: $('#dailyProgressValue'),
    oneTimeProgressValue: $('#oneTimeProgressValue'),
    dailySection: $('#dailySection'),
    oneTimeSection: $('#oneTimeSection'),
    dailyTaskList: $('#dailyTaskList'),
    oneTimeTaskList: $('#oneTimeTaskList'),
    emptyState: $('#emptyState'),
    filterEmpty: $('#filterEmpty'),
    addBtn: $('#addBtn'),
    taskModal: $('#taskModal'),
    taskForm: $('#taskForm'),
    modalTitle: $('#modalTitle'),
    closeModal: $('#closeModal'),
    cancelBtn: $('#cancelBtn'),
    deleteBtn: $('#deleteBtn'),
    taskTitle: $('#taskTitle'),
    taskNotes: $('#taskNotes'),
    taskDueDate: $('#taskDueDate'),
    dueDateField: $('#dueDateField')
  };

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatDisplayDate(iso) {
    const date = parseISO(iso);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const target = new Date(date);
    target.setHours(0, 0, 0, 0);

    if (target.getTime() === today.getTime()) return 'Today';
    if (target.getTime() === tomorrow.getTime()) return 'Tomorrow';

    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined
    });
  }

  function isOverdue(iso) {
    if (!iso) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = parseISO(iso);
    due.setHours(0, 0, 0, 0);
    return due < today;
  }

  function isToday(iso) {
    return iso === todayISO();
  }

  function isDailyTask(task) {
    return task.type === 'daily';
  }

  function isTaskDone(task) {
    if (isDailyTask(task)) return task.completedForDate === todayISO();
    return !!task.done;
  }

  function normalizeTask(task, index) {
    if (!task.type) task.type = 'one-time';
    if (typeof task.order !== 'number') task.order = task.createdAt || index;
    return task;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        state.tasks = Array.isArray(data.tasks)
          ? data.tasks.map(normalizeTask)
          : [];
      }
    } catch {
      state.tasks = [];
    }

    const theme = localStorage.getItem(THEME_KEY);
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.setAttribute('data-theme', theme);
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks: state.tasks }));
  }

  function saveTheme(theme) {
    localStorage.setItem(THEME_KEY, theme);
    document.documentElement.setAttribute('data-theme', theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    saveTheme(current === 'dark' ? 'light' : 'dark');
  }

  function passesFilter(task) {
    if (state.filter === 'done') return isTaskDone(task);
    return true;
  }

  function sortTasks(tasks) {
    return [...tasks].sort((a, b) => {
      const doneA = isTaskDone(a);
      const doneB = isTaskDone(b);
      if (doneA !== doneB) return doneA ? 1 : -1;

      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;

      if (!isDailyTask(a) && a.dueDate && b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function getTasksByType(type) {
    return sortTasks(state.tasks.filter((t) => t.type === type && passesFilter(t)));
  }

  function updateProgressRing(wrapEl, fillEl, valueEl, tasks) {
    const total = tasks.length;
    if (total === 0) {
      wrapEl.hidden = true;
      return;
    }

    wrapEl.hidden = false;
    const done = tasks.filter((t) => isTaskDone(t)).length;
    const pct = done / total;
    fillEl.style.strokeDashoffset = PROGRESS_CIRCUMFERENCE * (1 - pct);
    valueEl.textContent = `${done}/${total}`;
  }

  function renderHeader() {
    els.todayDate.textContent = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });

    const dailyAll = state.tasks.filter((t) => isDailyTask(t));
    const oneTimeAll = state.tasks.filter((t) => !isDailyTask(t));

    updateProgressRing(
      els.dailyProgressWrap,
      els.dailyProgressFill,
      els.dailyProgressValue,
      dailyAll
    );
    updateProgressRing(
      els.oneTimeProgressWrap,
      els.oneTimeProgressFill,
      els.oneTimeProgressValue,
      oneTimeAll
    );
  }

  function createTaskItem(task) {
    const done = isTaskDone(task);
    const li = document.createElement('li');
    li.className = 'task-item' + (done ? ' done' : '');
    li.dataset.id = task.id;
    li.dataset.type = task.type;

    const dragHandle = document.createElement('button');
    dragHandle.type = 'button';
    dragHandle.className = 'task-drag-handle';
    dragHandle.setAttribute('aria-label', 'Drag to reorder');
    dragHandle.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
    bindDragEvents(dragHandle, li);

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'task-check';
    checkBtn.setAttribute('aria-label', done ? 'Mark incomplete' : 'Mark complete');
    checkBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 13l4 4L19 7"/></svg>';
    checkBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDone(task.id);
    });

    const body = document.createElement('div');
    body.className = 'task-body';

    const title = document.createElement('p');
    title.className = 'task-title';
    title.textContent = task.title;

    body.appendChild(title);

    if (!isDailyTask(task) && (task.dueDate || task.notes)) {
      const meta = document.createElement('div');
      meta.className = 'task-meta';

      if (task.dueDate) {
        const dueBadge = document.createElement('span');
        let dueClass = 'badge badge-due';
        if (!done && isOverdue(task.dueDate)) dueClass += ' overdue';
        else if (isToday(task.dueDate)) dueClass += ' today';
        dueBadge.className = dueClass;
        dueBadge.textContent = formatDisplayDate(task.dueDate);
        meta.appendChild(dueBadge);
      }

      body.appendChild(meta);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'task-edit-btn';
    editBtn.setAttribute('aria-label', 'Edit task');
    editBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>';
    editBtn.addEventListener('click', () => openEditModal(task.id));

    li.appendChild(dragHandle);
    li.appendChild(checkBtn);
    li.appendChild(body);
    li.appendChild(editBtn);

    return li;
  }

  function renderTaskSection(listEl, tasks) {
    listEl.innerHTML = '';
    tasks.forEach((task) => listEl.appendChild(createTaskItem(task)));
  }

  function renderTasks() {
    const hasAnyTasks = state.tasks.length > 0;
    const dailyTasks = getTasksByType('daily');
    const oneTimeTasks = getTasksByType('one-time');
    const hasVisibleTasks = dailyTasks.length > 0 || oneTimeTasks.length > 0;

    renderTaskSection(els.dailyTaskList, dailyTasks);
    renderTaskSection(els.oneTimeTaskList, oneTimeTasks);

    els.dailySection.hidden = dailyTasks.length === 0;
    els.oneTimeSection.hidden = oneTimeTasks.length === 0;

    els.emptyState.hidden = hasAnyTasks;
    els.filterEmpty.hidden = !(hasAnyTasks && state.filter === 'done' && !hasVisibleTasks);

    renderHeader();
  }

  function toggleDone(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;

    if (isDailyTask(task)) {
      task.completedForDate = task.completedForDate === todayISO() ? null : todayISO();
    } else {
      task.done = !task.done;
      task.completedAt = task.done ? Date.now() : null;
    }

    save();
    renderTasks();
  }

  function getSelectedTaskType() {
    const checked = document.querySelector('input[name="taskType"]:checked');
    return checked ? checked.value : 'one-time';
  }

  function updateTaskTypeUI() {
    els.dueDateField.hidden = getSelectedTaskType() === 'daily';
  }

  function openAddModal() {
    state.editingId = null;
    els.modalTitle.textContent = 'New Task';
    els.taskForm.reset();
    document.querySelector('input[name="taskType"][value="one-time"]').checked = true;
    els.deleteBtn.hidden = true;
    updateTaskTypeUI();
    els.taskModal.showModal();
    els.taskTitle.focus();
  }

  function openEditModal(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;

    state.editingId = id;
    els.modalTitle.textContent = 'Edit Task';
    els.taskTitle.value = task.title;
    els.taskNotes.value = task.notes || '';
    els.taskDueDate.value = task.dueDate || '';

    const typeInput = document.querySelector(`input[name="taskType"][value="${task.type || 'one-time'}"]`);
    if (typeInput) typeInput.checked = true;

    updateTaskTypeUI();
    els.deleteBtn.hidden = false;
    els.taskModal.showModal();
    els.taskTitle.focus();
  }

  function closeModal() {
    els.taskModal.close();
    state.editingId = null;
  }

  function handleSubmit(e) {
    e.preventDefault();

    const title = els.taskTitle.value.trim();
    if (!title) return;

    const type = getSelectedTaskType();
    const maxOrder = state.tasks
      .filter((t) => t.type === type)
      .reduce((max, t) => Math.max(max, t.order ?? 0), -1);

    const taskData = {
      title,
      notes: els.taskNotes.value.trim(),
      dueDate: type === 'daily' ? null : (els.taskDueDate.value || null),
      type,
      updatedAt: Date.now()
    };

    if (state.editingId) {
      const task = state.tasks.find((t) => t.id === state.editingId);
      if (task) {
        const wasDaily = isDailyTask(task);
        Object.assign(task, taskData);
        if (wasDaily && !isDailyTask(task)) {
          task.completedForDate = null;
          task.done = false;
        }
        if (!wasDaily && isDailyTask(task)) {
          task.done = false;
          task.completedAt = null;
          task.completedForDate = null;
        }
      }
    } else {
      state.tasks.push({
        id: generateId(),
        ...taskData,
        done: false,
        completedAt: null,
        completedForDate: null,
        order: maxOrder + 1,
        createdAt: Date.now()
      });
    }

    save();
    closeModal();
    renderTasks();
  }

  function deleteTask() {
    if (!state.editingId) return;
    state.tasks = state.tasks.filter((t) => t.id !== state.editingId);
    save();
    closeModal();
    renderTasks();
  }

  function reorderTasks(draggedId, targetId, insertBefore) {
    const dragged = state.tasks.find((t) => t.id === draggedId);
    const target = state.tasks.find((t) => t.id === targetId);
    if (!dragged || !target || dragged.type !== target.type) return;

    const group = state.tasks
      .filter((t) => t.type === dragged.type)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const ids = group.map((t) => t.id).filter((id) => id !== draggedId);
    const targetIdx = ids.indexOf(targetId);
    if (targetIdx === -1) return;

    ids.splice(insertBefore ? targetIdx : targetIdx + 1, 0, draggedId);
    ids.forEach((id, i) => {
      const task = state.tasks.find((t) => t.id === id);
      if (task) task.order = i;
    });

    save();
    renderTasks();
  }

  function bindDragEvents(handle, item) {
    let startY = 0;
    let dragging = false;
    let clone = null;

    function cleanup() {
      if (clone) clone.remove();
      clone = null;
      dragging = false;
      item.classList.remove('dragging');
      item.style.opacity = '';
      $$('.task-item.drag-over').forEach((el) => el.classList.remove('drag-over'));
      document.body.style.userSelect = '';
    }

    function getItemAt(y) {
      clone.style.display = 'none';
      const el = document.elementFromPoint(item.getBoundingClientRect().left + 40, y);
      clone.style.display = '';
      return el ? el.closest('.task-item') : null;
    }

    function onMove(clientY) {
      if (!dragging || !clone) return;
      clone.style.transform = `translateY(${clientY - startY}px)`;
      const over = getItemAt(clientY);
      $$('.task-item.drag-over').forEach((el) => el.classList.remove('drag-over'));
      if (over && over !== item && over.dataset.type === item.dataset.type) {
        over.classList.add('drag-over');
      }
    }

    function onEnd(clientY) {
      if (!dragging) return;
      const over = getItemAt(clientY);
      if (over && over !== item && over.dataset.type === item.dataset.type) {
        const rect = over.getBoundingClientRect();
        reorderTasks(item.dataset.id, over.dataset.id, clientY < rect.top + rect.height / 2);
      }
      cleanup();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    }

    function onPointerMove(e) {
      e.preventDefault();
      onMove(e.clientY);
    }

    function onPointerUp(e) {
      onEnd(e.clientY);
    }

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      startY = e.clientY;

      clone = item.cloneNode(true);
      clone.classList.add('dragging');
      const rect = item.getBoundingClientRect();
      clone.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;z-index:100;pointer-events:none;`;
      document.body.appendChild(clone);

      item.classList.add('dragging');
      item.style.opacity = '0.3';
      document.body.style.userSelect = 'none';
      handle.setPointerCapture(e.pointerId);

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    });
  }

  function bindEvents() {
    els.themeToggle.addEventListener('click', toggleTheme);
    els.addBtn.addEventListener('click', openAddModal);
    els.closeModal.addEventListener('click', closeModal);
    els.cancelBtn.addEventListener('click', closeModal);
    els.deleteBtn.addEventListener('click', deleteTask);
    els.taskForm.addEventListener('submit', handleSubmit);

    $$('input[name="taskType"]').forEach((input) => {
      input.addEventListener('change', updateTaskTypeUI);
    });

    els.taskModal.addEventListener('click', (e) => {
      const rect = els.taskModal.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
        closeModal();
      }
    });

    $$('.filter-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        $$('.filter-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        state.filter = tab.dataset.filter;
        renderTasks();
      });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') renderTasks();
    });
  }

  function init() {
    els.dailyProgressFill.style.strokeDasharray = PROGRESS_CIRCUMFERENCE;
    els.oneTimeProgressFill.style.strokeDasharray = PROGRESS_CIRCUMFERENCE;
    load();
    bindEvents();
    renderTasks();
  }

  init();
})();
