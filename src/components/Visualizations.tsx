import React from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-dist-min';

const Plot = createPlotlyComponent(Plotly);

interface ChartProps {
  data: any[];
  title: string;
  type: 'bar' | 'line' | 'pie' | 'horizontal-bar';
  xKey?: string;
  yKey?: string;
  color?: string;
}

export const Chart: React.FC<ChartProps> = ({ data, title, type, xKey, yKey, color = '#00A3FF' }) => {
  const layout = {
    title: {
      text: title,
      font: { size: 16, color: '#1a1a1a' },
      x: 0.05
    },
    autosize: true,
    margin: { 
      l: type === 'horizontal-bar' ? 160 : 50, 
      r: 30, 
      t: 50, 
      b: type === 'bar' || type === 'line' ? 120 : 50 
    },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    xaxis: { 
      gridcolor: '#f0f0f0',
      tickfont: { size: type === 'bar' || type === 'line' ? 9 : 10 },
      tickangle: type === 'bar' || type === 'line' ? 45 : 0
    },
    yaxis: { 
      gridcolor: '#f0f0f0',
      tickfont: { size: type === 'horizontal-bar' ? 10 : 11 }
    }
  };

  let plotData: any[] = [];

  if (type === 'bar') {
    plotData = [{
      x: data.map(d => d[xKey || '']),
      y: data.map(d => d[yKey || '']),
      type: 'bar',
      marker: { color }
    }];
  } else if (type === 'horizontal-bar') {
    plotData = [{
      x: data.map(d => d[yKey || '']),
      y: data.map(d => d[xKey || '']),
      type: 'bar',
      orientation: 'h',
      marker: { color }
    }];
  } else if (type === 'line') {
    plotData = [{
      x: data.map(d => d[xKey || '']),
      y: data.map(d => d[yKey || '']),
      type: 'scatter',
      mode: 'lines+markers',
      line: { color }
    }];
  } else if (type === 'pie') {
    plotData = [{
      labels: data.map(d => d[xKey || '']),
      values: data.map(d => d[yKey || '']),
      type: 'pie',
      marker: { colors: ['#00A3FF', '#00CC88', '#FF4444', '#FFCC00'] }
    }];
  }

  return (
    <div className="w-full h-[400px] bg-white rounded-xl shadow-sm p-4 border border-gray-100">
      <Plot
        data={plotData}
        layout={layout}
        useResizeHandler={true}
        style={{ width: '100%', height: '100%' }}
        config={{ displayModeBar: false }}
      />
    </div>
  );
};
