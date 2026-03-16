import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

let cachedResumeText = '';

async function getResumeText() {
  if (cachedResumeText) return cachedResumeText;
  try {
    // Ensure this works in both local development and compiled Netlify environments
    const pdfPath = path.join(process.cwd(), 'public', 'prasanna-resume.pdf');
    const pdfBuffer = fs.readFileSync(pdfPath);
    cachedResumeText = pdfBuffer.toString('base64');
    return cachedResumeText;
  } catch (error) {
    console.error('Failed to read resume PDF:', error);
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const audioFile = formData.get('file') as Blob;
    const isGreeting = formData.get('isGreeting') === 'true';

    if (!audioFile && !isGreeting) {
      return NextResponse.json({ error: 'No audio file provided' }, { status: 400 });
    }

    const sarvamApiKey = process.env.SARVAM_API_KEY;
    if (!sarvamApiKey) {
      return NextResponse.json({ error: 'Sarvam API key not configured' }, { status: 500 });
    }

    // 1. STT: Send audio to Sarvam AI to get transcription
    let transcript = '';

    if (isGreeting) {
      transcript = "Hello! I just started the chat. Please introduce yourself very briefly in the first person (e.g. 'Hi, I am the AI version of Prasanna') and ask what they would like to know about your background and experience.";
    } else {
      const sttFormData = new FormData();
      sttFormData.append('file', audioFile, 'audio.webm');
      sttFormData.append('model', 'saaras:v3');

      const sttResponse = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: {
          'api-subscription-key': sarvamApiKey
        },
        body: sttFormData
      });

      if (!sttResponse.ok) {
        const errTxt = await sttResponse.text();
        console.error('Sarvam STT Error:', errTxt);
        return NextResponse.json({ error: 'STT conversion failed' }, { status: 500 });
      }

      const sttResult = await sttResponse.json();
      transcript = sttResult.transcript || sttResult.text || ''; // Depending on their exact response schema
      
      if (!transcript || transcript.trim() === '') {
        return NextResponse.json({ error: 'Could not transcribe audio' }, { status: 400 });
      }
    }

    // 2. LLM: Prompt Gemini with the transcript + context
    // Initialize Gemini Client here or keep outside
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const resumeBase64 = await getResumeText();

    const systemPrompt = `You are an AI avatar representing Prasanna, but you speak AS Prasanna in the first person (e.g. "I built", "my skills"). You are answering questions about your background based on the provided resume document. 
Keep your verbal responses conversational, friendly, and brief (1-3 sentences maximum). You are speaking to a potential recruiter or client.
Do NOT use markdown, emojis, or bullet points because your response will be spoken aloud via text-to-speech.`;

    const parts: any[] = [
      { text: systemPrompt },
      { text: "User Question: " + transcript }
    ];

    if (resumeBase64) {
      parts.splice(1, 0, {
        inlineData: {
          mimeType: "application/pdf",
          data: resumeBase64
        }
      });
    }

    const geminiResponse = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }]
    });

    const aiText = geminiResponse.text;

    // 3. TTS: Send AI text to Sarvam AI to get speech audio
    const finalTtsBody = JSON.stringify({
      "inputs": [aiText],
      "target_language_code": "en-IN", // English Indian accent
      "speaker": "shubh",
      "model": "bulbul:v3"
    });

    const _ttsResponse = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'api-subscription-key': sarvamApiKey,
        'Content-Type': 'application/json'
      },
      body: finalTtsBody
    });

    if (!_ttsResponse.ok) {
      const errTxt = await _ttsResponse.text();
      console.error('Sarvam TTS Error:', errTxt);
      return NextResponse.json({ error: 'TTS conversion failed', userText: transcript, aiText }, { status: 500 });
    }

    const ttsResult = await _ttsResponse.json();
    const audioBase64 = ttsResult.audios[0]; // Assuming base64 audio response

    return NextResponse.json({
      userText: transcript,
      aiText: aiText,
      audioBase64: audioBase64
    });

  } catch (error: any) {
    console.error('Chat API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
