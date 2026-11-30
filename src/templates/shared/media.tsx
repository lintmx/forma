import type { CSSProperties, ReactNode } from 'react';
import type { ImageAsset } from '../../core/images.js';
import type { TemplateContext } from '../../core/types.js';
import { colors, typography } from '../../core/typography.js';
import type { Media, MediaLayout } from './media-schema.js';

function imageRatio(source?: ImageAsset) {
  if (!source) return 4 / 3;
  const { width, height } = source;
  return width / height;
}

function MediaItem({
  item,
  source,
  style,
  fit = 'contain',
}: {
  item: Media;
  source?: ImageAsset;
  style?: CSSProperties;
  fit?: 'contain' | 'cover' | 'fill';
}) {
  const audio = item.type === 'audio' && !item.previewUrl;
  return (
    <div
      style={{
        display: 'flex',
        boxSizing: 'border-box',
        position: 'relative',
        flexDirection: 'column',
        minWidth: 0,
        overflow: 'hidden',
        backgroundColor: '#f6f7f8',
        ...style,
        ...(fit !== 'cover' && source ? { aspectRatio: imageRatio(source) } : {}),
      }}
    >
      {source ? (
        <img
          src={source.src}
          alt={item.alt ?? ''}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            height: '100%',
            objectFit: fit,
          }}
        />
      ) : (
        <div
          style={{
            display: 'flex',
            position: fit === 'fill' ? 'absolute' : undefined,
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: fit === 'contain' ? 120 : '100%',
            color: colors.muted,
            ...typography.compact,
            ...(audio ? { backgroundImage: 'linear-gradient(135deg, #f6f7f8, #e5e7eb)' } : {}),
          }}
        >
          {audio ? '音频' : '图片加载失败'}
        </div>
      )}
      {item.type === 'video' && (
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 52,
            height: 52,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <svg width={52} height={52} viewBox="0 0 52 52">
            <circle cx="26" cy="26" r="26" fill="rgba(0,0,0,0.75)" />
            <path d="M21 15L37 26L21 37Z" fill="#fff" />
          </svg>
        </div>
      )}
      {(item.type === 'gif' || (item.type === 'audio' && item.previewUrl)) && (
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            bottom: 10,
            left: 10,
            padding: '4px 7px',
            borderRadius: 5,
            backgroundColor: 'rgba(17,24,39,0.78)',
            color: '#fff',
            ...typography.meta,
            fontWeight: 700,
          }}
        >
          {item.type === 'gif' ? 'GIF' : '音频'}
        </div>
      )}
    </div>
  );
}

export function MediaList({
  media,
  layout = 'vertical',
  stretchCollage = false,
  assets,
  prefix,
}: {
  media?: Media[];
  layout?: MediaLayout;
  stretchCollage?: boolean;
  assets: TemplateContext['assets'];
  prefix: string;
}) {
  if (!media?.length) return null;
  const tile = (index: number, style: CSSProperties, fit: 'contain' | 'cover' | 'fill' = 'contain') => (
    <MediaItem key={index} item={media[index]!} source={assets[prefix + '-media-' + index]} style={style} fit={fit} />
  );
  const column: CSSProperties = { display: 'flex', flexDirection: 'column', width: '100%', gap: 2 };
  const flexible: CSSProperties = { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 };
  let content: ReactNode;
  if (layout === 'vertical') {
    content = <div style={column}>{media.map((_, index) => tile(index, { width: '100%' }))}</div>;
  } else if (layout === 'collage') {
    const stretch = stretchCollage && media.some((_, index) => assets[prefix + '-media-' + index]);
    content = (
      <div style={{ display: 'flex', width: '100%', alignItems: stretch ? 'stretch' : 'flex-start' }}>
        {media.map((_, index) => tile(index, flexible, stretch ? 'fill' : 'contain'))}
      </div>
    );
  } else if (media.length === 1) {
    content = tile(
      0,
      { width: '100%', aspectRatio: Math.min(2, Math.max(3 / 4, imageRatio(assets[prefix + '-media-0']))) },
      'cover',
    );
  } else if (media.length === 3) {
    content = (
      <div style={{ display: 'flex', width: '100%', aspectRatio: 2, gap: 2 }}>
        {tile(0, { ...flexible, height: '100%' }, 'cover')}
        <div style={{ ...column, ...flexible, height: '100%' }}>
          {tile(1, flexible, 'cover')}
          {tile(2, flexible, 'cover')}
        </div>
      </div>
    );
  } else {
    const columns = media.length <= 4 ? 2 : 3;
    content = (
      <div style={column}>
        {Array.from({ length: Math.ceil(media.length / columns) }, (_, row) => (
          <div key={row} style={{ display: 'flex', width: '100%', gap: 2 }}>
            {Array.from({ length: columns }, (_, col) => {
              const index = row * columns + col;
              return index < media.length ? (
                tile(index, { ...flexible, aspectRatio: 1 }, 'cover')
              ) : (
                <div key={index} style={{ display: 'flex', ...flexible }} />
              );
            })}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      style={{
        display: 'flex',
        boxSizing: 'border-box',
        width: '100%',
        marginBottom: 12,
        overflow: 'hidden',
        border: '0.5px solid #e5e7eb',
        borderRadius: 16,
        backgroundColor: '#e5e7eb',
      }}
    >
      {content}
    </div>
  );
}
