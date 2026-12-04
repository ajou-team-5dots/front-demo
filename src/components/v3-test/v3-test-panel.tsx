'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { findDifference, lengthAt, pick, REL_TOLERANCE } from '@/lib/v3-compare';

// Load check for the dashboard v3 API, no design. One button calls home, dungeon and monster on
// A (/v3/mem, daily tables in memory) and B (/v3/db, ClickHouse) at once and shows the time of
// each, whether A and B agree, and a few numbers. Requests go through /api/v3 (dev server and
// Vercel preview). On a deployment the backend has no tables for B, so B fails there: it shows as
// an error, A shows as usual, and A and B are compared only when both answered.

type Screen = 'home' | 'dungeon' | 'monster';
type Source = 'mem' | 'db';

const SCREENS: readonly Screen[] = ['home', 'dungeon', 'monster'];
const SOURCES: readonly Source[] = ['mem', 'db'];
const SOURCE_LABEL: Record<Source, string> = { mem: 'A 메모리', db: 'B DB' };

interface Call {
  ms: number;
  status: number | null;
  serverTiming: string | null;
  json: unknown;
  error: string | null;
}

interface ScreenResult {
  query: string;
  calls: Record<Source, Call>;
  /** null = both answered and match; string = first difference; undefined = not comparable. */
  difference: string | null | undefined;
}

interface Inputs {
  end: string;
  n: string;
  cmpEnd: string;
  cmpN: string;
  kind: string;
  stage: string;
  scope: string;
  m: string;
  place: string;
  dim: string;
  group: string;
}

const INITIAL: Inputs = {
  end: '',
  n: '7',
  cmpEnd: '',
  cmpN: '',
  kind: '',
  stage: '0',
  scope: 'view',
  m: '',
  place: '전체',
  dim: 'wi',
  group: 'grade',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// GET /v3/meta: { days, kinds, stages, monsters: [{ id, name, role, tier, places }], events }.
// places run most-used first and leave out '전체', which the dropdown adds at the front.
interface MonsterMeta {
  id: string;
  name: string;
  places: string[];
}

interface V3Meta {
  days: string[];
  kinds: string[];
  stages: string[];
  monsters: MonsterMeta[];
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

const parseMeta = (json: unknown): V3Meta => {
  if (!isRecord(json)) return { days: [], kinds: [], stages: [], monsters: [] };
  const monsters = Array.isArray(json.monsters) ? json.monsters.filter(isRecord) : [];
  return {
    days: strings(json.days),
    kinds: strings(json.kinds),
    stages: strings(json.stages),
    monsters: monsters.map((m) => ({
      id: String(m.id),
      name: String(m.name ?? m.id),
      places: strings(m.places),
    })),
  };
};

interface Option {
  value: string;
  /** Shown next to the value in the dropdown (monster name for an id). */
  label?: string;
}

const asOptions = (values: readonly string[]): Option[] => values.map((value) => ({ value }));

const queryFor = (screen: Screen, v: Inputs): string => {
  const params: Record<Screen, Record<string, string>> = {
    home: { end: v.end, n: v.n, cmpEnd: v.cmpEnd, cmpN: v.cmpN },
    dungeon: { kind: v.kind, stage: v.stage, end: v.end, n: v.n, scope: v.scope },
    monster: {
      m: v.m,
      place: v.place,
      end: v.end,
      n: v.n,
      scope: v.scope,
      dim: v.dim,
      group: v.group,
    },
  };
  // Empty optional values are left out rather than sent as "".
  const filled = Object.entries(params[screen]).filter(([, value]) => value !== '');
  return new URLSearchParams(filled).toString();
};

async function callOnce(path: string): Promise<Call> {
  const started = performance.now();
  try {
    const response = await fetch(`/api/v3/${path}`, { cache: 'no-store' });
    const text = await response.text();
    const ms = performance.now() - started;
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return {
      ms,
      status: response.status,
      serverTiming: response.headers.get('server-timing'),
      json,
      error: response.ok ? null : `HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      ms: performance.now() - started,
      status: null,
      serverTiming: null,
      json: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const highlights = (screen: Screen, json: unknown): [string, string][] => {
  const count = (value: number | null) => (value === null ? '-' : String(value));
  if (screen === 'home') {
    const rows = pick(json, 'diff.rows');
    const cells = Array.isArray(rows)
      ? rows.reduce<number>((sum, row) => {
          const rowCells = pick(row, 'cells');
          return sum + (isRecord(rowCells) ? Object.keys(rowCells).length : 0);
        }, 0)
      : null;
    return [
      ['trend 날짜 수', count(lengthAt(json, 'trend.days'))],
      ['diff 줄 수', count(lengthAt(json, 'diff.rows'))],
      ['diff 칸 수', count(cells)],
      ['progress 날짜 수', count(lengthAt(json, 'progress.days'))],
    ];
  }
  if (screen === 'dungeon') {
    return [
      ['recent 날짜 수', count(lengthAt(json, 'recent.days'))],
      ['monTable 줄 수', count(lengthAt(json, 'monTable'))],
      ['deathRuns 줄 수', count(lengthAt(json, 'deathRuns'))],
    ];
  }
  return [
    ['kpi', JSON.stringify(pick(json, 'kpi')) ?? '-'],
    ['m78 날짜 수', count(lengthAt(json, 'm78.days'))],
    ['m6 기술 수', count(lengthAt(json, 'm6'))],
  ];
};

function Field({
  label,
  name,
  value,
  onChange,
  options,
}: {
  label: string;
  name: keyof Inputs;
  value: string;
  onChange: (name: keyof Inputs, value: string) => void;
  options?: readonly Option[];
}) {
  const id = `v3-field-${name}`;
  const listId = options && options.length > 0 ? `v3-list-${name}` : undefined;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        className="rounded border px-2 py-1"
        name={name}
        value={value}
        list={listId}
        onChange={(event) => onChange(name, event.target.value)}
      />
      {listId && (
        <datalist id={listId}>
          {options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label ?? option.value}
            </option>
          ))}
        </datalist>
      )}
    </div>
  );
}

export function V3TestPanel() {
  const [meta, setMeta] = useState<Call | null>(null);
  const [inputs, setInputs] = useState<Inputs>(INITIAL);
  const [results, setResults] = useState<Partial<Record<Screen, ScreenResult>>>({});
  const [running, setRunning] = useState(false);
  const [totalMs, setTotalMs] = useState<number | null>(null);

  useEffect(() => {
    callOnce('meta').then(setMeta);
  }, []);

  // A new monster has its own places, so the place goes back to '전체'.
  const set = (name: keyof Inputs, value: string) =>
    setInputs((current) => ({
      ...current,
      [name]: value,
      ...(name === 'm' && { place: '전체' }),
    }));

  const run = async () => {
    setRunning(true);
    const started = performance.now();
    const queries = SCREENS.map((screen) => [screen, queryFor(screen, inputs)] as const);
    const calls = await Promise.all(
      queries.flatMap(([screen, query]) =>
        SOURCES.map((source) => callOnce(`${source}/${screen}?${query}`)),
      ),
    );
    setTotalMs(performance.now() - started);
    setResults(
      Object.fromEntries(
        queries.map(([screen, query], i) => {
          const mem = calls[i * 2];
          const db = calls[i * 2 + 1];
          const comparable = !mem.error && !db.error;
          return [
            screen,
            {
              query,
              calls: { mem, db },
              difference: comparable ? findDifference(mem.json, db.json) : undefined,
            },
          ];
        }),
      ),
    );
    setRunning(false);
  };

  const metaJson = meta?.json;
  const parsed = parseMeta(metaJson);
  const days = asOptions(parsed.days);
  const kinds = asOptions(parsed.kinds);
  // Fixed fallback while meta is missing: 0 = all stages, 2–5 (stage 1 has no dungeon kind).
  const stages = asOptions(parsed.stages.length > 0 ? parsed.stages : ['0', '2', '3', '4', '5']);
  const monsters = parsed.monsters.map((m) => ({ value: m.id, label: m.name }));
  const places = asOptions([
    '전체',
    ...(parsed.monsters.find((m) => m.id === inputs.m)?.places ?? []),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <h1 className="text-xl font-semibold">v3 데이터 불러오기 확인</h1>

      <section className="flex flex-col gap-2 text-sm">
        <p>
          /v3/meta: {meta === null && '불러오는 중'}
          {meta?.error && `오류 ${meta.error}`}
          {meta &&
            !meta.error &&
            `날짜 ${days.length} · 던전 ${kinds.length} · 몬스터 ${monsters.length}`}
        </p>
        {meta && (
          <details>
            <summary>meta 원본</summary>
            <pre className="max-h-64 overflow-auto text-xs">
              {JSON.stringify(meta.json, null, 2)}
            </pre>
          </details>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="끝 날짜 end" name="end" value={inputs.end} onChange={set} options={days} />
        <Field label="일수 n" name="n" value={inputs.n} onChange={set} />
        <Field
          label="비교 끝 cmpEnd(선택)"
          name="cmpEnd"
          value={inputs.cmpEnd}
          onChange={set}
          options={days}
        />
        <Field label="비교 일수 cmpN(선택)" name="cmpN" value={inputs.cmpN} onChange={set} />
        <Field label="던전 kind" name="kind" value={inputs.kind} onChange={set} options={kinds} />
        <Field
          label="단계 stage"
          name="stage"
          value={inputs.stage}
          onChange={set}
          options={stages}
        />
        <Field
          label="범위 scope"
          name="scope"
          value={inputs.scope}
          onChange={set}
          options={asOptions(['view', 'all'])}
        />
        <Field label="몬스터 m" name="m" value={inputs.m} onChange={set} options={monsters} />
        <Field
          label="장소 place"
          name="place"
          value={inputs.place}
          onChange={set}
          options={places}
        />
        <Field
          label="기준 dim"
          name="dim"
          value={inputs.dim}
          onChange={set}
          options={asOptions(['wi', 'lb', 'at'])}
        />
        <Field
          label="비교군 group"
          name="group"
          value={inputs.group}
          onChange={set}
          options={asOptions(['grade', 'place'])}
        />
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={run} disabled={running}>
          {running ? '불러오는 중' : '메인·던전·몬스터 A/B 불러오기'}
        </Button>
        {totalMs !== null && (
          <span className="text-sm text-muted-foreground">
            6개 병렬 전체 {totalMs.toFixed(0)} ms
          </span>
        )}
      </div>

      {SCREENS.map((screen) => {
        const result = results[screen];
        if (!result) return null;
        const { mem, db } = result.calls;
        let verdict = '비교 안 함: A·B 모두 실패';
        if (mem.error && !db.error) verdict = '비교 안 함: A 실패';
        if (!mem.error && db.error) verdict = '비교 안 함: B 실패(A만 확인)';
        if (result.difference === null) verdict = `같음 (상대오차 ${REL_TOLERANCE})`;
        else if (result.difference !== undefined) verdict = `다름: ${result.difference}`;
        return (
          <section key={screen} className="flex flex-col gap-2 rounded border p-4 text-sm">
            <h2 className="font-semibold">
              {screen} <span className="font-normal text-muted-foreground">?{result.query}</span>
            </h2>
            <p>A·B: {verdict}</p>
            <table className="w-full text-left">
              <thead className="text-muted-foreground">
                <tr>
                  <th>경로</th>
                  <th>상태</th>
                  <th>브라우저 측정</th>
                  <th>Server-Timing</th>
                  {highlights(screen, null).map(([label]) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SOURCES.map((source) => {
                  const call = result.calls[source];
                  return (
                    <tr key={source}>
                      <td>{SOURCE_LABEL[source]}</td>
                      <td>{call.error ?? call.status}</td>
                      <td>{call.ms.toFixed(0)} ms</td>
                      <td className="font-mono text-xs">{call.serverTiming ?? '-'}</td>
                      {highlights(screen, call.json).map(([label, value]) => (
                        <td key={label} className="font-mono text-xs">
                          {value}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {SOURCES.map((source) => (
              <details key={source}>
                <summary>{SOURCE_LABEL[source]} 원본 JSON</summary>
                <pre className="max-h-96 overflow-auto text-xs">
                  {JSON.stringify(result.calls[source].json, null, 2)}
                </pre>
              </details>
            ))}
          </section>
        );
      })}
    </main>
  );
}
