import { GoogleGenAI } from '@google/genai';

const MAX_CACHE_ENTRIES = 120;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface CachedWavEntry {
  wavBuffer: Buffer;
  mimeType: string;
  createdAt: number;
}

const wavCache = new Map<string, CachedWavEntry>();
const inFlightRequests = new Map<string, Promise<{ wavBuffer: Buffer; mimeType: string }>>();

// Dedicated v1beta client for Gemini 3.8 TTS (SDK 3.0+ defaults to v1 where TTS returns 404).
let audioAiClient: GoogleGenAI | null = null;

function getAudioAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  if (!audioAiClient) {
    audioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return audioAiClient;
}

export function normalizeAnnouncementText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360);
}

function getCachedWav(cacheKey: string): CachedWavEntry | null {
  const entry = wavCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    wavCache.delete(cacheKey);
    return null;
  }
  // Refresh LRU recency
  wavCache.delete(cacheKey);
  wavCache.set(cacheKey, entry);
  return entry;
}

function setCachedWav(cacheKey: string, wavBuffer: Buffer, mimeType: string): void {
  if (wavCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = wavCache.keys().next().value;
    if (oldestKey) {
      wavCache.delete(oldestKey);
    }
  }
  wavCache.set(cacheKey, { wavBuffer, mimeType, createdAt: Date.now() });
}

/**
 * Generates realistic Indian-English PhonePe Soundbox-style human female speech
 * via Gemini 3.8 Flash Lite TTS (`gemini-3.8-flash-lite-tts`).
 * Returns a complete 24kHz 16-bit WAV buffer cached in memory by phrase.
 */
export async function synthesizeSoundboxVoice(
  rawText: string
): Promise<{ wavBuffer: Buffer; mimeType: string; cached: boolean }> {
  const cleanedText = normalizeAnnouncementText(rawText);
  if (cleanedText.length < 2) {
    throw new Error('Announcement text is required.');
  }

  const cacheKey = cleanedText.toLowerCase();
  const cached = getCachedWav(cacheKey);
  if (cached) {
    return { wavBuffer: cached.wavBuffer, mimeType: cached.mimeType, cached: true };
  }

  const existingFlight = inFlightRequests.get(cacheKey);
  if (existingFlight) {
    const result = await existingFlight;
    return { ...result, cached: false };
  }

  const generationPromise = (async () => {
    const audioAi = getAudioAiClient();
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanedText,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                'Warm, bright, crystal-clear young Indian female payment soundbox announcer speaking natural Indian English with cheerful upward intonation, crisp articulation, and brisk confident pacing like a real PhonePe SmartSpeaker',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-IN',
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error('Gemini TTS did not return audio data.');
    }

    const wavBuffer = Buffer.from(audio.data, 'base64');
    const mimeType = audio.mime_type || 'audio/wav';
    setCachedWav(cacheKey, wavBuffer, mimeType);
    return { wavBuffer, mimeType };
  })();

  inFlightRequests.set(cacheKey, generationPromise);
  try {
    const result = await generationPromise;
    return { ...result, cached: false };
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}
