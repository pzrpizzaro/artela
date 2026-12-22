import { useMemo } from 'react';
import { useFmt, useT } from '../i18n';
import { useData } from '../store/data';
import { bladeHours, needsSharpening, sharpenProgress, summarizeStats } from '../domain/stats';
import { Card, Empty } from '../ui/kit';
import { Icon } from '../ui/Icon';

export function StatsScreen() {
  const t = useT();
  const f = useFmt();
  const records = useData((s) => s.records);
  const blades = useData((s) => s.blades);
  const projects = useData((s) => s.projects);
  const s = useMemo(() => summarizeStats(records, 14), [records]);
  const maxDay = Math.max(1, ...s.byDay.map((d) => d.cuts));
  const doneProjects = projects.filter((p) => p.status === 'done').length;
  return (
    <div className="screen">
      <div className="screen-head">
        <div>
          <h1>{t('stats.title')}</h1>
          <p className="sub">{t('stats.subtitle')}</p>
        </div>
      </div>
      <div className="kpis four big-kpis">
        <div className="kpi card">
          <small>{t('stats.cuts')}</small>
          <b className="tnum">{s.cuts}</b>
        </div>
        <div className="kpi card">
          <small>{t('stats.metres')}</small>
          <b className="tnum">
            {f.num(s.metres, 1)} <small>m</small>
          </b>
        </div>
        <div className="kpi card">
          <small>{t('stats.runtime')}</small>
          <b className="tnum">
            {f.num(s.runtimeHours, 1)} <small>h</small>
          </b>
        </div>
        <div className="kpi card">
          <small>{t('stats.projectsDone')}</small>
          <b className="tnum">{doneProjects}</b>
        </div>
      </div>
      <div className="stats-grid">
        <Card title={t('stats.last14')}>
          {records.length === 0 ? (
            <Empty icon="chart" title={t('stats.empty')} />
          ) : (
            <div className="day-chart" role="img" aria-label={t('stats.last14')}>
              {s.byDay.map((d) => (
                <div key={d.day} className="day-col" title={`${d.day}: ${d.cuts}`}>
                  <span className="day-val tnum">{d.cuts || ''}</span>
                  <div className="day-bar" style={{ height: `${(d.cuts / maxDay) * 100}%` }} />
                  <span className="day-lbl tnum">{d.day.slice(8)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title={t('stats.topLengths')}>
          {s.topLengths.length === 0 ? (
            <p className="muted">—</p>
          ) : (
            <ul className="top-list">
              {s.topLengths.map((x) => (
                <li key={x.length}>
                  <span className="tnum strong">{f.lenU(x.length)}</span>
                  <span className="tnum muted">× {x.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={t('stats.blades')}>
          <ul className="blade-usage">
            {blades.map((b) => (
              <li key={b.id}>
                <div className="row between">
                  <b>{b.name}</b>
                  <span className="tnum">
                    {f.num(bladeHours(b), 1)} / {b.sharpenEveryHours} h
                  </span>
                </div>
                <div className={`progress ${needsSharpening(b) ? 'bad' : sharpenProgress(b) > 0.8 ? 'warn' : ''}`}>
                  <span style={{ width: `${Math.min(100, sharpenProgress(b) * 100)}%` }} />
                </div>
                {needsSharpening(b) && (
                  <div className="warn-text small">
                    <Icon name="alert" size={14} /> {t('blade.sharpenNow')}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
