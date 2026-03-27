# Marketing Copilot - CloudLabs Analytics 🚀

**Hackathon Caldas 2026 - Proyecto de Análisis de Datos y Marketing Intelligence**

## 📌 El Problema
Los equipos de marketing de EdTech como CloudLabs a menudo se enfrentan a una "ceguera de datos": tienen miles de eventos de Microsoft Clarity pero no saben qué decisiones tomar. El abandono rápido (bounce rate) y la ineficiencia en el gasto de Google Ads son los principales dolores de cabeza que afectan el ROI.

## 💡 La Solución
**Marketing Copilot** es una plataforma de inteligencia de negocios que transforma datos crudos de comportamiento de usuario en estrategias accionables. No solo visualiza; interpreta.

### Características Principales:
- **Motor de Análisis Robusto:** Procesamiento de sesiones para identificar páginas top, tasas de abandono por fuente y flujos de navegación.
- **Análisis de Interés por Producto:** Clasificación automática de URLs para entender qué áreas (Física, Química, Biología, etc.) generan más engagement.
- **Copiloto con IA:** Chat interactivo que permite a usuarios no técnicos consultar datos complejos en lenguaje natural.
- **Generador de Hipótesis:** Uso de IA para proponer mejoras de UX y Marketing basadas en puntos de fricción reales.
- **Resumen Ejecutivo (Pitch Mode):** Un tablero diseñado para presentar resultados clave a stakeholders en segundos.

## 🛠️ Arquitectura Técnica
- **Frontend:** React + Tailwind CSS + Framer Motion (para una experiencia de usuario fluida).
- **Análisis:** Motor de análisis en TypeScript (AnalyticsEngine) que procesa datasets de Clarity.
- **IA:** Integración con Google Gemini API para detección de intención y generación de insights.
- **Visualización:** Componentes de gráficos personalizados con Recharts/D3.

## 📈 Impacto y Valor de Negocio
1. **Optimización de Presupuesto:** Identificamos que el tráfico de Google Ads tiene un rebote 70% mayor que el orgánico, permitiendo reasignar presupuesto a canales más eficientes.
2. **Mejora de Conversión:** Las hipótesis de IA atacan directamente los "Dead Clicks" y "Rage Clicks" en páginas críticas como el registro.
3. **Democratización de Datos:** Cualquier miembro del equipo de marketing puede obtener respuestas sin depender de un analista de datos.

## 🚀 Cómo Empezar
1. Clona el repositorio.
2. Instala las dependencias: `npm install`.
3. Configura tu `GEMINI_API_KEY` en el entorno.
4. Inicia la app: `npm run dev`.

---
*Desarrollado para la Hackathon Caldas 2026.*
