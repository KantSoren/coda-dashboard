import { NextResponse } from 'next/server';

const CODA_API_TOKEN = process.env.CODA_API_TOKEN;
const DOC_ID = process.env.CODA_DOC_ID;

export async function PATCH(request) {
  try {
    const { tableId, rowId, cells } = await request.json();

    if (!tableId || !rowId || !cells) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Coda API Update Row
    // https://coda.io/developers/apis/v1#operation/updateRow
    const url = `https://coda.io/apis/v1/docs/${DOC_ID}/tables/${tableId}/rows/${rowId}`;
    
    const response = await fetch(url, {
      method: 'PUT', // Coda uses PUT for updates
      headers: {
        'Authorization': `Bearer ${CODA_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        row: {
          cells: cells
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to update task in Coda');
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update Task Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
