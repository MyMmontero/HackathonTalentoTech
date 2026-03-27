export interface Recording {
  id_usuario_clarity: string;
  fecha: string;
  hora: string;
  duracion_sesion_segundos: number;
  direccion_url_entrada: string;
  direccion_url_salida: string;
  referente: string;
  dispositivo: string;
  sistema_operativo: string;
  pais: string;
  recuento_paginas: number;
  clics_sesion: number;
  abandono_rapido: boolean;
  posible_frustrecion: boolean;
  standarized_engagement_score: number;
  trafico_externo: boolean;
  entrada_es_home: boolean;
  timestamp?: Date;
}

export interface MetricRow {
  metricName: string;
  Url: string;
  Device: string;
  OS: string;
  sessionsCount: number;
  sessionsWithMetricPercentage: number;
  subTotal: number;
  averageScrollDepth: number;
}

export interface PivotedMetric {
  Url: string;
  Device: string;
  OS: string;
  sessionsCount: number;
  averageScrollDepth: number;
  DeadClickCount?: number;
  RageClickCount?: number;
  ScrollDepth?: number;
  [key: string]: any;
}

export interface HealthScore {
  url: string;
  health_score: number;
  clasificacion: 'saludable' | 'en riesgo' | 'crítica';
  sesiones: number;
}
