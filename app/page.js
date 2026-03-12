'use client';

import { useState, useEffect, useMemo } from 'react';

export default function Home() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState('');
  // Filters
  const [filterProject, setFilterProject] = useState([]);
  const [filterAssignee, setFilterAssignee] = useState([]);
  const [filterStatus, setFilterStatus] = useState([]);
  const [excludeStatus, setExcludeStatus] = useState(false);
  
  // Search states for filter options
  const [searchProject, setSearchProject] = useState('');
  const [searchAssignee, setSearchAssignee] = useState('');

  // Sorting
  const [sortConfig, setSortConfig] = useState({ key: 'due', direction: 'asc' });

  // Modal / Editing
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('details'); // 'details' or 'activity'
  const [editingTask, setEditingTask] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);

  const fetchTasks = async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    setError(null);
    try {
      const fetchUrl = `/api/tasks?_t=${new Date().getTime()}`;
      
      const res = await fetch(fetchUrl, {
        cache: 'no-store'
      });
      
      if (!res.ok) throw new Error('Failed to fetch tasks');
      const data = await res.json();
      
      const newTasks = data.tasks || [];
      const newTimestamp = new Date().toLocaleTimeString();

      // Update state
      setTasks(newTasks);
      setLastUpdated(newTimestamp);

      // Persist to localStorage
      localStorage.setItem('coda_tasks_cache_v7', JSON.stringify({
        tasks: newTasks,
        timestamp: newTimestamp,
        expiry: new Date().getTime() + (1000 * 60 * 60) // 1 hour expiry
      }));

    } catch (err) {
      if (tasks.length === 0) setError(err.message);
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    // 1. Try to load from cache first for instant UI
    const cachedData = localStorage.getItem('coda_tasks_cache_v7');
    let hasCache = false;

    if (cachedData) {
      try {
        const { tasks: cachedTasks, timestamp, expiry } = JSON.parse(cachedData);
        if (cachedTasks && Array.isArray(cachedTasks)) {
          setTasks(cachedTasks);
          setLastUpdated(timestamp);
          setLoading(false);
          hasCache = true;
        }
      } catch (e) {
        console.warn('Failed to parse cached tasks', e);
      }
    }

    // 2. Remember filters (parsing arrays)
    const tryParse = (key) => {
      const val = localStorage.getItem(key);
      try { return val ? JSON.parse(val) : []; } catch (e) { return []; }
    };

    setFilterProject(tryParse('coda_filter_project_v2'));
    setFilterAssignee(tryParse('coda_filter_assignee_v2'));
    setFilterStatus(tryParse('coda_filter_status_v2'));
    setExcludeStatus(localStorage.getItem('coda_exclude_status') === 'true');

    // 3. Fetch fresh data
    fetchTasks(hasCache);

    const interval = setInterval(() => fetchTasks(true), 10000);
    return () => clearInterval(interval);
  }, []);

  // Save filters
  useEffect(() => {
    localStorage.setItem('coda_filter_project_v2', JSON.stringify(filterProject));
    localStorage.setItem('coda_filter_assignee_v2', JSON.stringify(filterAssignee));
    localStorage.setItem('coda_filter_status_v2', JSON.stringify(filterStatus));
    localStorage.setItem('coda_exclude_status', excludeStatus);
  }, [filterProject, filterAssignee, filterStatus, excludeStatus]);

  // Derive unique filter values
  const projects = useMemo(() => {
    return [...new Set(tasks.map(t => (t.project || '').trim()).filter(Boolean))].sort();
  }, [tasks]);

  const assignees = useMemo(() => {
    const list = tasks.map(t => (t.assignee || '').trim()).filter(Boolean);
    const splitList = list.flatMap(a => a.split(/[,;]/).map(s => s.trim()));
    return [...new Set(splitList)].sort();
  }, [tasks]);

  const statuses = useMemo(() => {
    return [...new Set(tasks.map(t => (t.status || '').trim()).filter(Boolean))].sort();
  }, [tasks]);

  // Handle Multi-select toggles
  const toggleFilter = (current, value, setter) => {
    if (current.includes(value)) {
      setter(current.filter(v => v !== value));
    } else {
      setter([...current, value]);
    }
  };

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const openEditModal = (task) => {
    setEditingTask({ ...task });
    setActiveTab('details');
    setComments([]);
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (isModalOpen && editingTask && activeTab === 'activity') {
      fetchComments();
    }
  }, [isModalOpen, editingTask, activeTab]);

  const fetchComments = async () => {
    if (!editingTask) return;
    setLoadingComments(true);
    try {
      const res = await fetch(`/api/comments?tableId=${editingTask.tableId}&rowId=${editingTask.id}`);
      if (!res.ok) throw new Error('Failed to fetch comments');
      const data = await res.json();
      setComments(data.comments || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingComments(false);
    }
  };

  const handlePostComment = async () => {
    if (!newComment.trim() || !editingTask || isPostingComment) return;
    setIsPostingComment(true);
    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: editingTask.tableId,
          rowId: editingTask.id,
          content: newComment
        })
      });

      if (!response.ok) throw new Error('Failed to post comment');
      
      setNewComment('');
      // Refresh comments
      await fetchComments();
    } catch (err) {
      alert('Error posting comment: ' + err.message);
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleUpdateTask = async () => {
    if (!editingTask) return;
    setIsSaving(true);

    try {
      const response = await fetch('/api/tasks/update', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: editingTask.tableId,
          rowId: editingTask.id,
          cells: [
            { column: 'Name', value: editingTask.name },
            { column: 'Status', value: editingTask.status },
            { column: 'Due date', value: editingTask.due },
            { column: 'Description', value: editingTask.description },
            { column: 'Priority', value: editingTask.priority }
          ]
        })
      });

      if (!response.ok) throw new Error('Update failed');
      
      // Update local state immediately
      setTasks(prev => prev.map(t => t.id === editingTask.id ? editingTask : t));
      setIsModalOpen(false);
      // Background refresh to sync any other changes
      fetchTasks(true); 
    } catch (err) {
      alert('Error updating task: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  // Apply filters and sorting
  const filteredTasks = useMemo(() => {
    const fProjects = filterProject.map(p => p.toLowerCase());
    const fAssignees = filterAssignee.map(a => a.toLowerCase());
    const fStatuses = filterStatus.map(s => s.toLowerCase());

    const result = tasks.filter(task => {
      const tProject = (task.project || '').trim().toLowerCase();
      const tAssignees = (task.assignee || '').split(/[,;]/).map(a => a.trim().toLowerCase());
      const tStatus = (task.status || '').trim().toLowerCase();

      const matchProject = fProjects.length === 0 || fProjects.includes(tProject);
      const matchAssignee = fAssignees.length === 0 || tAssignees.some(ta => fAssignees.includes(ta));
      
      let matchStatus = true;
      if (fStatuses.length > 0) {
        const includesStatus = fStatuses.includes(tStatus);
        matchStatus = excludeStatus ? !includesStatus : includesStatus;
      }
      
      return matchProject && matchAssignee && matchStatus;
    });

    // Sorting logic
    if (sortConfig.key) {
      result.sort((a, b) => {
        let aValue = a[sortConfig.key] || '';
        let bValue = b[sortConfig.key] || '';

        // Priority sorting logic (Low to Highest)
        if (sortConfig.key === 'priority') {
          const getPrioWeight = (p) => {
            const v = (p || '').toLowerCase();
            if (v.includes('highest') || v.includes('urgent')) return 4;
            if (v.includes('high')) return 3;
            if (v.includes('normal') || v.includes('med')) return 2;
            if (v.includes('low')) return 1;
            return 0;
          };
          aValue = getPrioWeight(a.priority);
          bValue = getPrioWeight(b.priority);
        }

        // Status sorting logic (Backlog to Done)
        if (sortConfig.key === 'status') {
          const getStatusWeight = (s) => {
            const v = (s || '').toLowerCase();
            // 1: Preparation
            if (v.includes('backlog') || v.includes('to do')) return 1;
            // 2: Execution
            if (v.includes('active') || v.includes('progress') || v.includes('doing') || v.includes('dev')) return 2;
            // 3: Validation
            if (v.includes('qa') || v.includes('review') || v.includes('test') || v.includes('verify')) return 3;
            // 4: Completion
            if (v.includes('done') || v.includes('finish') || v.includes('complete')) return 4;
            // 5: Termination
            if (v.includes('cancel')) return 5;
            return 1.5; // Default for unknown (usually new/triage)
          };
          aValue = getStatusWeight(a.status);
          bValue = getStatusWeight(b.status);
        }

        // Date sorting logic (Earliest to Oldest)
        if (sortConfig.key === 'due') {
          aValue = a.due ? new Date(a.due).getTime() : Infinity;
          bValue = b.due ? new Date(b.due).getTime() : Infinity;
        }

        if (typeof aValue === 'string') {
          aValue = aValue.toLowerCase();
          bValue = bValue.toLowerCase();
        }

        if (aValue < bValue) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (aValue > bValue) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }

    return result;
  }, [tasks, filterProject, filterAssignee, filterStatus, excludeStatus, sortConfig]);

  // Priority color formatting
  const getPriorityClass = (priority) => {
    const p = (priority || '').toLowerCase();
    if (p.includes('highest') || p.includes('urgent')) return 'priority-highest';
    if (p.includes('high')) return 'priority-high';
    if (p.includes('low')) return 'priority-low';
    return 'priority-normal';
  };

  const getStatusClass = (status) => {
    if (!status) return 'status-default';
    const s = status.toLowerCase();
    if (s.includes('done') || s.includes('passed')) return 'status-done';
    if (s.includes('dev') || s.includes('qa') || s.includes('progress')) return 'status-active';
    if (s.includes('backlog')) return 'status-backlog';
    if (s.includes('cancel')) return 'status-cancel';
    return 'status-default';
  };

  return (
    <main className="dashboard-container">
      <header className="dashboard-header">
        <div className="header-title">
          <h1>Deviation Lab Tasks</h1>
          <div className="title-badges">
            <span className="task-count">{filteredTasks.length} tasks</span>
          </div>
        </div>
        
        <div className="header-controls">
          <div className="filter-group">
            <div className="filter-label-row">
              <label>Projects {filterProject.length > 0 && `(${filterProject.length})`}</label>
              <input 
                type="text" 
                placeholder="Search..." 
                className="filter-search-input"
                value={searchProject}
                onChange={(e) => setSearchProject(e.target.value)}
              />
            </div>
            <div className="multi-choice-container">
              <div 
                className={`choice-pill ${filterProject.length === 0 ? 'active' : ''}`}
                onClick={() => setFilterProject([])}
              >
                All
              </div>
              {projects
                .filter(p => p.toLowerCase().includes(searchProject.toLowerCase()))
                .map(p => (
                <div 
                  key={p} 
                  className={`choice-pill ${filterProject.includes(p) ? 'active' : ''}`}
                  onClick={() => toggleFilter(filterProject, p, setFilterProject)}
                >
                  {p}
                </div>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <div className="filter-label-row">
              <label>Assignees {filterAssignee.length > 0 && `(${filterAssignee.length})`}</label>
              <input 
                type="text" 
                placeholder="Search..." 
                className="filter-search-input"
                value={searchAssignee}
                onChange={(e) => setSearchAssignee(e.target.value)}
              />
            </div>
            <div className="multi-choice-container">
              <div 
                className={`choice-pill ${filterAssignee.length === 0 ? 'active' : ''}`}
                onClick={() => setFilterAssignee([])}
              >
                All
              </div>
              {assignees
                .filter(a => a.toLowerCase().includes(searchAssignee.toLowerCase()))
                .map(a => (
                <div 
                  key={a} 
                  className={`choice-pill ${filterAssignee.includes(a) ? 'active' : ''}`}
                  onClick={() => toggleFilter(filterAssignee, a, setFilterAssignee)}
                >
                  {a}
                </div>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <label className="status-label-group">
              Status {filterStatus.length > 0 && `(${filterStatus.length})`}
              <button 
                className={`exclude-toggle ${excludeStatus ? 'active' : ''}`}
                onClick={() => setExcludeStatus(!excludeStatus)}
                title={excludeStatus ? "Excluding selected statuses" : "Including selected statuses"}
              >
                {excludeStatus ? 'NOT IN' : 'IN'}
              </button>
            </label>
            <div className="multi-choice-container">
              <div 
                className={`choice-pill ${filterStatus.length === 0 ? 'active' : ''}`}
                onClick={() => setFilterStatus([])}
              >
                All
              </div>
              {statuses.map(s => (
                <div 
                  key={s} 
                  className={`choice-pill ${filterStatus.includes(s) ? 'active' : ''}`}
                  onClick={() => toggleFilter(filterStatus, s, setFilterStatus)}
                >
                  {s}
                </div>
              ))}
            </div>
          </div>
        </div>
      </header>

      {error && <div className="error-banner">Error: {error}</div>}

      <div className="table-container glass-panel">
        {loading && tasks.length === 0 ? (
          <div className="loading-state">
            <p>Gathering tasks...</p>
          </div>
        ) : (
          <table className="task-table">
                <thead>
                  <tr>
                    <th onClick={() => requestSort('name')} className="sortable-header">
                      Task {sortConfig.key === 'name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => requestSort('project')} className="sortable-header">
                      Project {sortConfig.key === 'project' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => requestSort('status')} className="sortable-header">
                      Status {sortConfig.key === 'status' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => requestSort('priority')} className="sortable-header">
                      Priority {sortConfig.key === 'priority' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => requestSort('assignee')} className="sortable-header">
                      Assignee {sortConfig.key === 'assignee' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => requestSort('due')} className="sortable-header">
                      Due Date {sortConfig.key === 'due' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                  </tr>
                </thead>
            <tbody>
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan="6" className="empty-state">
                    <p>No tasks found matching criteria.</p>
                  </td>
                </tr>
              ) : (
                filteredTasks.map(task => (
                  <tr 
                    key={`${task.project}-${task.id}`} 
                    className="task-row"
                    onDoubleClick={() => openEditModal(task)}
                    title="Double-click to edit task details"
                    style={{ cursor: 'pointer' }}
                  >
                    <td className="task-name">
                      {task.name}
                      <span className="task-id">({task.taskId})</span>
                    </td>
                    <td><span className="project-badge">{task.project}</span></td>
                    <td><span className={`status-badge ${getStatusClass(task.status)}`}>{task.status}</span></td>
                    <td><span className={`priority-indicator ${getPriorityClass(task.priority)}`}>{task.priority}</span></td>
                    <td className="assignee-cell">
                      {task.assignee ? (
                        <>
                          <div className="assignee-avatar-fallback">
                            {task.assignee.substring(0, 2).toUpperCase()}
                          </div>
                          {task.assignee}
                        </>
                      ) : 'Unassigned'}
                    </td>
                    <td className="date-cell">{task.due || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
      
      <footer className="dashboard-footer">
        {lastUpdated ? (
          <span>Live data • Last synced: {lastUpdated}</span>
        ) : 'Initial sync...'}
      </footer>

      {/* Task Details Modal (Redesigned to match Coda Native View) */}
      {isModalOpen && editingTask && (
        <div className="modal-overlay" onClick={() => !isSaving && setIsModalOpen(false)}>
          <div className="coda-row-modal glass-effect" onClick={e => e.stopPropagation()}>
            <div className="coda-modal-header">
              <div className="breadcrumb">
                <span className="icon">▤</span> Row from <span className="table-name">{editingTask.project}</span> ▸ Table
              </div>
              <div className="header-actions">
                <button className="icon-btn">⋮</button>
                <button className="icon-btn active"><span className="comment-dot"></span> 💬</button>
                <button className="close-button" onClick={() => setIsModalOpen(false)}>&times;</button>
              </div>
            </div>

            <div className="coda-modal-content custom-scrollbar">
              <input
                type="text"
                className="coda-title-input"
                value={editingTask.name}
                onChange={(e) => setEditingTask({ ...editingTask, name: e.target.value })}
                placeholder="Task Title"
              />

              <div className="coda-metadata-grid">
                <div className="field-block">
                  <label>Task ID</label>
                  <div className="readonly-input">{editingTask.taskId}</div>
                </div>
                <div className="field-block">
                  <label>Due date</label>
                  <input
                    type="date"
                    value={editingTask.due}
                    onChange={(e) => setEditingTask({ ...editingTask, due: e.target.value })}
                    className="coda-field-input"
                  />
                </div>
                <div className="field-block">
                  <label>Status</label>
                  <select
                    value={editingTask.status}
                    onChange={(e) => setEditingTask({ ...editingTask, status: e.target.value })}
                    className="coda-field-select"
                  >
                    {statuses.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="field-block full-width">
                <label>Assignee</label>
                <div className="coda-assignee-input">
                  <div className="avatar-mini">
                    {(editingTask.assignee || 'U')[0].toUpperCase()}
                  </div>
                  <span>{editingTask.assignee}</span>
                  <span className="dropdown-arrow">▼</span>
                </div>
              </div>

              <div className="field-block full-width description-section">
                <label>Description</label>
                <textarea
                  value={editingTask.description}
                  onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value })}
                  className="coda-description-textarea"
                  placeholder="Yêu cầu design full màn cho app..."
                />
              </div>

              <div className="coda-expand-btn">
                <span>▼</span> Show hidden columns
              </div>

              <div className="coda-comments-section">
                <div className="coda-bottom-tabs">
                  <button 
                    className={`coda-tab-pill ${activeTab === 'activity' ? 'active' : ''}`}
                    onClick={() => setActiveTab('activity')}
                  >
                    Comments
                  </button>
                  <button 
                    className={`coda-tab-pill ${activeTab === 'details' ? '' : ''}`} 
                    onClick={() => setActiveTab('activity')}
                  >
                    Activity
                  </button>
                  <div className="notification-icon">🔔</div>
                </div>

                <div className="coda-comments-feed">
                  {loadingComments ? (
                    <div className="comments-status">Loading...</div>
                  ) : comments.map((comment, idx) => (
                    <div key={idx} className="coda-comment-item">
                      <div className="avatar-mini">
                        {comment.author?.name?.[0].toUpperCase() || 'U'}
                      </div>
                      <div className="comment-content">
                        <div className="comment-meta">
                          <span className="author">{comment.author?.name}</span>
                          <span className="time">{new Date(comment.created).toLocaleDateString()}</span>
                        </div>
                        <div className="text" dangerouslySetInnerHTML={{ __html: comment.content }}></div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="coda-comment-entry">
                  <div className="avatar-mini">
                    {(editingTask.assignee || 'U')[0].toUpperCase()}
                  </div>
                  <div className="input-wrapper">
                    <textarea
                      placeholder="Comment or @ mention someone"
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handlePostComment();
                        }
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="coda-modal-footer">
              <button 
                className="btn-cancel-flat" 
                onClick={() => setIsModalOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button 
                className="btn-save-coda" 
                onClick={handleUpdateTask}
                disabled={isSaving}
              >
                {isSaving ? 'Processing...' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
