import React, { forwardRef } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const MetricTimeChart = forwardRef(({ data, metric, onExpand, expanded = false }, ref) => {
  if (!data?.length) return null;
  const wrapperClass = `metric-chart${expanded ? ' expanded' : ''}${onExpand ? ' clickable' : ''}`;
  return (
    <div
      className={wrapperClass}
      onClick={onExpand ? () => onExpand() : undefined}
      ref={ref}
      role={onExpand ? 'button' : undefined}
      tabIndex={onExpand ? 0 : undefined}
    >
      <div className="metric-chart-header">
        <span>{metric} vs time</span>
        {onExpand && <span className="metric-chart-hint">Click to expand</span>}
      </div>
      <ResponsiveContainer width="100%" height={expanded ? 360 : 240}>
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
            tickLine={false}
            angle={-30}
            textAnchor="end"
            interval={0}
          />
          <YAxis
            tick={{ fill: 'rgba(255,255,255,0.55)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={60}
          />
          <Tooltip
            contentStyle={{
              background: 'rgba(15, 15, 35, 0.92)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 10,
              fontSize: '0.82rem',
              color: '#e2e8f0',
            }}
            labelStyle={{ fontWeight: 700, color: '#fff' }}
          />
          <Line type="monotone" dataKey="value" stroke="#60a5fa" strokeWidth={2.5} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});

export default MetricTimeChart;
