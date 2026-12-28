// A made-up desktop to stand in for a real screenshot in the preview.
export function fakeDesktop(w: number, h: number): string {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, "#1d2b3a");
  sky.addColorStop(0.55, "#3b2f45");
  sky.addColorStop(1, "#7a4b3a");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(10,10,14,0.85)";
  g.fillRect(0, 0, w, 34);
  g.fillStyle = "#c9c9d1";
  g.font = "14px sans-serif";
  g.fillText("1  2  3  4", 16, 22);
  g.fillText("Mon 12:30", w / 2 - 34, 22);

  const win = (x: number, y: number, ww: number, hh: number, title: string) => {
    g.fillStyle = "#16161c";
    g.fillRect(x, y, ww, hh);
    g.fillStyle = "#22222b";
    g.fillRect(x, y, ww, 36);
    g.fillStyle = "#9a9aa6";
    g.fillText(title, x + 16, y + 23);
  };
  win(80, 90, 860, 640, "Overlay.tsx — editor");
  const code = [
    ["#c792ea", "useEffect", "#d6d6e0", "(() => {"],
    ["#82aaff", "  body", "#d6d6e0", ".current?.scrollTo({"],
    ["#f78c6c", "    top", "#d6d6e0", ": body.current.scrollHeight,"],
    ["#c3e88d", '    behavior', "#d6d6e0", ': "smooth",'],
    ["#d6d6e0", "  });", "#d6d6e0", ""],
    ["#d6d6e0", "}, [", "#82aaff", "turns]);"],
  ];
  g.font = "16px monospace";
  code.forEach(([c1, t1, c2, t2], i) => {
    g.fillStyle = "#555566";
    g.fillText(String(40 + i), 100, 160 + i * 30);
    g.fillStyle = c1;
    g.fillText(t1, 150, 160 + i * 30);
    g.fillStyle = c2;
    g.fillText(t2, 150 + g.measureText(t1).width, 160 + i * 30);
  });
  win(980, 90, 860, 640, "Docs — browser");
  g.fillStyle = "#e8e8ee";
  g.font = "bold 28px sans-serif";
  g.fillText("Smooth scrolling", 1020, 190);
  g.fillStyle = "#8d8d99";
  g.font = "16px sans-serif";
  for (let i = 0; i < 9; i++) g.fillRect(1020, 230 + i * 34, 700 - (i % 3) * 120, 10);
  return c.toDataURL("image/png");
}
