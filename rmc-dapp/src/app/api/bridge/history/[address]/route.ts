import { NextRequest, NextResponse } from 'next/server';

// Force dynamic to ensure env vars are read at runtime
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ address: string }> }
) {
  // Read env var at runtime, not module load time
  const relayerUrl = process.env.RELAYER_INTERNAL_URL || 'http://localhost:3031';

  try {
    const { address } = await params;
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get('limit') || '20';

    const url = `${relayerUrl}/api/history/${address.toLowerCase()}?limit=${limit}`;
    console.log('Fetching from relayer:', url);

    const response = await fetch(
      url,
      {
        headers: {
          'Content-Type': 'application/json',
        },
        // Prevent caching
        cache: 'no-store',
      }
    );

    if (!response.ok) {
      console.error('Relayer returned error:', response.status, response.statusText);
      return NextResponse.json(
        { error: 'Failed to fetch from relayer', status: response.status },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error proxying to relayer:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
