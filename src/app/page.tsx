import { Suspense } from 'react';

import { MissingDetail, MonsterDetail } from '@/components/board/detail/monster-detail';
import { MainBoard } from '@/components/board/main/main-board';
import { BoardFrame, DetailSkeleton, MainSkeleton } from '@/components/board/shell/board-frame';
import { EmptyState } from '@/components/board/shell/empty-state';
import { FilterBar } from '@/components/board/shell/filter-bar';
import { parseFilters, parseMonster, parsePick } from '@/lib/board-filters';
import { dayRange, filterRows, stagesOf } from '@/lib/board-rows';
import { getDataRange, getFlow, getMonsterTrend, getPatches } from '@/server/data/board';
import { getMonsterDetail, getMonsterList, getPatchRisk } from '@/server/data/monsters';
import { isFixtureMissing } from '@/server/db/query';
import type { BoardFilters } from '@/types/board';

const FIXTURE_MISSING_MESSAGE = '녹화된 데이터에 없는 화면입니다';

interface DetailContentProps {
  monster: string | null;
  filters: BoardFilters;
}

// The open monster's detail (Figma detail 38:423 / 38:570), in the board's left slot. Without
// ?m= it renders nothing, so the slot's Suspense boundary is always mounted and already showing:
// opening, switching and filtering then keep the current screen until the new detail is ready
// (inside the navigation's transition) instead of falling back to the skeleton.
async function DetailContent({ monster, filters }: DetailContentProps) {
  if (!monster) return null;
  let loaded;
  try {
    loaded = await Promise.all([
      getMonsterList(filters.heavy, filters.period),
      getMonsterDetail(monster, filters.heavy, filters.period),
      getPatchRisk(monster, filters.heavy),
      getPatches(),
      // Flow picks belong to the overview only: the detail trend is always on all encounters.
      getMonsterTrend(monster, filters.heavy, {}),
      getDataRange(),
    ]);
  } catch (error) {
    // DATA_SOURCE=fixture: a query with no recording (its SQL changed after the recording).
    if (isFixtureMissing(error)) {
      return <MissingDetail monster={monster} message={FIXTURE_MISSING_MESSAGE} />;
    }
    throw error;
  }
  const [all, detail, patches, patchList, trend, range] = loaded;
  const row = all.find((r) => r.monster === monster);
  if (!row || !detail) {
    return <MissingDetail monster={monster} />;
  }
  // Ranks come from the whole batch; the list may hide a few low-encounter monsters.
  const ranks = all.flatMap((r) => (r.pentagonRank === null ? [] : [r.pentagonRank]));
  return (
    <MonsterDetail
      monster={monster}
      row={row}
      detail={detail}
      patches={patches}
      patchList={patchList}
      trend={trend}
      rangeLabel={dayRange(range)}
      filters={filters}
      rankOf={Math.max(ranks.length, ...ranks)}
    />
  );
}

// The board (Figma main / Desktop - 1, node 14:2), one page: the explorer list on the left, the
// overview or a monster's detail in the main area. ?m=<monster> opens the detail.
async function MainContent({ searchParams }: Pick<PageProps<'/'>, 'searchParams'>) {
  const query = await searchParams;
  const filters = parseFilters(query);
  const pick = parsePick(query);
  const asked = parseMonster(query);
  let loaded;
  try {
    loaded = await Promise.all([
      getMonsterList(filters.heavy, filters.period),
      getFlow(filters.heavy, filters.period),
    ]);
  } catch (error) {
    // DATA_SOURCE=fixture: a query whose SQL changed after the recording has no result. Show an
    // empty board instead of the error page, so the rest of the demo keeps working.
    if (isFixtureMissing(error)) {
      return (
        <div className="flex h-[200px] rounded-panel bg-panel">
          <EmptyState>{FIXTURE_MISSING_MESSAGE}</EmptyState>
        </div>
      );
    }
    throw error;
  }
  const [all, flow] = loaded;
  // Only a monster of this batch opens (and fetches) a detail; any other ?m= shows the overview,
  // so random strings never reach the detail queries or their cache.
  const monster = asked && all.some((r) => r.monster === asked) ? asked : null;
  return (
    <>
      <FilterBar
        filters={filters}
        pick={pick}
        stages={stagesOf(all)}
        basePath="/"
        monster={monster}
      />
      <div className="mt-(--space-panel-gap)">
        <MainBoard
          rows={filterRows(all, filters)}
          flow={flow}
          filters={filters}
          pick={pick}
          monster={monster}
          detail={
            <Suspense fallback={<DetailSkeleton />}>
              <DetailContent monster={monster} filters={filters} />
            </Suspense>
          }
        />
      </div>
    </>
  );
}

export default function Home({ searchParams }: PageProps<'/'>) {
  return (
    <BoardFrame>
      <Suspense fallback={<MainSkeleton />}>
        <MainContent searchParams={searchParams} />
      </Suspense>
    </BoardFrame>
  );
}
