import _ from 'lodash';
import { Recording, PivotedMetric, HealthScore } from '../types';

export class AnalyticsEngine {
  constructor(
    private recordings: Recording[],
    private metrics: PivotedMetric[]
  ) {}

  private getNormalizedScore(score: number): number {
    const scores = this.recordings.map(r => r.standarized_engagement_score);
    const min = _.min(scores) || 0;
    const max = _.max(scores) || 1;
    if (max === min) return 5;
    const normalized = ((score - min) / (max - min)) * 10;
    return parseFloat(normalized.toFixed(1));
  }

  get_overall_engagement(): number {
    if (this.recordings.length === 0) return 0;
    const avg = _.meanBy(this.recordings, 'standarized_engagement_score');
    return this.getNormalizedScore(avg);
  }

  get_conversion_intent_rate(): number {
    if (this.recordings.length === 0) return 0;
    const keywords = ['pricing', 'precio', 'contacto', 'compra', 'checkout', 'plan', 'demo'];
    const intentSessions = this.recordings.filter(s => 
      keywords.some(kw => s.direccion_url_entrada.toLowerCase().includes(kw))
    ).length;
    return (intentSessions / this.recordings.length) * 100;
  }

  get_avg_pages_per_session(): number {
    if (this.recordings.length === 0) return 0;
    return _.meanBy(this.recordings, 'recuento_paginas') || 0;
  }

  get_top_pages(top_n = 10): any[] {
    const grouped = _.groupBy(this.recordings, 'direccion_url_entrada');
    const result = Object.entries(grouped).map(([url, sessions]) => {
      const avg = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        url,
        sesiones: (sessions as Recording[]).length,
        engagement_avg: this.getNormalizedScore(avg),
        clics_total: _.sumBy(sessions as Recording[], 'clics_sesion')
      };
    });
    return _.orderBy(result, ['sesiones'], ['desc']).slice(0, top_n);
  }

  get_exit_rate_by_page(top_n = 10): any[] {
    const totalSessions = this.recordings.length;
    const grouped = _.groupBy(this.recordings, 'direccion_url_salida');
    const result = Object.entries(grouped).map(([url, sessions]) => {
      const exits = (sessions as Recording[]).length;
      const rapidExits = (sessions as Recording[]).filter(s => s.abandono_rapido).length;
      return {
        url,
        total_salidas: exits,
        tasa_abandono_pct: (exits / totalSessions) * 100,
        abandonos_rapidos_pct: (rapidExits / exits) * 100
      };
    });
    return _.orderBy(result, ['total_salidas'], ['desc']).slice(0, top_n);
  }

  get_navigation_flows(top_n = 10): any[] {
    const flows = this.recordings
      .filter(s => s.direccion_url_entrada !== s.direccion_url_salida)
      .map(s => ({
        url_origen: s.direccion_url_entrada,
        url_destino: s.direccion_url_salida
      }));
    
    const grouped = _.groupBy(flows, f => `${f.url_origen} -> ${f.url_destino}`);
    const totalFlows = flows.length;
    
    const result = Object.entries(grouped).map(([flow, sessions]) => {
      const [url_origen, url_destino] = flow.split(' -> ');
      return {
        url_origen,
        url_destino,
        frecuencia: (sessions as any[]).length,
        pct_del_total: ((sessions as any[]).length / totalFlows) * 100
      };
    });
    
    return _.orderBy(result, ['frecuencia'], ['desc']).slice(0, top_n);
  }

  get_engagement_by_page(): any[] {
    const grouped = _.groupBy(this.recordings, 'direccion_url_entrada');
    const result = Object.entries(grouped).map(([url, sessions]) => {
      const avg = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        url,
        engagement_avg: this.getNormalizedScore(avg),
        clics_avg: _.meanBy(sessions as Recording[], 'clics_sesion'),
        duracion_avg: _.meanBy(sessions as Recording[], 'duracion_sesion_segundos')
      };
    });
    
    const scores = result.map(r => r.engagement_avg);
    const p33 = _.sortBy(scores)[Math.floor(scores.length * 0.33)] || 3.3;
    const p66 = _.sortBy(scores)[Math.floor(scores.length * 0.66)] || 6.6;
    
    return result.map(r => ({
      ...r,
      nivel_engagement: r.engagement_avg >= p66 ? 'alto' : r.engagement_avg >= p33 ? 'medio' : 'bajo'
    }));
  }

  get_conversion_intent_pages(): any[] {
    const keywords = ['pricing', 'precio', 'contacto', 'compra', 'checkout', 'plan', 'demo'];
    
    const intentPages = this.recordings.filter(s => 
      keywords.some(kw => s.direccion_url_entrada.toLowerCase().includes(kw))
    );
    
    const grouped = _.groupBy(intentPages, 'direccion_url_entrada');
    
    return Object.entries(grouped).map(([url, sessions]) => {
      const type = keywords.find(kw => url.toLowerCase().includes(kw)) || 'other';
      const avg = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        url,
        tipo_intencion: type,
        sesiones: (sessions as Recording[]).length,
        engagement_avg: this.getNormalizedScore(avg),
        tasa_abandono: ((sessions as Recording[]).filter(s => s.abandono_rapido).length / (sessions as Recording[]).length) * 100
      };
    });
  }

  get_frustration_by_device(): any[] {
    const grouped = _.groupBy(this.recordings, 'dispositivo');
    return Object.entries(grouped).map(([dispositivo, sessions]) => {
      const avg = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        dispositivo,
        sesiones: (sessions as Recording[]).length,
        pct_frustracion: ((sessions as Recording[]).filter(s => s.posible_frustrecion).length / (sessions as Recording[]).length) * 100,
        pct_abandono_rapido: ((sessions as Recording[]).filter(s => s.abandono_rapido).length / (sessions as Recording[]).length) * 100,
        engagement_avg: this.getNormalizedScore(avg)
      };
    });
  }

  get_rage_dead_clicks_by_page(): any[] {
    const result = _.groupBy(this.metrics, 'Url');
    return Object.entries(result).map(([url, metrics]) => {
      const rageClicks = _.sumBy(metrics as PivotedMetric[], 'RageClickCount') || 0;
      const deadClicks = _.sumBy(metrics as PivotedMetric[], 'DeadClickCount') || 0;
      const sessions = _.sumBy(metrics as PivotedMetric[], 'sessionsCount') || 1;
      return {
        url,
        rage_clicks: rageClicks,
        dead_clicks: deadClicks,
        sesiones_afectadas_pct: ((rageClicks + deadClicks) / sessions) * 100
      };
    }).filter(r => r.rage_clicks > 0 || r.dead_clicks > 0);
  }

  get_best_traffic_hours(): any[] {
    const keywords = ['pricing', 'precio', 'contacto', 'compra', 'checkout', 'plan', 'demo'];
    const withHour = this.recordings.map(s => ({
      ...s,
      hour: s.timestamp ? s.timestamp.getHours() : parseInt(s.hora.split(':')[0]) || 0
    }));
    
    const grouped = _.groupBy(withHour, 'hour');
    return Object.entries(grouped).map(([hour, sessions]) => {
      const highIntent = (sessions as Recording[]).filter(s => 
        keywords.some(kw => s.direccion_url_entrada.toLowerCase().includes(kw))
      ).length;
      const avg = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        hora: parseInt(hour),
        sesiones: (sessions as Recording[]).length,
        engagement_avg: this.getNormalizedScore(avg),
        pct_sesiones_alta_intencion: (highIntent / (sessions as Recording[]).length) * 100
      };
    });
  }

  get_ads_vs_organic_insight(): any[] {
    const df = this.recordings.map(row => {
      const url = String(row.direccion_url_entrada || '').toLowerCase();
      const ref = String(row.referente || '').toLowerCase();
      
      let fuente = 'Otro referente';
      if (url.includes('gclid=') || url.includes('utm_medium=ppc') || url.includes('utm_source=adwords')) {
        fuente = 'Google Ads';
      } else if (ref.includes('google') && !url.includes('gclid')) {
        fuente = 'Orgánico Google';
      } else if (!row.referente || row.referente === 'unknown' || row.referente === '') {
        fuente = 'Directo';
      }
      
      return { ...row, fuente };
    });

    const grouped = _.groupBy(df, 'fuente');
    const resultado = Object.entries(grouped).map(([fuente, sessions]) => {
      const total_sesiones = (sessions as any[]).length;
      const tasa_abandono_rapido = ((sessions as any[]).filter(s => s.abandono_rapido).length / total_sesiones) * 100;
      const raw_engagement = _.meanBy(sessions as any[], 'standarized_engagement_score');
      const engagement_avg = this.getNormalizedScore(raw_engagement);
      const duracion_promedio_seg = _.meanBy(sessions as any[], 'duracion_sesion_segundos');
      const tasa_frustracion = ((sessions as any[]).filter(s => s.posible_frustrecion).length / total_sesiones) * 100;
      const paginas_por_sesion = _.meanBy(sessions as any[], 'recuento_paginas');

      return {
        fuente,
        total_sesiones,
        tasa_abandono_rapido: parseFloat(tasa_abandono_rapido.toFixed(1)),
        engagement_avg: parseFloat(engagement_avg.toFixed(2)),
        duracion_promedio_seg: Math.round(duracion_promedio_seg),
        tasa_frustracion: parseFloat(tasa_frustracion.toFixed(1)),
        paginas_por_sesion: parseFloat(paginas_por_sesion.toFixed(1))
      };
    });

    return _.orderBy(resultado, ['total_sesiones'], ['desc']);
  }

  get_site_health_score(): HealthScore[] {
    const grouped = _.groupBy(this.recordings, 'direccion_url_entrada');
    const scores_data = this.recordings.map(r => r.standarized_engagement_score);
    const min_e = _.min(scores_data) || 0;
    const max_e = _.max(scores_data) || 1;

    return Object.entries(grouped).map(([url, sessions]) => {
      const raw_engagement = _.meanBy(sessions as Recording[], 'standarized_engagement_score') || 0;
      // Normalize raw engagement to 0-10
      const engagement = max_e === min_e ? 5 : ((raw_engagement - min_e) / (max_e - min_e)) * 10;
      
      const rapidExitRate = ((sessions as Recording[]).filter(s => s.abandono_rapido).length / (sessions as Recording[]).length) * 100;
      const frustrationRate = ((sessions as Recording[]).filter(s => s.posible_frustrecion).length / (sessions as Recording[]).length) * 100;
      
      let score = (engagement * 10) * 0.4 + (100 - rapidExitRate) * 0.3 + (100 - frustrationRate) * 0.3;
      score = Math.max(0, Math.min(100, score));
      
      return {
        url,
        health_score: score,
        clasificacion: score > 70 ? 'saludable' : score > 40 ? 'en riesgo' : 'crítica',
        sesiones: (sessions as Recording[]).length
      };
    });
  }

  get_critical_pain_points(limit = 3): any[] {
    const health = this.get_site_health_score();
    const critical = health.filter(h => h.clasificacion === 'crítica' && h.sesiones > 50);
    
    const result = critical.map(c => {
      const sessions = this.recordings.filter(r => r.direccion_url_entrada === c.url);
      const rapidExits = sessions.filter(s => s.abandono_rapido).length;
      const frustration = sessions.filter(s => s.posible_frustrecion).length;
      const avgDuration = _.meanBy(sessions, 'duracion_sesion_segundos');
      
      return {
        url: c.url,
        sesiones: c.sesiones,
        tasa_abandono: (rapidExits / c.sesiones) * 100,
        tasa_frustracion: (frustration / c.sesiones) * 100,
        duracion_avg: avgDuration,
        score: c.health_score
      };
    });

    return _.orderBy(result, ['sesiones', 'tasa_abandono'], ['desc', 'desc']).slice(0, limit);
  }

  get_product_interest_analysis(): any[] {
    // En CloudLabs, los productos suelen estar en rutas como /labs/, /simuladores/, /areas/
    const productKeywords = ['lab', 'simulador', 'area', 'stem', 'biologia', 'fisica', 'quimica'];
    
    const productSessions = this.recordings.filter(s => 
      productKeywords.some(kw => s.direccion_url_entrada.toLowerCase().includes(kw))
    );

    const grouped = _.groupBy(productSessions, (s) => {
      const url = s.direccion_url_entrada.toLowerCase();
      if (url.includes('fisica')) return 'Física';
      if (url.includes('quimica')) return 'Química';
      if (url.includes('biologia')) return 'Biología';
      if (url.includes('robotica')) return 'Robótica';
      if (url.includes('matematicas')) return 'Matemáticas';
      return 'Otros Laboratorios';
    });

    return Object.entries(grouped).map(([categoria, sessions]) => {
      const avgEngagement = _.meanBy(sessions as Recording[], 'standarized_engagement_score');
      return {
        categoria,
        interes_sesiones: (sessions as Recording[]).length,
        engagement_score: this.getNormalizedScore(avgEngagement),
        clics_promedio: _.meanBy(sessions as Recording[], 'clics_sesion')
      };
    }).sort((a, b) => b.interes_sesiones - a.interes_sesiones);
  }
}
