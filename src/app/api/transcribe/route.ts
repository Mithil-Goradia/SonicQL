import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!file) {
      return NextResponse.json({ error: 'No audio file provided.' }, { status: 400 });
    }

    const sarvamFormData = new FormData();
    sarvamFormData.append('file', file);
    sarvamFormData.append('model', 'saaras:v3');

    const apiKey = process.env.SARVAM_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'SARVAM_API_KEY is not configured in server environment.' }, { status: 500 });
    }

    const response = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': apiKey,
        // FormData boundary is automatically set by Next/fetch
      },
      body: sarvamFormData as any, // TypeScript workaround for native fetch FormData
    });

    if (!response.ok) {
        const errorData = await response.text();
        console.error("Sarvam API Error Response:", errorData);
        return NextResponse.json({ error: `Sarvam API error: ${response.statusText}`, details: errorData }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Transcription route error:', error);
    return NextResponse.json({ error: 'Failed to process transcription request.' }, { status: 500 });
  }
}
