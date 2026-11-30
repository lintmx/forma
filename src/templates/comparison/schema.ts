import { z } from 'zod';
import { assetUrlSchema } from '../../core/asset-url.js';

function clippedText(limit: number) {
  return z
    .string()
    .overwrite(value => (value.length > limit ? value.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '') : value));
}

function firstItems<T extends z.ZodArray>(limit: number, schema: T) {
  return z.preprocess(value => (Array.isArray(value) && value.length > limit ? value.slice(0, limit) : value), schema);
}

const shortText = clippedText(160);
const name = shortText.optional().describe('模块标题，省略或留空时隐藏');
const value = z.union([shortText, z.number()]);
const text = clippedText(8000);
const image = z
  .object({
    url: z
      .union([z.literal(''), assetUrlSchema])
      .describe('HTTP(S)、file://、asset:id 或相对路径的图片地址；空字符串显示暂无图片'),
    label: shortText.optional().describe('图片标签，默认更新前或更新后'),
  })
  .strict();
export const comparisonSchema = z
  .object({
    title: shortText.describe('主标题，空白时显示数据对比'),
    subtitle: clippedText(400).optional().describe('可选副标题'),
    time: clippedText(80).optional().describe('对比时间或更新时间'),
    modules: firstItems(
      30,
      z
        .array(
          z.discriminatedUnion('type', [
            z
              .object({
                type: z.literal('metric'),
                name,
                items: firstItems(
                  50,
                  z.array(z.object({ label: shortText.optional(), before: value, after: value }).strict()),
                ),
              })
              .strict(),
            z.object({ type: z.literal('text'), name, before: text, after: text }).strict(),
            z.object({ type: z.literal('diff'), name, before: text, after: text }).strict(),
            z.object({ type: z.literal('image'), name, before: image, after: image }).strict(),
            z
              .object({
                type: z.literal('entity'),
                name,
                items: firstItems(
                  50,
                  z.array(
                    z
                      .object({
                        name: shortText,
                        handle: shortText.optional(),
                        bio: clippedText(2000).optional(),
                        action: shortText,
                        color: z.enum(['green', 'red', 'gray']).optional(),
                      })
                      .strict(),
                  ),
                ),
              })
              .strict(),
          ]),
        )
        .min(1),
    ).describe('按顺序显示的指标、文本、逐行差异、图片或实体模块'),
  })
  .strict();
export type ComparisonData = z.infer<typeof comparisonSchema>;
export type ComparisonModule = ComparisonData['modules'][number];
