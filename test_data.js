const fetch = require('node-fetch');

async function test() {
  try {
    const res = await fetch('http://localhost:3000/api/tasks');
    const data = await res.json();
    console.log(`Total tasks fetched: ${data.tasks.length}`);
    
    // Look for tasks that might be causing issues
    const sample = data.tasks.filter(t => t.name.includes('Untitled Task') || t.assignee.includes('Coda Admin'));
    console.log('Sample tasks with Coda Admin or Untitled:');
    sample.slice(0, 5).forEach(t => {
      console.log(`- ID: ${t.id}, Project: ${t.project}, Assignee: "${t.assignee}", Status: "${t.status}"`);
    });

    // Check for duplicates
    const ids = data.tasks.map(t => t.id);
    const uniqueIds = new Set(ids);
    console.log(`Unique IDs: ${uniqueIds.size} / ${ids.length}`);
    
    if (ids.length > uniqueIds.size) {
      console.log('Duplicate IDs found!');
      const counts = {};
      ids.forEach(id => counts[id] = (counts[id] || 0) + 1);
      const duplicates = Object.keys(counts).filter(id => counts[id] > 1);
      console.log('First 5 duplicates:', duplicates.slice(0, 5));
    }

  } catch (err) {
    console.error('Test failed:', err.message);
  }
}

test();
