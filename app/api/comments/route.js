import { NextResponse } from 'next/server';

const CODA_API_TOKEN = process.env.CODA_API_TOKEN;
const DOC_ID = process.env.CODA_DOC_ID;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const tableId = searchParams.get('tableId');
  const rowId = searchParams.get('rowId');

  if (!tableId || !rowId) {
    return NextResponse.json({ error: 'Missing tableId or rowId' }, { status: 400 });
  }

  try {
    const url = `https://coda.io/apis/v1/docs/${DOC_ID}/tables/${tableId}/rows/${rowId}/comments`;
    
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${CODA_API_TOKEN}` }
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.message || 'Failed to fetch comments');
    }

    const data = await response.json();
    return NextResponse.json({ comments: data.items || [] });
  } catch (error) {
    console.error('Fetch Comments Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { tableId, rowId, content } = await request.json();

    if (!tableId || !rowId || !content) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const url = `https://coda.io/apis/v1/docs/${DOC_ID}/tables/${tableId}/rows/${rowId}/comments`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CODA_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ content })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.message || 'Failed to post comment');
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Post Comment Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
