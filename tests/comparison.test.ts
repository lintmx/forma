import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { loadFonts } from '../src/core/fonts.js';
import { ImageStore } from '../src/core/images.js';
import { Renderer } from '../src/core/renderer.js';
import { calculateMetricDelta, diffLines } from '../src/templates/comparison/comparison.js';
import { comparison } from '../src/templates/comparison/index.js';
import { comparisonSchema } from '../src/templates/comparison/schema.js';
import { createTemplateRegistry } from '../src/templates/index.js';
import { testImage } from './fixtures/image.js';

let renderer: Renderer;
beforeAll(async () => {
  const registry = createTemplateRegistry();
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  renderer = new Renderer(config, await loadFonts(config.fontConfig), registry);
});
afterEach(() => vi.restoreAllMocks());
it('calculates formatted metric deltas and pairs changed lines', () => {
  expect(calculateMetricDelta('12,580', '13,024')).toEqual({ label: '+444', trend: 'up' });
  expect(calculateMetricDelta('3.20%', '4.85%')).toEqual({ label: '+1.65%', trend: 'up' });
  expect(calculateMetricDelta(328, 325)).toEqual({ label: '-3', trend: 'down' });
  expect(calculateMetricDelta(0, 0)).toEqual({ label: '0', trend: 'neutral' });
  expect(calculateMetricDelta('未知', '正常').label).toBeNull();
  expect(diffLines('a\r\nb', 'a\nc')).toEqual([
    { kind: 'same', text: 'a' },
    { kind: 'del', text: 'b', counterpart: 'c' },
    { kind: 'add', text: 'c', counterpart: 'b' },
  ]);
});
it('shares overlapping context once and pairs changes only within the same run', () => {
  expect(diffLines('开头\r\n\r\n删除\r\n保留\r\n末尾', '开头\n\n保留\n新增\n末尾')).toEqual([
    { kind: 'same', text: '开头' },
    { kind: 'same', text: '' },
    { kind: 'del', text: '删除' },
    { kind: 'same', text: '保留' },
    { kind: 'add', text: '新增' },
    { kind: 'same', text: '末尾' },
  ]);
  expect(diffLines('a\n\n', 'a\n\n')).toEqual([{ kind: 'folded', count: 2 }]);
  expect(diffLines('', '')).toEqual([]);
});
it('keeps two lines beside each change and counts only the omitted lines', () => {
  const before = 'A\nB\nC\n删除\n1\n2\n3\n4\n5\n6\nX\nY\nZ';
  const after = 'A\nB\nC\n1\n2\n3\n4\n5\n6\n新增\nX\nY\nZ';
  expect(diffLines(before, after)).toEqual([
    { kind: 'folded', count: 1 },
    { kind: 'same', text: 'B' },
    { kind: 'same', text: 'C' },
    { kind: 'del', text: '删除' },
    { kind: 'same', text: '1' },
    { kind: 'same', text: '2' },
    { kind: 'folded', count: 2 },
    { kind: 'same', text: '5' },
    { kind: 'same', text: '6' },
    { kind: 'add', text: '新增' },
    { kind: 'same', text: 'X' },
    { kind: 'same', text: 'Y' },
    { kind: 'folded', count: 1 },
  ]);
});
it('shortens long matching text around word changes without splitting graphemes', () => {
  const context = '👩🏽‍💻'.repeat(48);
  const markup = renderToStaticMarkup(
    comparison.render(
      {
        title: '更新',
        modules: [
          {
            type: 'diff',
            before: context + '旧' + context + '慢' + context,
            after: context + '新' + context + '快' + context,
          },
        ],
      },
      { assets: {}, fontFamily: 'sans-serif', monospaceFontFamily: 'monospace' },
    ),
  );
  const kept = '👩🏽‍💻'.repeat(12);
  expect(markup).toContain('>…' + kept + '</span>');
  expect(markup).toContain('>' + kept + '…' + kept + '</span>');
  expect(markup).toContain('>' + kept + '…</span>');
  for (const word of ['旧', '新', '慢', '快']) expect(markup).toContain('>' + word + '</span>');
});
it('validates each module and rejects mismatched content and legacy render options', () => {
  expect(comparisonSchema.safeParse(comparison.mock).success).toBe(true);
  for (const module of [
    { type: 'text', before: {}, after: '' },
    { type: 'metric', items: [{ before: 1 }] },
    { type: 'entity', items: [{ name: 'a' }] },
    { type: 'image', before: { url: 'ftp://example.com/a' }, after: { url: '' } },
  ]) {
    expect(comparisonSchema.safeParse({ title: '', modules: [module] }).success).toBe(false);
  }
  expect(comparisonSchema.safeParse({ ...comparison.mock, watermark: 'legacy' }).success).toBe(false);
});
it.each([
  { layout: 'row', beforeWidth: 80, beforeHeight: 60, afterWidth: 120, afterHeight: 60 },
  { layout: 'stack', beforeWidth: 480, beforeHeight: 96, afterWidth: 60, afterHeight: 120 },
])(
  'renders all modules and fills the image $layout without cropping',
  async ({ layout, beforeWidth, beforeHeight, afterWidth, afterHeight }) => {
    function markedImage(width: number, height: number, red: number) {
      const topLeft = Buffer.from([red, 65, 28, 255]);
      const bottomRight = Buffer.from([red, 122, 184, 255]);
      const image = new PNG({ width, height });
      image.data.fill(Buffer.from([188, 211, 216, 255]));
      for (let y = 0; y < 12; y++) {
        const start = y * width * 4;
        const end = (height - y) * width * 4;
        image.data.fill(topLeft, start, start + 12 * 4);
        image.data.fill(bottomRight, end - 12 * 4, end);
      }
      return { asset: testImage(PNG.sync.write(image)), topLeft, bottomRight };
    }
    const before = markedImage(beforeWidth, beforeHeight, 224);
    const after = markedImage(afterWidth, afterHeight, 24);
    vi.spyOn(ImageStore.prototype, 'get').mockImplementation(async url =>
      url.endsWith('before.png') ? before.asset : after.asset,
    );
    const data = structuredClone(comparison.mock);
    const module = data.modules.find(module => module.type === 'image')!;
    module.before.url = 'https://example.com/before.png';
    module.after.url = 'https://example.com/after.png';
    const result = await renderer.render({
      template: 'comparison',
      data,
      format: 'png',
      watermark: 'Generated by Forma',
    });
    expect(result.width).toBe(1200);
    expect(result.height).toBeGreaterThan(700);
    expect(result.warnings).toEqual([]);
    const png = PNG.sync.read(Buffer.from(result.body));
    function bounds({ asset, topLeft, bottomRight }: typeof before) {
      const start = png.data.indexOf(topLeft) / 4;
      const end = png.data.lastIndexOf(bottomRight) / 4;
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      const x = start % png.width;
      const y = Math.floor(start / png.width);
      const width = (end % png.width) - x + 1;
      const height = Math.floor(end / png.width) - y + 1;
      expect(Math.abs(height - (width * asset.height) / asset.width)).toBeLessThan(3);
      return { x, y, width, height };
    }
    const first = bounds(before);
    const second = bounds(after);
    if (layout === 'row') {
      expect(first.y).toBe(second.y);
      expect(Math.abs(first.height - second.height)).toBeLessThanOrEqual(1);
      expect(second.x - first.x - first.width).toBe(24);
      expect(first.width + second.width).toBeGreaterThan(1000);
    } else {
      expect(second.y).toBeGreaterThan(first.y + first.height);
      expect(first.x).toBe(second.x);
      expect(first.width).toBe(second.width);
      expect(first.width).toBeGreaterThan(1000);
    }
    await mkdir('artifacts/comparison', { recursive: true });
    await writeFile(
      layout === 'row' ? 'artifacts/comparison/preview.png' : 'artifacts/comparison/stack.png',
      result.body,
    );
  },
);
it('retains displayable prefixes of texts, modules and lists without splitting surrogate pairs', () => {
  const prefix = '文'.repeat(7999);
  const entities = Array.from({ length: 51 }, (_, i) => ({ name: String(i), action: '新增关注' }));
  const metrics = entities.map((_, i) => ({ before: i, after: i + 1 }));
  const diff = { type: 'diff', before: prefix + '😀', after: prefix.slice(1) + '😀尾' };
  const data = comparisonSchema.parse({
    title: '更新',
    modules: [{ type: 'entity', items: entities }, { type: 'metric', items: metrics }, ...Array(29).fill(diff)],
  });
  expect(data.modules).toHaveLength(30);
  expect(data.modules[0]).toEqual({ type: 'entity', items: entities.slice(0, 50) });
  expect(data.modules[1]).toEqual({ type: 'metric', items: metrics.slice(0, 50) });
  expect(data.modules[2]).toEqual({ type: 'diff', before: prefix, after: prefix.slice(1) + '😀' });
});
it.each([{ MAX_HEIGHT: '640' }, { MAX_PIXELS: '769199' }])(
  'clips long comparisons to a single PNG within %o',
  async limits => {
    const config = loadConfig(limits);
    const limited = new Renderer(config, await loadFonts(config.fontConfig), createTemplateRegistry());
    const request = {
      template: 'comparison',
      format: 'png' as const,
      watermark: 'Forma',
      data: {
        title: '关注变更',
        modules: [
          { type: 'entity', items: Array.from({ length: 75 }, (_, i) => ({ name: '用户' + i, action: '新增关注' })) },
          { type: 'diff', before: '旧简介', after: '新简介\n'.repeat(2200) },
        ],
      },
    };
    const clipped = PNG.sync.read(Buffer.from((await limited.render(request)).body));
    expect([clipped.width, clipped.height]).toEqual([1200, 640]);
    const reference = PNG.sync.read(
      Buffer.from(
        (
          await renderer.render({
            ...request,
            data: { ...request.data, modules: [request.data.modules[0]!] },
          })
        ).body,
      ),
    );
    expect(
      clipped.data.subarray(0, 480 * clipped.width * 4).equals(reference.data.subarray(0, 480 * reference.width * 4)),
    ).toBe(true);
  },
);
it('renders empty modules, long multilingual text and failed image fallback', async () => {
  vi.spyOn(ImageStore.prototype, 'get').mockRejectedValue(new Error('Image unavailable'));
  const result = await renderer.render({
    template: 'comparison',
    format: 'png',
    data: {
      title: '数据对比',
      modules: [
        { type: 'metric', items: [] },
        { type: 'entity', items: [] },
        { type: 'diff', before: '', after: '' },
        { type: 'text', before: '多语言 中文 日本語 English '.repeat(20), after: 'LongUnbrokenText'.repeat(30) },
        { type: 'image', before: { url: 'https://example.com/missing.png' }, after: { url: '' } },
      ],
    },
  });
  expect(result.warnings).toEqual(['IMAGE_UNAVAILABLE']);
  expect(PNG.sync.read(Buffer.from(result.body)).width).toBe(1200);
});
