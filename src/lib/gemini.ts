import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function detectIntention(message: string) {
  const systemInstruction = `
Eres el clasificador del Marketing Copilot de CloudLabs.
Dado el mensaje del usuario, responde SOLO con un JSON:
{
  "funcion": "<nombre>",
  "parametros": {},
  "tipo_grafico": "<bar|line|pie|horizontal-bar|none>"
}

Funciones disponibles:
- get_top_pages → preguntas sobre páginas más visitadas, tráfico
- get_exit_rate_by_page → abandono, salidas, bounce rate  
- get_navigation_flows → flujos, recorridos, navegación
- get_engagement_by_page → engagement, interacción, tiempo
- get_conversion_intent_pages → conversión, pricing, demo, intención de compra
- get_frustration_by_device → frustración, dispositivo, mobile vs desktop
- get_rage_dead_clicks_by_page → rage clicks, dead clicks, clics fallidos
- get_best_traffic_hours → horas, horario, mejor momento
- get_site_health_score → salud del sitio, health score
- get_ads_vs_organic_insight → anuncios, Google Ads, tráfico pagado vs orgánico
- general → cualquier otra pregunta

Si no estás seguro, usa "general".
Responde SOLO el JSON, nada más.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: message,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
      },
    });

    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("Error detecting intention:", error);
    return { funcion: "general", parametros: {}, tipo_grafico: "none" };
  }
}

export async function generateInsight(data: any, message: string) {
  const systemInstruction = `
Eres el Marketing Copilot de CloudLabs Learning, plataforma edtech colombiana.
Se te darán datos reales de comportamiento web de cloudlabslearning.com.

REGLAS:
- Máximo 4 líneas de respuesta
- Línea 1: El hallazgo principal con el número exacto
- Línea 2: Qué significa para el negocio de CloudLabs
- Línea 3: UNA acción concreta que Marketing puede ejecutar esta semana
- Empieza directamente con el insight, sin "según los datos" ni preámbulos
- Responde siempre en español
- Tono: analista senior, directo, sin jerga técnica
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Pregunta del usuario: ${message}\nDatos: ${JSON.stringify(data)}`,
      config: {
        systemInstruction,
        tools: [{ googleSearch: {} }],
        temperature: 0.3,
      },
    });

    return response.text;
  } catch (error) {
    console.error("Error generating insight:", error);
    return "Lo siento, no pude generar una interpretación en este momento. Aquí tienes los datos crudos.";
  }
}

export async function generateHypotheses(painPoints: any[]) {
  const systemInstruction = `
Eres un Senior UX Researcher y Estratega de Marketing Digital.
Analiza los puntos de dolor (páginas con alto abandono y frustración) y genera 3 hipótesis de por qué ocurre y qué probar.

REGLAS:
- Responde SOLO con un array JSON de objetos:
[
  {
    "url": "url de la página",
    "problema": "Descripción breve del problema basado en métricas",
    "hipotesis": "Por qué crees que pasa (ej: UX confusa, falta de info, error técnico)",
    "accion": "Qué debería hacer el equipo de marketing/dev para validar/arreglar",
    "prioridad": "Alta" | "Media" | "Baja"
  }
]
- Sé muy específico con CloudLabs (EdTech, laboratorios virtuales).
- No inventes URLs, usa las que se te dan.
- Máximo 3 hipótesis en total.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Puntos de dolor críticos: ${JSON.stringify(painPoints)}`,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        temperature: 0.7,
      },
    });

    return JSON.parse(response.text || "[]");
  } catch (error) {
    console.error("Error generating hypotheses:", error);
    return [];
  }
}
