import { useMemo, useState } from 'react';
import { useFmt, useT, type Key } from '../i18n';
import { useData } from '../store/data';
import type { Project } from '../domain/types';
import { Btn, Empty, Modal, Segmented, TextField, NumberField, toast } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { navigate } from '../ui/router';
import { DEMO_PROJECT } from './demoData';

type Filter = 'active' | 'done' | 'archived' | 'all';

export function projectProgress(p: Project) {
  let total = 0;
  let done = 0;
  for (const x of p.parts) {
    total += x.quantity;
    done += Math.min(x.done, x.quantity);
  }
  return { total, done, pct: total ? (done / total) * 100 : 0 };
}

export function ProjectsScreen() {
  const t = useT();
  const f = useFmt();
  const projects = useData((s) => s.projects);
  const { createProject, duplicateProject, setArchived, deleteProject } = useData.getState();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<Project | null>(null);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter === 'active' && (p.archived || p.status === 'done')) return false;
      if (filter === 'done' && p.status !== 'done') return false;
      if (filter === 'archived' && !p.archived) return false;
      if (!needle) return true;
      return [p.name, p.client, p.material, p.notes].some((s) => s?.toLowerCase().includes(needle));
    });
  }, [projects, q, filter]);

  return (
    <div className="screen">
      <div className="screen-head">
        <div>
          <h1>{t('projects.title')}</h1>
          <p className="sub">{t('projects.subtitle', { n: projects.filter((p) => !p.archived).length })}</p>
        </div>
        <Btn kind="primary" size="lg" icon="plus" onClick={() => setCreating(true)}>
          {t('projects.new')}
        </Btn>
      </div>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={20} />
          <input aria-label={t('common.search')} placeholder={t('projects.searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Segmented
          label={t('projects.filter')}
          value={filter}
          onChange={setFilter}
          options={(['active', 'done', 'archived', 'all'] as Filter[]).map((v) => ({ value: v, label: t(`projects.f.${v}` as Key) }))}
        />
      </div>
      {projects.length === 0 && (
        <div className="banner info saw-note" role="note" data-testid="saw-note">
          <Icon name="saw" />
          <span>{t('projects.sawNote')}</span>
        </div>
      )}
      {list.length === 0 ? (
        <Empty
          icon="folder"
          title={projects.length ? t('projects.noMatch') : t('projects.empty')}
          text={projects.length ? undefined : t('projects.emptyText')}
          action={
            projects.length ? undefined : (
              <div className="row gap">
                <Btn kind="primary" icon="plus" onClick={() => setCreating(true)}>
                  {t('projects.new')}
                </Btn>
                <Btn
                  icon="star"
                  onClick={async () => {
                    const p = await createProject(structuredClone(DEMO_PROJECT()));
                    toast(t('projects.demoCreated'), 'ok');
                    navigate(`/project/${p.id}`);
                  }}
                >
                  {t('projects.loadDemo')}
                </Btn>
              </div>
            )
          }
        />
      ) : (
        <ul className="project-grid" aria-label={t('projects.title')}>
          {list.map((p) => {
            const pr = projectProgress(p);
            return (
              <li key={p.id} className={`project-card status-${p.status}`}>
                <a href={`#/project/${p.id}`} className="project-link" aria-label={p.name || t('projects.untitled')}>
                  <div className="pc-top">
                    <span className={`status-chip s-${p.status}`}>{t(`status.${p.status}` as Key)}</span>
                    <span className="muted small tnum">{p.date}</span>
                  </div>
                  <h3>{p.name || t('projects.untitled')}</h3>
                  <div className="pc-meta">
                    {p.client && (
                      <span>
                        <Icon name="tag" size={14} /> {p.client}
                      </span>
                    )}
                    <span>
                      <Icon name="layers" size={14} /> {p.material} {f.num(p.thickness)} mm
                    </span>
                  </div>
                  <div className="pc-stats">
                    <div>
                      <b className="tnum">{p.parts.length}</b>
                      <small>{t('projects.partsCount')}</small>
                    </div>
                    <div>
                      <b className="tnum">{pr.total}</b>
                      <small>{t('projects.pieces')}</small>
                    </div>
                    <div>
                      <b className="tnum">{Math.round(pr.pct)}%</b>
                      <small>{t('projects.progress')}</small>
                    </div>
                  </div>
                  <div className="progress" aria-hidden="true">
                    <span style={{ width: `${pr.pct}%` }} />
                  </div>
                </a>
                <button className="icon-btn pc-menu" aria-label={t('common.more')} aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)}>
                  <Icon name="more" />
                </button>
                {menu === p.id && (
                  <div className="menu" role="menu" onMouseLeave={() => setMenu(null)}>
                    <button role="menuitem" onClick={() => navigate(`/execute/${p.id}`)}>
                      <Icon name="play" size={18} /> {t('projects.startCut')}
                    </button>
                    <button
                      role="menuitem"
                      onClick={async () => {
                        setMenu(null);
                        await duplicateProject(p.id);
                        toast(t('projects.duplicated'), 'ok');
                      }}
                    >
                      <Icon name="copy" size={18} /> {t('projects.duplicate')}
                    </button>
                    <button
                      role="menuitem"
                      onClick={async () => {
                        setMenu(null);
                        await setArchived(p.id, !p.archived);
                      }}
                    >
                      <Icon name="archive" size={18} /> {p.archived ? t('projects.unarchive') : t('projects.archive')}
                    </button>
                    <button role="menuitem" className="danger" onClick={() => (setMenu(null), setConfirmDel(p))}>
                      <Icon name="trash" size={18} /> {t('common.delete')}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <NewProjectModal open={creating} onClose={() => setCreating(false)} />
      <Modal
        open={!!confirmDel}
        title={t('projects.deleteTitle')}
        onClose={() => setConfirmDel(null)}
        footer={
          <>
            <Btn onClick={() => setConfirmDel(null)}>{t('common.cancel')}</Btn>
            <Btn
              kind="danger"
              icon="trash"
              onClick={async () => {
                if (confirmDel) await deleteProject(confirmDel.id);
                setConfirmDel(null);
              }}
            >
              {t('common.delete')}
            </Btn>
          </>
        }
      >
        <p>{t('projects.deleteText', { name: confirmDel?.name ?? '' })}</p>
      </Modal>
    </div>
  );
}

function NewProjectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [client, setClient] = useState('');
  const [material, setMaterial] = useState('PAL');
  const [thickness, setThickness] = useState(18);
  const create = async () => {
    const p = await useData.getState().createProject({ name: name.trim() || t('projects.untitled'), client, material, thickness });
    setName('');
    setClient('');
    onClose();
    navigate(`/project/${p.id}`);
  };
  return (
    <Modal
      open={open}
      title={t('projects.new')}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>{t('common.cancel')}</Btn>
          <Btn kind="primary" icon="check" onClick={create}>
            {t('common.create')}
          </Btn>
        </>
      }
    >
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <TextField label={t('project.name')} value={name} onChange={setName} placeholder={t('project.namePh')} />
        <TextField label={t('project.client')} value={client} onChange={setClient} />
        <TextField label={t('project.material')} value={material} onChange={setMaterial} />
        <NumberField label={t('project.thickness')} value={thickness} onChange={setThickness} suffix="mm" />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
