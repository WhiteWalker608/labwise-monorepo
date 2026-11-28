import { useEffect, useId, useState } from 'react';
import { api } from '../api';
import type { MemberProfile, MemberTrends, TrendSeries } from '../contracts';
import { dateLabel } from '../householdUi';

export function TrendsPage({ member, onReport }: { member: MemberProfile; onReport: (id: string) => void }) {
  const [data, setData] = useState<MemberTrends | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true; setData(null); setError(''); setSelected('');
    api.trends(member.id).then((next) => {
      if (!current) return;
      setData(next); setSelected(next.series.find((series) => series.markerId === 'hba1c')?.id ?? next.series[0]?.id ?? '');
    }).catch((error) => { if (current) setError(error instanceof Error ? error.message : 'Could not load history.'); });
    return () => { current = false; };
  }, [member.id, retry]);
  const series = data?.series.find((series) => series.id === selected);
  return <>
    <div className="screen-heading"><h2>See the longer view</h2><p className="muted">{member.name}'s reviewed demo readings</p></div>
    {error ? <div className="notice warning" role="alert"><p>{error}</p><button className="secondary" onClick={() => setRetry((value) => value + 1)}>Retry trends</button></div>
      : !data ? <p role="status">Loading reviewed history…</p> : <>
        <p className="small muted trend-notice">Reviewed readings; same marker and exact unit. No conversions or predictions.</p>
        {data.series.length ? <>
          <label className="form-field">Biomarker and unit<select className="trend-select" value={selected} onChange={(event) => setSelected(event.target.value)}>{data.series.map((series) => <option key={series.id} value={series.id}>{series.name} ({series.unit})</option>)}</select></label>
          {series && <>
            <TrendChart series={series} />
            <h3 className="section-title">Readings behind the chart</h3>
            <div className="report-list">{series.points.map((point) => <button key={point.reportId} className="paper report-row trend-point" onClick={() => onReport(point.reportId)}>
              <div className="report-row-heading"><strong>{point.valueText} <small>{series.unit}</small></strong><span aria-hidden="true">›</span></div>
              <span className="small muted">{dateLabel(point.date)} · {point.dateBasis === 'issue' ? 'Issue date only' : 'Collection date'}</span>
              <span className="small">Printed lab range: {point.refRangeText || 'Not provided'}</span>
              <span className={`badge ${point.rangeStatus === 'within' ? 'green' : 'amber'}`}>{({ within: 'Within range', above: 'Above range', below: 'Below range', unknown: 'Range unknown' })[point.rangeStatus]}</span>
            </button>)}</div>
          </>}
        </> : <section className="paper empty-state"><h3>No comparable reviewed readings yet</h3><p>No values, normal ranges or trend lines have been invented. A reading needs a confirmed value, date, marker and unit before it appears here.</p></section>}
        <details className="trend-notes"><summary>Which readings are included?</summary><p className="small muted">{data.notice}</p></details>
        {!!data.excludedReadings && <p className="small muted excluded-readings">{data.excludedReadings} reading(s) excluded from charts because they are not eligible for comparison.</p>}
      </>}
  </>;
}

function TrendChart({ series }: { series: TrendSeries }) {
  const title = useId(), description = useId();
  const values = series.points.map((point) => point.value), dates = series.points.map((point) => Date.parse(`${point.date}T00:00:00Z`));
  const low = Math.min(...values), high = Math.max(...values);
  const padding = Math.max((high - low) * .2, Math.abs(high) * .02, .01);
  const min = low - padding, max = high + padding;
  const first = Math.min(...dates), last = Math.max(...dates);
  const yFor = (value: number) => 142 - ((value - min) / (max - min)) * 104;
  const axisLabel = (value: number) => value && (Math.abs(value) > 9999 || Math.abs(value) < .001)
    ? value.toExponential(1) : value.toLocaleString('en-IN', { maximumSignificantDigits: 4 });
  const coordinates = series.points.map((point, index) => ({
    x: first === last ? 160 : 48 + ((dates[index]! - first) / (last - first)) * 250,
    y: yFor(point.value),
  }));
  return <div className="paper trend-chart">
    <h3>{series.name}</h3><p className="small muted">{series.points.length} reviewed reading(s) · {series.unit}</p>
    <svg viewBox="0 0 336 190" role="img" aria-labelledby={title} aria-describedby={description}>
      <title id={title}>{series.name} reviewed history</title><desc id={description}>Exact dates, values and lab ranges are listed below. This is a relative-scale plot, not a clinical risk score.</desc>
      <path d="M48 20V153H302" stroke="#DDD7E5" strokeWidth="1" fill="none" />
      <text x="42" y={yFor(high) + 4} textAnchor="end" className="chart-label">{axisLabel(high)}</text>
      {high !== low && <text x="42" y={yFor(low) + 4} textAnchor="end" className="chart-label">{axisLabel(low)}</text>}
      {coordinates.length > 1 && <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(' ')} stroke="#624B86" strokeWidth="2.5" fill="none" />}
      {coordinates.map((point, index) => <circle key={series.points[index]!.reportId} cx={point.x} cy={point.y} r="5" fill="#624B86"><title>{dateLabel(series.points[index]!.date)}: {series.points[index]!.valueText} {series.unit}</title></circle>)}
      <text x="48" y="176" className="chart-label">{dateLabel(series.points[0]!.date)}</text>
      {first !== last && <text x="300" y="176" textAnchor="end" className="chart-label">{dateLabel(series.points.at(-1)!.date)}</text>}
    </svg>
    <p className="small muted">{series.points.length < 2 ? 'One reading only; no change or trend is inferred.' : 'Relative scale, not zero-based. A change alone is not a diagnosis.'}</p>
  </div>;
}
