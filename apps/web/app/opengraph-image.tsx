import { ImageResponse } from 'next/og';

// Link-preview card for WhatsApp, Facebook, X and Slack (1200x630 is the size
// all of them crop to cleanly). Drawn as an exercise-book page: ruled lines,
// red margin, a highlighter stroke. Colours are hex equivalents of the
// tokens in styles/tokens.css, because the image renderer has no oklch().
export const runtime = 'edge';
export const alt = 'School Manager: school management for parents, students, teachers, and admins';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const PAPER = '#f8f5ea';
const INK = '#1b1f27';
const MUTED = '#5b6270';
const RULE = '#b9cde6';
const MARGIN = '#e07a7a';
const HIGHLIGHT = '#f4d63f';

export default function OpengraphImage() {
  const rules = Array.from({ length: 13 }, (_, i) => 70 + i * 46);

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: PAPER }}>
        {rules.map((top) => (
          <div key={top} style={{ position: 'absolute', left: 0, right: 0, top, height: 2, background: RULE }} />
        ))}
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 150, width: 3, background: MARGIN }} />

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingLeft: 210, paddingRight: 90, width: '100%' }}>
          <div style={{ fontSize: 30, color: MUTED, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 24 }}>
            For Kenyan schools
          </div>
          <div style={{ display: 'flex', fontSize: 92, fontWeight: 700, color: INK, lineHeight: 1.05 }}>
            <span style={{ display: 'flex', background: HIGHLIGHT, padding: '0 14px', marginLeft: -14 }}>School</span>
            <span style={{ marginLeft: 26 }}>Manager</span>
          </div>
          <div style={{ fontSize: 38, color: INK, marginTop: 36, lineHeight: 1.35, maxWidth: 860 }}>
            Attendance, fees, homework and reports in one place, for parents, students, teachers and admins.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
