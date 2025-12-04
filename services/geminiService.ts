import { GoogleGenAI, Type, SchemaType } from "@google/genai";
import { AnalysisResponse } from '../types';

const apiKey = process.env.API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

// Fallback data in case of API failure or initialization
const FALLBACK_DATA: AnalysisResponse = {
  phrase: "DIGITAL REFLECTION",
  colors: ["#FFFFFF", "#888888", "#333333"],
  mood: "Neutral"
};

export const analyzeFrame = async (base64Image: string): Promise<AnalysisResponse> => {
  if (!apiKey) {
    console.warn("No API Key found. Returning fallback data.");
    return FALLBACK_DATA;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Image
            }
          },
          {
            text: `Analyze this image creatively. 
            1. Generate a short, abstract, poetic phrase (max 3 words) that describes the texture, lighting, or vibe. Use uppercase.
            2. Extract a color palette of 3 hex codes that dominate the scene or complement the mood.
            3. Describe the mood in 1 word.`
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            phrase: { type: Type.STRING, description: "A 2-3 word poetic, abstract phrase describing the visual vibe. Uppercase." },
            colors: { 
              type: Type.ARRAY, 
              items: { type: Type.STRING },
              description: "Array of 3 hex color codes."
            },
            mood: { type: Type.STRING, description: "Single word mood description." }
          },
          required: ["phrase", "colors", "mood"]
        }
      }
    });

    const text = response.text;
    if (!text) return FALLBACK_DATA;
    
    const data = JSON.parse(text) as AnalysisResponse;
    return data;
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    return FALLBACK_DATA;
  }
};
