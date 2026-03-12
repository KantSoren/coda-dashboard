import { NextResponse } from 'next/server';

const CODA_API_TOKEN = process.env.CODA_API_TOKEN;
const DOC_ID = process.env.CODA_DOC_ID;

// Keywords used to identify task tables in the Coda doc
const TASK_TABLE_PATTERNS = [
  'Product tracking table',
  'Task Tracker',
  'Task Tracking',
  'PIC Task Tracking'
];

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request) {
  try {
    // 1. Discover tables dynamically
    const tablesResponse = await fetch(
      `https://coda.io/apis/v1/docs/${DOC_ID}/tables`,
      {
        headers: { Authorization: `Bearer ${CODA_API_TOKEN}` }
      }
    );

    if (!tablesResponse.ok) throw new Error('Failed to fetch tables from Coda');
    const tablesData = await tablesResponse.json();
    
    // Filter for tables that match our task patterns
    const discoveredTables = tablesData.items.filter(table => 
      TASK_TABLE_PATTERNS.some(pattern => table.name.includes(pattern))
    );

    // 2. Fetch tasks from all discovered tables in parallel
    const allTableTasks = await Promise.all(
      discoveredTables.map(async (table) => {
        // Extract project name from table name (e.g., "Product tracking table | Core" -> "Core")
        let projectName = table.name;
        if (table.name.includes('|')) {
          projectName = table.name.split('|')[1].trim();
        } else if (table.name.includes('-')) {
          projectName = table.name.split('-')[1].trim();
        } else {
          // Fallback: strip the prefix if it exists
          for (const pattern of TASK_TABLE_PATTERNS) {
            if (projectName.includes(pattern)) {
              projectName = projectName.replace(pattern, '').trim();
              if (projectName.startsWith('|') || projectName.startsWith('-')) {
                projectName = projectName.substring(1).trim();
              }
              break;
            }
          }
        }
        
        if (!projectName) projectName = table.name;

        return fetchTableRows(table.id, projectName);
      })
    );

    const allTasks = allTableTasks.flat();
    
    // De-duplicate tasks by ID (Coda row IDs are globally unique)
    const uniqueTasksMap = new Map();
    
    allTasks.forEach(task => {
      if (!uniqueTasksMap.has(task.id)) {
        uniqueTasksMap.set(task.id, task);
      } else {
        // Merge project names if multiple tables share the same task
        const existing = uniqueTasksMap.get(task.id);
        if (task.project && existing.project && !existing.project.includes(task.project)) {
          existing.project = `${existing.project}, ${task.project}`;
        }
      }
    });

    const finalTasks = Array.from(uniqueTasksMap.values());
    
    return Response.json({ 
      tasks: finalTasks, 
      count: finalTasks.length,
      timestamp: new Date().toISOString(),
      discoveredCount: discoveredTables.length
    });
  } catch (error) {
    console.error('API Route Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

async function fetchTableRows(tableId, projectName) {
  // Increase limit to capture more tasks and ensure we get string values for complex columns
  const url = `https://coda.io/apis/v1/docs/${DOC_ID}/tables/${tableId}/rows?useColumnNames=true&valueFormat=simple&limit=500`;
  
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${CODA_API_TOKEN}` }
    });
    
    if (!response.ok) return [];

    const data = await response.json();
    const rows = data.items || [];
    
    return rows.map(row => {
      const vals = row.values || {};
      
      // Scavenge for ALL unique assignees from ALL possible columns
      const assigneeColNames = ['Assignee', 'PIC', 'Owner', 'Task PIC', 'PIC / Owner', 'Assignee Name', 'Assigned to'];
      const uniqueAssignees = new Set();
      
      for (const name of assigneeColNames) {
        const val = vals[name];
        if (!val) continue;
        
        if (Array.isArray(val)) {
          val.forEach(a => {
            const nameStr = typeof a === 'object' ? (a.name || a.email) : String(a);
            if (nameStr && nameStr.toLowerCase() !== 'unassigned') uniqueAssignees.add(nameStr);
          });
        } else if (typeof val === 'object' && val !== null) {
          const nameStr = val.name || val.email;
          if (nameStr && nameStr.toLowerCase() !== 'unassigned') uniqueAssignees.add(nameStr);
        } else if (typeof val === 'string') {
          const nameStr = val.trim();
          if (nameStr && nameStr.toLowerCase() !== 'unassigned') uniqueAssignees.add(nameStr);
        }
      }
      
      const assignee = uniqueAssignees.size > 0 ? Array.from(uniqueAssignees).join(', ') : 'Unassigned';

      // Scavenge for Status
      let statusRaw = vals['Status'] || vals['Task Status'] || vals['Progress'] || vals['State'] || 'Unknown';
      let status = 'Unknown';
      if (typeof statusRaw === 'object' && statusRaw !== null) {
        status = statusRaw.name || 'Unknown';
      } else {
        status = String(statusRaw || 'Unknown');
      }

      // Normalize Priority
      let priorityRaw = vals['Priority'] || vals['Task Priority'] || 'Normal';
      let priority = 'Normal';
      if (typeof priorityRaw === 'object' && priorityRaw !== null) {
        priority = priorityRaw.name || 'Normal';
      } else {
        priority = String(priorityRaw || 'Normal');
      }
      
      const dateVal = vals['Due date'] || vals['Deadline'] || vals['Due Date'] || vals['Target Date'] || vals['End Date'] || '';
      let due = typeof dateVal === 'string' ? dateVal : '';
      if (due && due.includes('T')) due = due.split('T')[0];

      const description = vals['Description'] || vals['Notes'] || vals['Task Description'] || vals['Details'] || '';

      return {
        id: row.id,
        tableId: tableId,
        taskId: vals['Task ID'] || vals['ID'] || row.id.slice(-4),
        name: row.name || 'Untitled Task',
        status: status,
        assignee: assignee,
        priority: priority,
        due: due,
        project: projectName,
        description: typeof description === 'string' ? description : '',
        url: row.browserLink || row.alternate || row.href || null
      };
    });
  } catch (error) {
    console.error(`Error fetching table ${tableId}:`, error);
    return [];
  }
}
