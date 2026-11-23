(() => {
  'use strict';

  const STORAGE_KEY = 'minimal_todo_tasks_v1';
  const CATEGORY_LABELS = {
    work: '工作',
    life: '生活',
  };

  const VALID_STATUSES = ['todo', 'process', 'done'];
  const VALID_PRIORITIES = ['high', 'medium', 'low'];
  const PRIORITY_ORDER = {
    high: 3,
    medium: 2,
    low: 1,
  };
  const PRIORITY_LABELS = {
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };

  // DOM 元素參考
  const dateEl = document.getElementById('current-date');
  const remainingBadgeEl = document.getElementById('remaining-badge');
  const formEl = document.getElementById('todo-form');
  const taskInputEl = document.getElementById('task-input');
  const assigneeInputEl = document.getElementById('assignee-input');
  const prioritySelectEl = document.getElementById('priority-select');
  const columnSelectEl = document.getElementById('column-select');
  const filterBtns = document.querySelectorAll('.filter-btn');
  const countAllEl = document.getElementById('count-all');
  const countWorkEl = document.getElementById('count-work');
  const countLifeEl = document.getElementById('count-life');

  const countTodoEl = document.getElementById('count-todo');
  const countProcessEl = document.getElementById('count-process');
  const countDoneEl = document.getElementById('count-done');

  const listTodoEl = document.getElementById('list-todo');
  const listProcessEl = document.getElementById('list-process');
  const listDoneEl = document.getElementById('list-done');

  const emptyTodoEl = document.getElementById('empty-todo');
  const emptyProcessEl = document.getElementById('empty-process');
  const emptyDoneEl = document.getElementById('empty-done');

  const completedSummaryEl = document.getElementById('completed-summary');
  const clearCompletedBtn = document.getElementById('clear-completed-btn');
  const dropzones = document.querySelectorAll('.column-dropzone');

  // 應用程式狀態
  let tasks = [];
  let currentFilter = 'all';
  let draggedTaskId = null;

  /* =========================================
     LocalStorage 讀寫
     ========================================= */
  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter((item) => item && typeof item.title === 'string' && item.title.trim() !== '')
        .map((item) => {
          let status = 'todo';
          if (VALID_STATUSES.includes(item.status)) {
            status = item.status;
          } else if (item.completed) {
            status = 'done';
          }

          let priority = 'medium';
          if (VALID_PRIORITIES.includes(item.priority)) {
            priority = item.priority;
          }

          return {
            id: typeof item.id === 'string' ? item.id : createId(),
            title: item.title.trim(),
            assignee: typeof item.assignee === 'string' ? item.assignee.trim() : '',
            category: item.category === 'life' ? 'life' : 'work',
            priority,
            status,
            completed: status === 'done',
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          };
        });
    } catch (err) {
      console.warn('無法讀取本地儲存的待辦清單：', err);
      return [];
    }
  }

  function saveTasks(nextTasks) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTasks));
    } catch (err) {
      console.warn('無法寫入本地儲存：', err);
    }
  }

  function createId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  /* =========================================
     狀態更新函式
     ========================================= */
  function sortTasksByPriority(list) {
    return [...list].sort((a, b) => {
      const pA = PRIORITY_ORDER[a.priority] || 2;
      const pB = PRIORITY_ORDER[b.priority] || 2;
      if (pB !== pA) {
        return pB - pA; // High (3) > Medium (2) > Low (1)
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function addTask(title, category, assignee, status = 'todo', priority = 'medium') {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const targetStatus = VALID_STATUSES.includes(status) ? status : 'todo';
    const targetPriority = VALID_PRIORITIES.includes(priority) ? priority : 'medium';
    const newTask = {
      id: createId(),
      title: cleanTitle,
      assignee: (assignee || '').trim(),
      category: category === 'life' ? 'life' : 'work',
      priority: targetPriority,
      status: targetStatus,
      completed: targetStatus === 'done',
      createdAt: Date.now(),
    };

    tasks = [newTask, ...tasks];
    saveTasks(tasks);
    render();
  }

  function moveTask(id, targetStatus, afterId = null) {
    if (!VALID_STATUSES.includes(targetStatus)) return;
    const taskIndex = tasks.findIndex((t) => t.id === id);
    if (taskIndex === -1) return;

    const task = { ...tasks[taskIndex], status: targetStatus, completed: targetStatus === 'done' };
    const remainingTasks = tasks.filter((t) => t.id !== id);

    if (afterId) {
      const afterIndex = remainingTasks.findIndex((t) => t.id === afterId);
      if (afterIndex !== -1) {
        remainingTasks.splice(afterIndex, 0, task);
        tasks = remainingTasks;
        saveTasks(tasks);
        render();
        return;
      }
    }

    // 若無 afterId，將卡片置於該欄位的最後一筆
    let lastColumnIndex = -1;
    for (let i = remainingTasks.length - 1; i >= 0; i--) {
      if (remainingTasks[i].status === targetStatus) {
        lastColumnIndex = i;
        break;
      }
    }

    if (lastColumnIndex !== -1) {
      remainingTasks.splice(lastColumnIndex + 1, 0, task);
    } else {
      remainingTasks.push(task);
    }

    tasks = remainingTasks;
    saveTasks(tasks);
    render();
  }

  function toggleTask(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    // 若當前在 done，切換回 todo；若在 todo 或 process，切換至 done
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    moveTask(id, nextStatus);
  }

  function deleteTask(id) {
    tasks = tasks.filter((task) => task.id !== id);
    saveTasks(tasks);
    render();
  }

  function clearCompleted() {
    tasks = tasks.filter((task) => task.status !== 'done');
    saveTasks(tasks);
    render();
  }

  function setFilter(filter) {
    if (!['all', 'work', 'life'].includes(filter)) return;
    currentFilter = filter;
    render();
  }

  /* =========================================
     DOM 渲染函式
     ========================================= */
  function renderDate() {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat('zh-TW', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(now);
    dateEl.textContent = formatted;
  }

  function createSvgElement(pathMarkup, viewBox) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = pathMarkup;
    return svg;
  }

  function createTaskElement(task) {
    const li = document.createElement('li');
    li.className = `todo-item${task.completed ? ' is-completed' : ''}`;
    li.dataset.id = task.id;
    li.dataset.status = task.status;
    li.dataset.priority = task.priority || 'medium';
    li.draggable = true;

    // --- 上半部：拖曳把手、核取方塊、標題、刪除 ---
    const mainDiv = document.createElement('div');
    mainDiv.className = 'todo-item-main';

    // 拖曳把手圖示
    const dragHandle = document.createElement('span');
    dragHandle.className = 'drag-handle';
    dragHandle.setAttribute('aria-label', '拖曳手柄');
    dragHandle.appendChild(
      createSvgElement(
        '<circle cx="4" cy="4" r="1.5" fill="currentColor"/><circle cx="10" cy="4" r="1.5" fill="currentColor"/><circle cx="4" cy="10" r="1.5" fill="currentColor"/><circle cx="10" cy="10" r="1.5" fill="currentColor"/><circle cx="4" cy="16" r="1.5" fill="currentColor"/><circle cx="10" cy="16" r="1.5" fill="currentColor"/>',
        '0 0 14 20'
      )
    );

    // 勾選按鈕
    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'todo-checkbox';
    checkBtn.dataset.action = 'toggle';
    checkBtn.setAttribute(
      'aria-label',
      task.completed ? `將「${task.title}」標記為未完成` : `將「${task.title}」標記為已完成`
    );
    checkBtn.setAttribute('aria-pressed', String(task.completed));
    checkBtn.appendChild(
      createSvgElement(
        '<path d="M2.2 6L4.8 8.6L9.5 3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        '0 0 12 12'
      )
    );

    // 標題
    const contentDiv = document.createElement('div');
    contentDiv.className = 'todo-content';
    const titleP = document.createElement('p');
    titleP.className = 'todo-title';
    titleP.textContent = task.title;
    contentDiv.appendChild(titleP);

    // 刪除按鈕
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'delete-btn';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.setAttribute('aria-label', `刪除「${task.title}」`);
    deleteBtn.appendChild(
      createSvgElement(
        '<path d="M4 4L10 10M10 4L4 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
        '0 0 14 14'
      )
    );

    mainDiv.appendChild(dragHandle);
    mainDiv.appendChild(checkBtn);
    mainDiv.appendChild(contentDiv);
    mainDiv.appendChild(deleteBtn);

    // --- 下半部：標籤與欄位切換快捷鍵 ---
    const footerDiv = document.createElement('div');
    footerDiv.className = 'todo-item-footer';

    const metaDiv = document.createElement('div');
    metaDiv.className = 'todo-meta';

    // 優先程度 Badge
    const priorityBadge = document.createElement('span');
    priorityBadge.className = `badge badge-priority badge-priority-${task.priority || 'medium'}`;
    priorityBadge.textContent = PRIORITY_LABELS[task.priority] || 'Medium';
    priorityBadge.title = `優先程度：${PRIORITY_LABELS[task.priority] || 'Medium'}`;
    metaDiv.appendChild(priorityBadge);

    const categoryBadge = document.createElement('span');
    categoryBadge.className = `badge badge-${task.category}`;
    categoryBadge.textContent = CATEGORY_LABELS[task.category];
    metaDiv.appendChild(categoryBadge);

    if (task.assignee) {
      const assigneeBadge = document.createElement('span');
      assigneeBadge.className = 'badge badge-assignee';
      assigneeBadge.appendChild(
        createSvgElement(
          '<circle cx="10" cy="6.5" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 16C5.1 13.4 7.3 11.8 10 11.8C12.7 11.8 14.9 13.4 15.5 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
          '0 0 20 20'
        )
      );
      const assigneeText = document.createElement('span');
      assigneeText.textContent = task.assignee;
      assigneeBadge.appendChild(assigneeText);
      metaDiv.appendChild(assigneeBadge);
    }

    footerDiv.appendChild(metaDiv);

    // 快速跨欄切換按鈕 (便於點擊與無障礙操作)
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'card-actions';

    if (task.status === 'todo') {
      const toProcessBtn = document.createElement('button');
      toProcessBtn.type = 'button';
      toProcessBtn.className = 'move-btn';
      toProcessBtn.dataset.action = 'move';
      toProcessBtn.dataset.target = 'process';
      toProcessBtn.textContent = '→ process';
      toProcessBtn.title = '移至 process 進行中';
      actionsDiv.appendChild(toProcessBtn);
    } else if (task.status === 'process') {
      const toTodoBtn = document.createElement('button');
      toTodoBtn.type = 'button';
      toTodoBtn.className = 'move-btn';
      toTodoBtn.dataset.action = 'move';
      toTodoBtn.dataset.target = 'todo';
      toTodoBtn.textContent = '← To-do';
      toTodoBtn.title = '移回 To-do';
      actionsDiv.appendChild(toTodoBtn);

      const toDoneBtn = document.createElement('button');
      toDoneBtn.type = 'button';
      toDoneBtn.className = 'move-btn';
      toDoneBtn.dataset.action = 'move';
      toDoneBtn.dataset.target = 'done';
      toDoneBtn.textContent = '→ done';
      toDoneBtn.title = '移至 done 完成';
      actionsDiv.appendChild(toDoneBtn);
    } else if (task.status === 'done') {
      const toProcessBtn = document.createElement('button');
      toProcessBtn.type = 'button';
      toProcessBtn.className = 'move-btn';
      toProcessBtn.dataset.action = 'move';
      toProcessBtn.dataset.target = 'process';
      toProcessBtn.textContent = '← process';
      toProcessBtn.title = '移回 process';
      actionsDiv.appendChild(toProcessBtn);
    }

    footerDiv.appendChild(actionsDiv);

    li.appendChild(mainDiv);
    li.appendChild(footerDiv);

    // 綁定卡片拖曳事件
    li.addEventListener('dragstart', (e) => {
      draggedTaskId = task.id;
      e.dataTransfer.setData('text/plain', task.id);
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => {
        li.classList.add('is-dragging');
      }, 0);
    });

    li.addEventListener('dragend', () => {
      draggedTaskId = null;
      li.classList.remove('is-dragging');
      dropzones.forEach((dz) => dz.classList.remove('is-drag-over'));
    });

    return li;
  }

  function getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll('.todo-item:not(.is-dragging)')];
    return draggableElements.reduce(
      (closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          return { offset: offset, element: child };
        } else {
          return closest;
        }
      },
      { offset: Number.NEGATIVE_INFINITY }
    ).element;
  }

  function renderColumn(status, columnTasks, listEl, emptyEl) {
    listEl.textContent = '';
    if (columnTasks.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    const fragment = document.createDocumentFragment();
    columnTasks.forEach((task) => {
      fragment.appendChild(createTaskElement(task));
    });
    listEl.appendChild(fragment);
  }

  function render() {
    const totalCount = tasks.length;
    const workCount = tasks.filter((t) => t.category === 'work').length;
    const lifeCount = tasks.filter((t) => t.category === 'life').length;
    const completedCount = tasks.filter((t) => t.status === 'done').length;
    const remainingCount = totalCount - completedCount;

    const todoCount = tasks.filter((t) => t.status === 'todo').length;
    const processCount = tasks.filter((t) => t.status === 'process').length;
    const doneCount = tasks.filter((t) => t.status === 'done').length;

    // 頂部與底部計數
    remainingBadgeEl.textContent = `剩餘 ${remainingCount} 項`;
    countAllEl.textContent = String(totalCount);
    countWorkEl.textContent = String(workCount);
    countLifeEl.textContent = String(lifeCount);

    countTodoEl.textContent = String(todoCount);
    countProcessEl.textContent = String(processCount);
    countDoneEl.textContent = String(doneCount);

    completedSummaryEl.textContent = `已完成 ${completedCount} / ${totalCount} 項`;
    clearCompletedBtn.disabled = completedCount === 0;

    // 更新篩選按鈕狀態
    filterBtns.forEach((btn) => {
      const isActive = btn.dataset.filter === currentFilter;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });

    // 篩選可見任務
    const visibleTasks =
      currentFilter === 'all'
        ? tasks
        : tasks.filter((t) => t.category === currentFilter);

    // 分別渲染三個欄位（按優先程度 High > Medium > Low 排序）
    renderColumn(
      'todo',
      sortTasksByPriority(visibleTasks.filter((t) => t.status === 'todo')),
      listTodoEl,
      emptyTodoEl
    );
    renderColumn(
      'process',
      sortTasksByPriority(visibleTasks.filter((t) => t.status === 'process')),
      listProcessEl,
      emptyProcessEl
    );
    renderColumn(
      'done',
      sortTasksByPriority(visibleTasks.filter((t) => t.status === 'done')),
      listDoneEl,
      emptyDoneEl
    );
  }

  /* =========================================
     事件監聽綁定
     ========================================= */
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = taskInputEl.value;
    const assignee = assigneeInputEl.value;
    const selectedCategory =
      formEl.querySelector('input[name="category"]:checked')?.value || 'work';
    const targetStatus = columnSelectEl?.value || 'todo';
    const selectedPriority = prioritySelectEl?.value || 'medium';

    if (!title.trim()) {
      taskInputEl.focus();
      return;
    }

    addTask(title, selectedCategory, assignee, targetStatus, selectedPriority);
    taskInputEl.value = '';
    assigneeInputEl.value = '';
    taskInputEl.focus();
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setFilter(btn.dataset.filter);
    });
  });

  // 看板拖放區域事件綁定 (Drag and Drop)
  dropzones.forEach((dropzone) => {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropzone.classList.add('is-drag-over');
    });

    dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-drag-over');
    });

    dropzone.addEventListener('dragleave', (e) => {
      if (!dropzone.contains(e.relatedTarget)) {
        dropzone.classList.remove('is-drag-over');
      }
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-drag-over');
      const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
      const targetStatus = dropzone.dataset.status;

      if (!taskId || !targetStatus) return;

      const listContainer = dropzone.querySelector('.todo-list');
      const afterElement = getDragAfterElement(listContainer, e.clientY);
      const afterId = afterElement ? afterElement.dataset.id : null;

      moveTask(taskId, targetStatus, afterId);
    });
  });

  // 委派點擊事件處理（核取方塊、刪除、跨欄移動按鈕）
  document.getElementById('kanban-board').addEventListener('click', (event) => {
    const actionBtn = event.target.closest('button[data-action]');
    if (!actionBtn) return;

    const itemEl = actionBtn.closest('.todo-item');
    if (!itemEl) return;

    const { id } = itemEl.dataset;
    const { action } = actionBtn.dataset;

    if (action === 'toggle') {
      toggleTask(id);
    } else if (action === 'delete') {
      deleteTask(id);
    } else if (action === 'move') {
      const targetStatus = actionBtn.dataset.target;
      moveTask(id, targetStatus);
    }
  });

  clearCompletedBtn.addEventListener('click', () => {
    clearCompleted();
  });

  /* =========================================
     初始化
     ========================================= */
  renderDate();
  tasks = loadTasks();
  render();
})();
