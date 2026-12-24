import type { MediaProject } from '../types';

function escapeFfmpegText(input: string): string {
  return String(input || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/%/g, '\\%');
}

function getDimensions(aspect: MediaProject['aspectRatio'], quality: '1080p' | '4k'): { w: number; h: number } {
  const scale = quality === '4k' ? 2 : 1;
  if (aspect === '9:16') return { w: 1080 * scale, h: 1920 * scale };
  if (aspect === '1:1') return { w: 1080 * scale, h: 1080 * scale };
  return { w: 1920 * scale, h: 1080 * scale };
}

function getFilterGraph(preset: MediaProject['filterPreset']): string {
  if (preset === 'noir') return 'hue=s=0,eq=contrast=1.42:brightness=-0.04';
  if (preset === 'monochrome') return 'hue=s=0,eq=contrast=1.1';
  if (preset === 'fade') return 'eq=contrast=0.88:saturation=0.72:brightness=0.04';
  return 'eq=contrast=1.08:saturation=1.12';
}

export function buildFfmpegMontageScript(
  project: MediaProject,
  quality: '1080p' | '4k' = '1080p'
): string {
  const { w, h } = getDimensions(project.aspectRatio, quality);
  const fps = 60;
  const grade = getFilterGraph(project.filterPreset);
  const colors = ['#0f172a', '#1e1b4b', '#064e3b', '#3f1d38', '#1f2937'];
  const clips = project.clips.length > 0 ? project.clips : [];

  const lines: string[] = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# OpenAgent Pro Montage — ${project.title}`,
    `# Output: ${w}x${h} @ ${fps}fps | Grade: ${project.filterPreset} | Clips: ${clips.length}`,
    '# Replace the color source inputs below with -i clip1.mp4 -i clip2.mp4 to render real footage.',
    '',
    'OUT_FILE="montage-final.mp4"',
    'TMP_DIR="$(mktemp -d)"',
    'trap "rm -rf $TMP_DIR" EXIT',
    'CONCAT_LIST="$TMP_DIR/list.txt"',
    ': > "$CONCAT_LIST"',
    '',
  ];

  clips.forEach((clip, idx) => {
    const dur = Math.max(0.5, Number((clip.endSec - clip.startSec).toFixed(2)));
    const bg = colors[idx % colors.length];
    const title = escapeFfmpegText(clip.caption || clip.label);
    const kicker = escapeFfmpegText(`${clip.label} · ${clip.transition}`);
    const outSeg = `$TMP_DIR/seg_${idx}.mp4`;
    const isFade = /fade|dissolve/i.test(clip.transition);
    const fadeFx = isFade
      ? `,fade=t=in:st=0:d=0.35,fade=t=out:st=${Math.max(0.1, dur - 0.35).toFixed(2)}:d=0.35`
      : '';
    const fontSize = Math.round(h * 0.055);
    const kickerSize = Math.round(h * 0.025);

    lines.push(
      `# Clip ${idx + 1}: ${clip.label} (${dur}s, ${clip.transition})`,
      `ffmpeg -y -f lavfi -i "color=c=${bg}:s=${w}x${h}:d=${dur}:r=${fps}" \\`,
      `  -vf "${grade}${fadeFx},drawbox=x=0:y=${Math.round(h * 0.68)}:w=iw:h=${Math.round(h * 0.32)}:color=black@0.58:t=fill,drawtext=text='${kicker}':fontcolor=white@0.75:fontsize=${kickerSize}:x=(w-text_w)/2:y=${Math.round(h * 0.74)},drawtext=text='${title}':fontcolor=white:fontsize=${fontSize}:x=(w-text_w)/2:y=${Math.round(h * 0.81)}" \\`,
      `  -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p "${outSeg}"`,
      `echo "file '${outSeg}'" >> "$CONCAT_LIST"`,
      ''
    );
  });

  lines.push(
    'ffmpeg -y -f concat -safe 0 -i "$CONCAT_LIST" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart "$OUT_FILE"',
    'echo "Done! Rendered $OUT_FILE"'
  );

  return lines.join('\n');
}

export function buildRemotionComposition(project: MediaProject): string {
  const { w, h } = getDimensions(project.aspectRatio, '1080p');
  const fps = 30;
  const totalFrames = Math.max(30, Math.round(project.durationSec * fps));
  const serializedClips = JSON.stringify(
    project.clips.map((c) => ({
      label: c.label,
      caption: c.caption,
      transition: c.transition,
      from: Math.max(0, Math.round(c.startSec * fps)),
      durationInFrames: Math.max(15, Math.round((c.endSec - c.startSec) * fps)),
    })),
    null,
    2
  );

  return `import React from 'react';
import {
  AbsoluteFill,
  Composition,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const CLIPS = ${serializedClips};
const PALETTES = [
  ['#0f172a', '#1d4ed8'],
  ['#1e1b4b', '#7c3aed'],
  ['#064e3b', '#10b981'],
  ['#3f1d38', '#db2777'],
];

const SceneCard: React.FC<{
  label: string;
  caption: string;
  transition: string;
  palette: string[];
}> = ({ label, caption, transition, palette }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });
  const isZoom = /zoom/i.test(transition);
  const isSlide = /slide|whip/i.test(transition);
  const scale = isZoom ? interpolate(frame, [0, durationInFrames], [1.02, 1.14]) : 1 + pop * 0.03;
  const translateX = isSlide ? interpolate(frame, [0, 12], [120, 0], { extrapolateRight: 'clamp' }) : 0;
  const opacity = interpolate(frame, [0, 10, durationInFrames - 10, durationInFrames], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background: \`linear-gradient(135deg, \${palette[0]}, \${palette[1]})\`,
        justifyContent: 'flex-end',
        alignItems: 'center',
        padding: 96,
        opacity,
        transform: \`scale(\${scale}) translateX(\${translateX}px)\`,
      }}
    >
      <div style={{ textAlign: 'center', color: '#fff', fontFamily: 'Inter, sans-serif' }}>
        <div style={{ fontSize: 28, opacity: 0.78, marginBottom: 16 }}>
          {label} · {transition}
        </div>
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>
          {caption}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const OpenAgentMontage: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#000' }}>
    {CLIPS.map((clip, i) => (
      <Sequence key={i} from={clip.from} durationInFrames={clip.durationInFrames}>
        <SceneCard
          label={clip.label}
          caption={clip.caption}
          transition={clip.transition}
          palette={PALETTES[i % PALETTES.length]}
        />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const RemotionRoot: React.FC = () => (
  <Composition
    id="OpenAgentMontage"
    component={OpenAgentMontage}
    durationInFrames={${totalFrames}}
    fps={${fps}}
    width={${w}}
    height={${h}}
  />
);
`;
}

export function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
