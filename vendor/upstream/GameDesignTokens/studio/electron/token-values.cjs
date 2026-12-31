/**
 * @gdt/studio — Tokens in an AI's work folder
 * What the design step and the screen step share: reading the tokens the AI wrote, trying new ones on the project,
 * and telling the AI which values do not come from a token.
 *
 * Must not know: what the task makes, how a token is composed or a value is found (both are injected).
 */
const { readText } = require('./agent-folder.cjs');

const SCENE_ART_NOTE =
  'Scene art and effects may use values of their own: mark an element with data-gdt-art, or put the CSS or JS, such as what paints a canvas, between /* gdt-art */ and /* /gdt-art */.';

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function readJson(path, problems) {
  const text = readText(path);
  if (!text.trim()) return {};
  const name = path.split(/[\\/]/).pop();
  try {
    const value = JSON.parse(text);
    if (isObject(value)) return value;
    problems.push(`${name} must hold a JSON object.`);
  } catch (err) {
    problems.push(`${name} is not valid JSON: ${err.message}`);
  }
  return {};
}

/** Colours are stored as OKLCH; the specimen's CSS has hex, so hex is accepted as written */
function convertHex(tokens, hexToOklch) {
  const convert = (value) => (typeof value === 'string' && value.startsWith('#') && hexToOklch(value)) || value;
  return Object.fromEntries(
    Object.entries(tokens).map(([path, value]) => [
      path,
      isObject(value) && '$value' in value ? { ...value, $value: convert(value.$value) } : convert(value),
    ])
  );
}

/** Same place as the page saves them to: under the user's own edits when the project has a design made by AI */
function withNewTokens(project, tokens) {
  const design = project.authoredDesign;
  if (design) return { ...project, authoredDesign: { ...design, tokens: { ...design.tokens, ...tokens } } };
  return {
    ...project,
    tokenOverrides: { ...project.tokenOverrides, ...tokens },
    // Only so that the preview checks them
    authoredDesign: { tokens, parts: { html: '', css: '' } },
  };
}

/**
 * New paths whose variable another token already provides, so their own value would have no effect.
 * @param tokensCss the variables the project has without them
 * @returns {{ path, variable, owner? }[]} owner: the other new path, when the variable is not one the project had
 */
function findVariableClashes(project, tokensCss, paths, previewDesign) {
  if (paths.length === 0) return [];
  // The preview knows the names. Each path gets a prefix of its own, so that no two can hide each other
  const probes = Object.fromEntries(paths.map((path, i) => [`probe${i}.${path}`, { $type: 'number', $value: 1 }]));
  const css = previewDesign(withNewTokens(project, probes)).tokensCss ?? '';
  const had = new Set([...tokensCss.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]));
  const ownerOf = new Map();
  const clashes = [];
  for (const [, index, name] of css.matchAll(/^\s*--gdt-probe(\d+)-([\w-]+)\s*:/gm)) {
    const path = paths[index];
    const variable = `--gdt-${name}`;
    if (had.has(variable) || ownerOf.has(variable)) clashes.push({ path, variable, owner: ownerOf.get(variable) });
    else ownerOf.set(variable, path);
  }
  return clashes;
}

const describeClash = ({ path, variable, owner }) =>
  `새 토큰의 값이 쓰이지 않습니다: ${path}의 CSS 변수 ${variable}는 ${owner ? `새 토큰 ${owner}도 쓰는 이름입니다` : '이미 다른 토큰이 쓰고 있습니다'}`;

/**
 * The project's tokens, and a trial of new ones on top. A screen adds tokens but never changes one, because that
 * would retune every other screen.
 * @param previewDesign (project) => { tokensCss?, tokens?, problems }
 * @returns null when the project cannot be composed
 */
function openProjectTokens(project, previewDesign) {
  const start = previewDesign(withNewTokens(project, {}));
  if (!start.tokens) return null;
  const old = new Set(start.problems);
  const attempt = (tokens) => {
    const preview = previewDesign(withNewTokens(project, tokens));
    return { tokensCss: preview.tokensCss, problems: preview.problems.filter((problem) => !old.has(problem)) };
  };
  // Component styles are tokens too, but not ones the AI was shown
  const isTaken = (path) => Object.hasOwn(start.tokens, path) || path.startsWith('component.');

  /**
   * @returns {{ tokens, tokensCss, taken: string[], clashes: object[], problems: string[] }}
   * tokens: the ones that work
   */
  const add = (written) => {
    const newPaths = Object.keys(written).filter((path) => !isTaken(path));
    const clashes = findVariableClashes(project, start.tokensCss, newPaths, previewDesign);
    const clashing = new Set(clashes.map(({ path }) => path));
    let waiting = Object.entries(written).filter(([path]) => !isTaken(path) && !clashing.has(path));
    let tokens = {};
    let { tokensCss } = start;
    let problems = [];
    /** Composing is slow, so it tries many at once and halves only a group that fails. @returns the ones that do not work */
    const admit = (group) => {
      if (group.length === 0) return [];
      const tried = attempt({ ...tokens, ...Object.fromEntries(group) });
      if (tried.problems.length === 0) {
        tokens = { ...tokens, ...Object.fromEntries(group) };
        tokensCss = tried.tokensCss;
        return [];
      }
      if (group.length === 1) {
        problems.push(...tried.problems);
        return group;
      }
      const half = Math.ceil(group.length / 2);
      return [...admit(group.slice(0, half)), ...admit(group.slice(half))];
    };
    // One bad token must not cost the others. A token may refer to a later one, so go on while any gets in
    for (let before = -1; waiting.length !== before; ) {
      before = waiting.length;
      problems = [];
      waiting = admit(waiting);
    }
    return { tokens, tokensCss, taken: Object.keys(written).filter(isTaken), clashes, problems: [...new Set(problems)] };
  };

  return { tokens: start.tokens, add };
}

/** Adds the variables a page built earlier does not have yet to its :root block */
function addVariables(documentHtml, tokensCss) {
  const [root = ''] = documentHtml.match(/:root\s*\{[^}]*/) ?? [];
  const has = new Set([...root.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const added = [...tokensCss.matchAll(/^\s*(--[\w-]+)\s*:.*;\s*$/gm)].filter((m) => !has.has(m[1])).map((m) => m[0].trim());
  if (!root || added.length === 0) return documentHtml;
  return documentHtml.replace(root, () => `${root.trimEnd().replace(/([^;{])$/, '$1;')} ${added.join(' ')} `);
}

const definedVariables = (text) => new Set([...text.matchAll(/(--gdt-[\w-]+)\s*:/g)].map((m) => m[1]));

/** @param stem path of the files without extension, such as target/screen */
function listRawValues(rawValues, stem) {
  return rawValues
    .map(({ source, line, kind, text }) => {
      const note = kind === 'unknown-token' ? ' (no token provides this variable)' : '';
      return `- ${stem}.${source}:${line} ${text.replace(/\s+/g, ' ')}${note}`;
    })
    .join('\n');
}

const describeRawValues = (rawValues, stem) =>
  `These values do not come from a token, so they would not follow when the user retunes the design:\n${listRawValues(rawValues, stem)}`;

const MISSING_CHECKER_WARNING =
  '토큰을 쓰지 않은 값을 검사하지 못했습니다. 화면 파일 모듈(mockups.cjs)이 오래되었으니 npm run build를 실행하세요.';

const rawValueWarning = (count) => `토큰을 쓰지 않은 값이 ${count}곳 남았습니다.`;

module.exports = {
  MISSING_CHECKER_WARNING,
  SCENE_ART_NOTE,
  addVariables,
  convertHex,
  definedVariables,
  describeClash,
  describeRawValues,
  findVariableClashes,
  listRawValues,
  openProjectTokens,
  rawValueWarning,
  readJson,
};
