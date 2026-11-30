import { diffWords } from 'diff';
import { type CSSProperties, Fragment, type ReactNode } from 'react';
import type { Template, TemplateContext } from '../../core/types.js';
import { colors, textStyle, typography } from '../../core/typography.js';
import { calculateMetricDelta, type DiffLine, diffLines, displayValue } from './comparison.js';
import { comparisonMock } from './mock.js';
import { comparisonPresets } from './presets.js';
import { type ComparisonData, type ComparisonModule, comparisonSchema } from './schema.js';

const column: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  minWidth: 0,
};
const border = '0.5px solid ' + colors.border;
const tones = {
  green: { color: '#15803d', backgroundColor: '#f0fdf4' },
  red: { color: '#be123c', backgroundColor: '#fff1f2' },
  gray: { color: colors.muted, backgroundColor: '#f6f8fa' },
};
const diffTones = { del: tones.red, add: tones.green, same: { color: colors.muted } };
function Text({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: 'block', minWidth: 0, ...textStyle, ...style }}>{children}</div>;
}
function Empty({ children = '暂无可展示数据' }: { children?: ReactNode }) {
  return <Text style={{ padding: 18, textAlign: 'center', color: colors.muted }}>{children}</Text>;
}
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function foldWordContext(value: string, hasChangeBefore: boolean, hasChangeAfter: boolean) {
  if (value.length <= 40 || (!hasChangeBefore && !hasChangeAfter)) return value;
  const characters = Array.from(graphemes.segment(value), part => part.segment);
  if (characters.length <= 40) return value;
  const start = hasChangeBefore ? characters.slice(0, 12).join('') : '';
  const end = hasChangeAfter ? characters.slice(-12).join('') : '';
  return start + '…' + end;
}
function DiffText({ line }: { line: DiffLine }) {
  if (line.counterpart === undefined) return <span>{line.text || '\u00a0'}</span>;
  const before = line.kind === 'del' ? line.text : line.counterpart;
  const after = line.kind === 'add' ? line.text : line.counterpart;
  return (
    <span>
      {diffWords(before, after).map((change, index, changes) => {
        if (line.kind === 'del' ? change.added : change.removed) return null;
        return (
          <span
            key={index}
            style={
              change.added || change.removed ? { backgroundColor: line.kind === 'del' ? '#fecdd3' : '#bbf7d0' } : {}
            }
          >
            {change.added || change.removed
              ? change.value
              : foldWordContext(change.value, index > 0, index < changes.length - 1)}
          </span>
        );
      })}
    </span>
  );
}
function ModuleBody({ module, index, context }: { module: ComparisonModule; index: number; context: TemplateContext }) {
  const mono = context.monospaceFontFamily;
  switch (module.type) {
    case 'metric':
      return module.items.length ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) 12px minmax(0, 1fr) minmax(0, 0.7fr)',
            columnGap: 8,
            padding: '0 12px',
            alignItems: 'center',
          }}
        >
          {module.items.map((item, i) => {
            const delta = calculateMetricDelta(item.before, item.after);
            const cell = { padding: '10px 0', borderTop: i ? border : undefined, fontFamily: mono };
            return (
              <Fragment key={i}>
                <Text style={{ ...cell, color: colors.muted, fontFamily: context.fontFamily }}>
                  {item.label?.trim() || '指标 ' + (i + 1)}
                </Text>
                <Text style={{ ...cell, color: colors.muted, textDecoration: 'line-through', textAlign: 'right' }}>
                  {displayValue(item.before)}
                </Text>
                <Text style={{ ...cell, color: colors.muted }}>→</Text>
                <Text style={{ ...cell, ...typography.body, fontWeight: 700, textAlign: 'right' }}>
                  {displayValue(item.after)}
                </Text>
                <Text
                  style={{
                    ...cell,
                    ...typography.meta,
                    textAlign: 'right',
                    color: tones[delta.trend === 'up' ? 'green' : delta.trend === 'down' ? 'red' : 'gray'].color,
                  }}
                >
                  {delta.label ?? ''}
                </Text>
              </Fragment>
            );
          })}
        </div>
      ) : (
        <Empty />
      );
    case 'text':
      return (
        <div style={{ display: 'flex', padding: 12, gap: 10 }}>
          {(['before', 'after'] as const).map(side => (
            <div key={side} style={{ ...column, width: '50%', padding: '10px 12px', border, borderRadius: 8, gap: 6 }}>
              <Text style={{ ...typography.meta, color: side === 'after' ? '#2563eb' : colors.muted }}>
                {side === 'after' ? '更新后 / AFTER' : '更新前 / BEFORE'}
              </Text>
              <Text style={{ ...typography.compact }}>{module[side] || '—'}</Text>
            </div>
          ))}
        </div>
      );
    case 'diff': {
      const lines = diffLines(module.before, module.after);
      return (
        <div style={{ ...column, ...typography.compact }}>
          {lines.length ? (
            lines.map((line, i) =>
              line.kind === 'folded' ? (
                <Text key={i} style={{ ...typography.meta, ...tones.gray, padding: '4px 12px', textAlign: 'center' }}>
                  {'已折叠 ' + line.count + ' 行未变内容'}
                </Text>
              ) : (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    padding: '6px 12px',
                    ...diffTones[line.kind],
                  }}
                >
                  <span style={{ width: 20, flexShrink: 0, fontFamily: mono }}>
                    {line.kind === 'del' ? '−' : line.kind === 'add' ? '+' : ''}
                  </span>
                  <Text style={{ flex: 1 }}>
                    <DiffText line={line} />
                  </Text>
                </div>
              ),
            )
          ) : (
            <Empty>前后均无内容</Empty>
          )}
        </div>
      );
    }
    case 'image': {
      const sides = (['before', 'after'] as const).map(side => {
        const source = context.assets[index + '-' + side];
        return { side, source, ratio: source ? source.width / source.height : 1 };
      });
      const minRatio = Math.min(...sides.map(image => image.ratio));
      const stacked =
        sides.some(image => image.source) && sides.some(image => !image.source || image.ratio > 2 * minRatio);
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: stacked ? 'column' : 'row',
            alignItems: 'flex-end',
            padding: 12,
            gap: 12,
          }}
        >
          {sides.map(({ side, source, ratio }) => (
            <div
              key={side}
              style={{ ...column, ...(!stacked && { flexBasis: 0, flexGrow: ratio / minRatio }), gap: 6 }}
            >
              <Text style={{ ...typography.meta, color: side === 'after' ? '#2563eb' : colors.muted }}>
                {module[side].label?.trim() || (side === 'after' ? '更新后' : '更新前')}
              </Text>
              {source ? (
                <img src={source.src} style={{ width: '100%', aspectRatio: ratio, objectFit: 'contain' }} />
              ) : (
                <Text style={{ color: colors.muted }}>{module[side].url ? '图片加载失败' : '暂无图片'}</Text>
              )}
            </div>
          ))}
        </div>
      );
    }
    case 'entity':
      return (
        <div style={column}>
          {module.items.length ? (
            module.items.map((entity, i) => (
              <div key={i} style={{ ...column, padding: '12px 14px', borderTop: i ? border : undefined, gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', flex: 1, gap: 8, minWidth: 0 }}
                  >
                    <Text style={{ ...typography.body, fontWeight: 700 }}>{entity.name.trim() || '未命名实体'}</Text>
                    {entity.handle?.trim() && <Text style={{ color: colors.muted }}>{entity.handle.trim()}</Text>}
                  </div>
                  <Text
                    style={{ maxWidth: '45%', padding: '6px 10px', borderRadius: 18, ...tones[entity.color ?? 'gray'] }}
                  >
                    {entity.action.trim() || '—'}
                  </Text>
                </div>
                {entity.bio?.trim() && (
                  <Text style={{ padding: '10px 12px', border, borderRadius: 8, ...typography.compact }}>
                    {entity.bio.trim()}
                  </Text>
                )}
              </div>
            ))
          ) : (
            <Empty>暂无实体变更</Empty>
          )}
        </div>
      );
  }
}
export const comparison: Template<ComparisonData> = {
  id: 'comparison',
  name: '数据对比',
  description: '指标增减、文本前后对照、逐行与词级差异、图片及实体列表变更。',
  schema: comparisonSchema,
  sizing: { mode: 'auto-height', width: 600, clipOverflow: true },
  mock: comparisonMock,
  presets: comparisonPresets,
  assets: async (data, images) => {
    const entries = await Promise.all(
      data.modules.flatMap((module, index) =>
        module.type === 'image'
          ? (['before', 'after'] as const)
              .filter(side => module[side].url)
              .map(
                async side => [index + '-' + side, await images.get(module[side].url).catch(() => undefined)] as const,
              )
          : [],
      ),
    );
    return Object.fromEntries(entries);
  },
  render: (data, context) => (
    <div style={{ ...column, ...typography.compact, flexShrink: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          paddingBottom: 14,
          borderBottom: border,
        }}
      >
        <div style={{ ...column, flex: 1 }}>
          <Text style={{ ...typography.section }}>{data.title.trim() || '数据对比'}</Text>
          {data.subtitle?.trim() && <Text style={{ marginTop: 4, color: colors.muted }}>{data.subtitle.trim()}</Text>}
        </div>
        {data.time?.trim() && (
          <Text
            style={{
              maxWidth: '42%',
              ...typography.meta,
              padding: '4px 8px',
              border,
              borderRadius: 6,
              ...tones.gray,
            }}
          >
            {data.time.trim()}
          </Text>
        )}
      </div>
      <div style={{ ...column, gap: 16, marginTop: 16 }}>
        {data.modules.map((module, index) => (
          <div key={index} style={{ ...column, border, borderRadius: 12, overflow: 'hidden' }}>
            {module.name?.trim() && (
              <Text
                style={{
                  padding: '8px 12px',
                  ...typography.body,
                  fontWeight: 700,
                  backgroundColor: '#f6f8fa',
                  borderBottom: border,
                }}
              >
                {module.name.trim()}
              </Text>
            )}
            <ModuleBody module={module} index={index} context={context} />
          </div>
        ))}
      </div>
    </div>
  ),
};
