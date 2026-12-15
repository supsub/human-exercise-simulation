// Nagrywa animowany schemat architektury: tools/architecture.html → docs/architecture.gif (klatka po klatce, ffmpeg).
// Użycie (serwer: python3 tools/serve.py 8766): node tools/architecture.cjs [fps=10] [szerokość=960]
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const fps = +(process.argv[2] ?? 10), width = +(process.argv[3] ?? 960);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-'));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto('http://127.0.0.1:8766/tools/architecture.html?frames');
  await p.evaluate(() => document.fonts.ready);
  const end = await p.evaluate(() => window.END + 3);   // 3 s pełnego obrazu na koniec pętli
  const n = Math.round(end * fps);
  for (let i = 0; i < n; i++) {
    await p.evaluate((t) => window.render(t), i / fps);
    await p.screenshot({ path: path.join(dir, `f${String(i).padStart(4, '0')}.png`) });
  }
  await b.close();
  const out = path.join(__dirname, '../docs/architecture.gif');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.png'),
    '-vf', `scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    '-loop', '0', out]);
  fs.rmSync(dir, { recursive: true });
  console.log(`✔ ${out} (${n} klatek, ${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
})();
