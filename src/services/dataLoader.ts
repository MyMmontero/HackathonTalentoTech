import Papa from 'papaparse';
import { Recording, MetricRow, PivotedMetric } from '../types';
import { parse, isValid } from 'date-fns';

export class DataLoader {
  private static normalizeColumnName(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // Remove accents
      .replace(/\s+/g, '_');
  }

  private static fuzzyMatch(name: string, expected: string): boolean {
    const normalized = this.normalizeColumnName(name);
    const normalizedExpected = this.normalizeColumnName(expected);
    if (normalized === normalizedExpected) return true;
    
    // Simple fuzzy matching
    if (normalized.includes(normalizedExpected) || normalizedExpected.includes(normalized)) return true;
    
    // Specific case for 'frustracion' vs 'frustrecion'
    if (normalized.includes('frustr') && normalizedExpected.includes('frustr')) return true;
    
    return false;
  }

  private static cleanUrl(url: string): string {
    if (!url || typeof url !== 'string') return '/';
    try {
      // Handle cases where it's just a path or a full URL
      const urlToParse = url.startsWith('http') ? url : `http://domain.com${url.startsWith('/') ? '' : '/'}${url}`;
      const parsed = new URL(urlToParse);
      let path = parsed.pathname;
      if (!path || path === '') return '/';
      // Remove trailing slash unless it's just '/'
      if (path.length > 1 && path.endsWith('/')) {
        path = path.slice(0, -1);
      }
      return path || '/';
    } catch (e) {
      return '/';
    }
  }

  static async loadRecordings(file: File): Promise<Recording[]> {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => this.normalizeColumnName(header),
        complete: (results) => {
          const data = results.data as any[];
          const cleanedData: Recording[] = data.map((row) => {
            // Handle boolean conversions
            const toBool = (val: any) => {
              if (typeof val === 'boolean') return val;
              if (typeof val === 'string') {
                const lower = val.toLowerCase();
                return lower === 'true' || lower === '1' || lower === 'yes';
              }
              return !!val;
            };

            // Handle numeric conversions
            const toNum = (val: any) => {
              const num = parseFloat(val);
              return isNaN(num) ? 0 : num;
            };

            // Handle date/time
            let timestamp: Date | undefined;
            if (row.fecha && row.hora) {
              const dateStr = `${row.fecha} ${row.hora}`;
              // Try different formats
              const formats = ['yyyy-MM-dd HH:mm:ss', 'dd/MM/yyyy HH:mm:ss', 'MM/dd/yyyy HH:mm:ss'];
              for (const fmt of formats) {
                const parsed = parse(dateStr, fmt, new Date());
                if (isValid(parsed)) {
                  timestamp = parsed;
                  break;
                }
              }
            }

            return {
              id_usuario_clarity: row.id_usuario_clarity || 'unknown',
              fecha: row.fecha || '',
              hora: row.hora || '',
              duracion_sesion_segundos: toNum(row.duracion_sesion_segundos),
              direccion_url_entrada: this.cleanUrl(row.direccion_url_entrada),
              direccion_url_salida: this.cleanUrl(row.direccion_url_salida),
              referente: row.referente || 'unknown',
              dispositivo: row.dispositivo || 'unknown',
              sistema_operativo: row.sistema_operativo || 'unknown',
              pais: row.pais || 'unknown',
              recuento_paginas: toNum(row.recuento_paginas),
              clics_sesion: toNum(row.clics_sesion),
              abandono_rapido: toBool(row.abandono_rapido),
              posible_frustrecion: toBool(row.posible_frustrecion) || toBool(row.posible_frustracion),
              standarized_engagement_score: toNum(row.standarized_engagement_score),
              trafico_externo: toBool(row.trafico_externo),
              entrada_es_home: toBool(row.entrada_es_home),
              timestamp
            };
          });
          resolve(cleanedData);
        },
        error: (error) => reject(error)
      });
    });
  }

  static async loadMetrics(file: File): Promise<PivotedMetric[]> {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => this.normalizeColumnName(header),
        complete: (results) => {
          const data = results.data as any[];
          
          // Pivot data
          const pivoted: { [key: string]: PivotedMetric } = {};
          
          data.forEach((row) => {
            const key = `${row.url}_${row.device}_${row.os}`;
            const cleanUrl = this.cleanUrl(row.url);
            if (!pivoted[key]) {
              pivoted[key] = {
                Url: cleanUrl,
                Device: row.device || 'unknown',
                OS: row.os || 'unknown',
                sessionsCount: parseFloat(row.sessionscount) || 0,
                averageScrollDepth: parseFloat(row.averagescrolldepth) || 0,
              };
            }
            
            const metricName = row.metricname;
            if (metricName) {
              pivoted[key][metricName] = parseFloat(row.subtotal) || 0;
            }
          });
          
          resolve(Object.values(pivoted));
        },
        error: (error) => reject(error)
      });
    });
  }

  static validateColumns(df: any[], expected: string[]): { [key: string]: string } {
    if (df.length === 0) return {};
    const actualColumns = Object.keys(df[0]);
    const mapping: { [key: string]: string } = {};
    
    expected.forEach((exp) => {
      const match = actualColumns.find((act) => this.fuzzyMatch(act, exp));
      if (match) mapping[exp] = match;
    });
    
    return mapping;
  }
}
