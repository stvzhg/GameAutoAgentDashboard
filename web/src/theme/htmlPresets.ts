import type { HtmlBackgroundPreset, ThemeConfig } from "@game-dashboard/shared";
import helixLabHtml from "./presets/helix-lab.html?raw";

const GA_CONFIG_PATTERN = /\/\*GA_CONFIG\*\/[\s\S]*?\/\*END_GA_CONFIG\*\//;

/**
 * Injects the active palette into a standalone preset HTML file. The file keeps working on
 * its own (with baked-in defaults) and also listens for `ga-theme-update` messages.
 */
function injectPresetConfig(html: string, config: Record<string, string | boolean>): string {
  // JSON.stringify output is safe inside a <script> as long as "</" cannot appear.
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  return html.replace(GA_CONFIG_PATTERN, `/*GA_CONFIG*/${json}/*END_GA_CONFIG*/`);
}

const THEME_SYNC_SCRIPT = `
<script>
  window.addEventListener("message", function(event) {
    if (event.data && event.data.type === "ga-theme-update" && event.data.theme && event.data.theme.colors) {
      var c = event.data.theme.colors;
      document.documentElement.style.setProperty("--bg", c.pageBg || "#0B0F19");
      document.documentElement.style.setProperty("--accent", c.accentPrimary || "#10B981");
      document.documentElement.style.setProperty("--accent2", c.statusRunning || "#06B6D4");
    }
  });
</script>`;

export function buildPresetHtml(
  preset: HtmlBackgroundPreset,
  theme: ThemeConfig
): string {
  const bg = theme.colors.pageBg;
  const accent = theme.colors.accentPrimary;
  const accent2 = theme.colors.statusRunning;
  const reduced = theme.background.respectReducedMotion
    ? "@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }"
    : "";

  if (preset === "aurora") {
    return `<!doctype html><html><head><style>
      :root { --bg: ${bg}; --accent: ${accent}; --accent2: ${accent2}; }
      html, body { margin:0; width:100%; height:100%; overflow:hidden; background:var(--bg); }
      .blob { position:absolute; width:60vmax; height:60vmax; border-radius:50%; filter:blur(90px); opacity:0.28; animation:drift 22s ease-in-out infinite alternate; }
      .b1 { background:var(--accent); top:-20%; left:-10%; }
      .b2 { background:var(--accent2); bottom:-25%; right:-10%; animation-duration:28s; animation-direction:alternate-reverse; }
      @keyframes drift { 0% { transform:translate(0,0) scale(1); } 100% { transform:translate(14%,10%) scale(1.18); } }
      ${reduced}
    </style></head><body><div class="blob b1"></div><div class="blob b2"></div>${THEME_SYNC_SCRIPT}</body></html>`;
  }

  if (preset === "cyber-grid") {
    return `<!doctype html><html><head><style>
      :root { --bg: ${bg}; --accent: ${accent}; --accent2: ${accent2}; }
      html, body { margin:0; width:100%; height:100%; overflow:hidden; background:radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--accent2) 22%, var(--bg)), var(--bg) 70%); }
      .grid { position:absolute; inset:0; background-image:linear-gradient(to right, color-mix(in srgb, var(--accent) 16%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--accent2) 16%, transparent) 1px, transparent 1px); background-size:48px 48px; transform:perspective(500px) rotateX(45deg) scale(2); transform-origin:50% 80%; animation:scroll 18s linear infinite; }
      @keyframes scroll { from { background-position:0 0; } to { background-position:0 48px; } }
      ${reduced}
    </style></head><body><div class="grid"></div>${THEME_SYNC_SCRIPT}</body></html>`;
  }

  if (preset === "starfield") {
    return `<!doctype html><html><head><style>
      :root { --bg: ${bg}; --accent: ${accent}; --accent2: ${accent2}; }
      html, body { margin:0; width:100%; height:100%; overflow:hidden; background:var(--bg); }
      canvas { display:block; width:100%; height:100%; }
    </style></head><body><canvas id="c"></canvas><script>
      var c = document.getElementById('c'), ctx = c.getContext('2d');
      var w, h, stars = [];
      var reduce = ${theme.background.respectReducedMotion ? "window.matchMedia('(prefers-reduced-motion: reduce)').matches" : "false"};
      function resize() { w = c.width = innerWidth; h = c.height = innerHeight; stars = Array.from({length:80}, function(){ return { x:Math.random()*w, y:Math.random()*h, r:Math.random()*1.6+0.3, s:Math.random()*0.35+0.08, a:Math.random() }; }); }
      function draw() { ctx.clearRect(0,0,w,h); for (var i=0;i<stars.length;i++) { var st = stars[i]; if(!reduce){ st.y -= st.s; if(st.y<0) st.y = h; } ctx.fillStyle = 'rgba(226,232,240,'+(0.25+st.a*0.55)+')'; ctx.beginPath(); ctx.arc(st.x,st.y,st.r,0,Math.PI*2); ctx.fill(); } if(!reduce) requestAnimationFrame(draw); }
      addEventListener('resize', resize); resize(); draw();
    </script>${THEME_SYNC_SCRIPT}</body></html>`;
  }

  if (preset === "floating-orbs") {
    return `<!doctype html><html><head><style>
      :root { --bg: ${bg}; --accent: ${accent}; --accent2: ${accent2}; }
      html, body { margin:0; width:100%; height:100%; overflow:hidden; background:var(--bg); }
      .orb { position:absolute; border-radius:50%; opacity:0.2; filter:blur(28px); animation:float 16s ease-in-out infinite; }
      .o1 { width:260px; height:260px; background:var(--accent); top:18%; left:14%; }
      .o2 { width:220px; height:220px; background:var(--accent2); top:56%; left:68%; animation-delay:-5s; }
      .o3 { width:180px; height:180px; background:var(--accent); top:70%; left:28%; animation-delay:-9s; }
      @keyframes float { 0%,100%{ transform:translateY(0); } 50%{ transform:translateY(-36px); } }
      ${reduced}
    </style></head><body><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>${THEME_SYNC_SCRIPT}</body></html>`;
  }

  if (preset === "helix-lab") {
    return injectPresetConfig(helixLabHtml, {
      bg,
      ink: theme.colors.textPrimary,
      accent,
      warn: theme.colors.statusPartial,
      muted: theme.colors.textMuted,
      respectReducedMotion: theme.background.respectReducedMotion
    });
  }

  return `<!doctype html><html><body style="margin:0;background:${bg};"></body></html>`;
}
