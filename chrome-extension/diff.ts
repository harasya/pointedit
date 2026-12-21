export function parseDiffMeta(diffText: string) {
  let file = "";
  let hunk = "";
  let adds = 0;
  let dels = 0;
  for (const line of diffText.split("\n")) {
    if (line.startsWith("+++ ") && !file) {
      file = line.slice(4).replace(/^b\//, "").trim();
    } else if (line.startsWith("@@") && !hunk) {
      const m = line.match(/@@[^@]+@@/);
      hunk = m ? m[0] : line;
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      adds++;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      dels++;
    }
  }
  return { file: file || "proposed patch", hunk, adds, dels };
}

export function renderDiff(diffText: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "pointedit-diff-card";
  const meta = parseDiffMeta(diffText);

  const head = document.createElement("div");
  head.className = "pointedit-diff-head";
  const file = document.createElement("span");
  file.className = "pointedit-diff-file";
  file.textContent = meta.file;
  const hunk = document.createElement("span");
  hunk.className = "pointedit-diff-hunk";
  hunk.textContent = meta.hunk;
  head.append(file, hunk);

  const box = document.createElement("div");
  box.className = "pointedit-diff-body";
  let ln = 1;
  for (const line of diffText.split("\n")) {
    if (/^(diff |index |--- |\+\+\+ )/.test(line)) continue;
    if (line.startsWith("@@")) {
      const m = line.match(/\+(\d+)/);
      if (m) ln = Number.parseInt(m[1], 10);
      continue;
    }
    if (line === "") continue;
    const row = document.createElement("div");
    row.className = "pointedit-diff-row";
    const num = document.createElement("span");
    num.className = "pointedit-diff-ln";
    const code = document.createElement("span");
    code.className = "pointedit-diff-code";
    if (line.startsWith("+")) {
      row.classList.add("add");
      num.textContent = String(ln++);
    } else if (line.startsWith("-")) {
      row.classList.add("del");
      num.textContent = "-";
    } else {
      num.textContent = String(ln++);
    }
    code.textContent = line || " ";
    row.append(num, code);
    box.append(row);
  }

  const foot = document.createElement("div");
  foot.className = "pointedit-diff-foot";
  const adds = document.createElement("span");
  adds.className = "stat-add";
  adds.textContent = `+${meta.adds}`;
  const dels = document.createElement("span");
  dels.className = "stat-del";
  dels.textContent = `-${meta.dels}`;
  foot.append(adds, dels);

  wrap.append(head, box, foot);
  return wrap;
}
