/**
 * @gdt/studio — Words of the concept drafts
 * The four options, and what the AI is told when it makes a draft and when it corrects one.
 *
 * Owns: the wording. Its creative part is agreed with the user; change it only on their request.
 * Must not know: where the files are kept, how an AI is run, how its files are read back.
 */

const DRAFT_SLOTS = [
  {
    letter: 'A',
    idSuffix: 'a',
    role: 'canonical',
    criticMode: 'canonical',
    angle:
      '정통 기준안 — UI 스타일 계약서와 레퍼런스 크롬의 색감·테두리 적층·광택·실루엣·타이포 문법을 가장 충실하게 1:1 구현한 대표 시안',
    keepRule:
      'uiPalette, frameStack, materialAndLight, componentRecipes를 레퍼런스 원형에 가장 가깝게 정통 1:1로 구현합니다.',
    divergeRules: [
      '색상·명도: 계약서의 기본 uiPalette 명도 극성(라이트/다크)과 주강조·보조강조 비율을 원형 그대로 유지합니다.',
      '형태·장식: 계약서에 정의된 코너 곡률/챔퍼, 외곽 키라인, 코너 장식, 하단 베벨 립을 정석 비율로 구현합니다.',
      '재질·깊이: 레퍼런스 특유의 광택/질감/그림자 깊이를 과장하거나 생략하지 않고 정직하게 재현합니다.',
    ],
    layoutBlueprint:
      '클래식 균형 윈도우 구도 — 상단 타이틀바 + 가로 탭 스트립 + 좌측(게이지 2종 + 컴팩트 정보 카드) / 우측(2x2 슬롯 그리드 + 토글 + 하단 액션 버튼 행) 2컬럼 대칭 배치.',
  },
  {
    letter: 'B',
    idSuffix: 'b',
    role: 'refined',
    criticMode: 'preserve-variation',
    angle:
      '경량 · 고밀도 모던 정제안 — 핵심 키라인·색상 DNA는 유지하되 과한 장식과 베벨 부피를 덜어내고 고대비·컴팩트 정보 밀도로 현대화한 시안',
    keepRule:
      '핵심 키라인 언어, 서체 정체성, 주강조 색상 계열 및 forbiddenAntiPatterns 금지 원칙은 유지합니다.',
    divergeRules: [
      '색상·명도: A안 대비 표면 채도를 한 톤 정제(더 깔끔한 중립 톤)하고 경계선·텍스트·활성 포인트의 명도 대비를 뚜렷하게 높입니다.',
      '형태·장식: A안보다 코너 반경/테두리 두께/하단 립을 슬림하게 줄이고(장식 최소 또는 정밀 미세 마커만 유지), 샤프하고 현대적인 실루엣으로 정제합니다.',
      '재질·깊이: 무거운 광택·두꺼운 그림자를 절반 이하로 절제하고 플랫~로우베벨의 산뜻한 레이어 분리와 고시인성 상태 구분에 집중합니다.',
    ],
    layoutBlueprint:
      '컴팩트 모던 HUD/인스펙터 구도 — 상단 슬림 통합 헤더(좌측 타이틀 + 우측 인라인 세그먼트 탭·카운터 배지) + 중간 가로 4슬롯 스트립과 조밀한 2단 게이지/정보 바 + 하단 슬림 액션 푸터.',
  },
  {
    letter: 'C',
    idSuffix: 'c',
    role: 'crafted',
    criticMode: 'preserve-variation',
    angle:
      '장식 · 재질 · 입체감 극대화안 — 핵심 조형 문법 위에서 다중 림·베벨 깊이·표면 질감·광택·코너 장식과 손맛을 최고 수준으로 끌어올린 시안',
    keepRule:
      '핵심 스타일 패밀리와 서체 성격, forbiddenAntiPatterns 금지 원칙을 지키면서 조형 밀도와 재질 공예를 극대화합니다.',
    divergeRules: [
      '색상·명도: A안과 같은 계열이지만 명암 스펙트럼을 더 풍부하게(더 깊은 인셋 웰 음영 + 더 밝은 림 하이라이트 + 보조 메탈/글로우 포인트) 확장합니다.',
      '형태·장식: A안보다 뚜렷한 이중/삼중 보더 적층, 굵은 하단 베벨 립(또는 깊은 하드 섀도우), 눈에 띄는 인라인 SVG 코너 장식과 장식 구분선을 적극 구현합니다.',
      '재질·깊이: 표면 패턴/텍스처, 선명한 그라데이션 광택 브레이크, 깊게 파인 슬롯 소켓과 촉각적인 버튼 입체감을 한눈에 확연히 다르게 끌어올립니다.',
    ],
    layoutBlueprint:
      '여유로운 쇼케이스 · 공예 프레임 구도 — 존재감 큰 장식형 상단 크레스트 헤더 + 돌출/베벨 탭 + 넉넉한 여백 속에 좌측 히어로 정보 카드·굵은 게이지, 우측 깊게 파인 4슬롯 소켓 박스 + 묵직한 주 액션 CTA 강조.',
  },
  {
    letter: 'D',
    idSuffix: 'd',
    role: 'contrast',
    criticMode: 'preserve-variation',
    angle:
      '명도/배색 반전 · 대담한 실루엣 변주안 — 핵심 프레임 문법과 타이포 정체성은 계승하되 표면 명도 극성(라이트↔다크) 또는 주/보조 강조 배색을 과감히 반전하고 비대칭 구도로 변주한 시안',
    keepRule:
      '이 게임만의 프레임 적층 문법(키라인/실루엣 캐릭터), 서체 보이스, forbiddenAntiPatterns 금지 원칙을 유지해 같은 패밀리임을 증명합니다.',
    divergeRules: [
      '색상·명도: A안이 밝은(라이트) 톤이면 깊은 다크/옵시디언 표면으로, A안이 어두운(다크) 톤이면 산뜻한 라이트/아이보리 표면으로 명도 극성을 과감히 반전하고 주강조·보조강조 역할을 대담하게 재배치합니다.',
      '형태·장식: 외곽 키라인 대비를 강하게 세우고, 챔퍼/노치/각도 또는 굵은 아웃라인 포인트를 강조해 A/B/C와 실루엣부터 즉시 구분되게 만듭니다.',
      '재질·깊이: 반전된 표면 위에서 선명하게 빛나는 고대비 액센트·선택 글로우·명확한 인셋 대비로 시선을 끄는 개성 있는 톤을 만듭니다.',
    ],
    layoutBlueprint:
      '비대칭 스플릿 · 사이드 탭 레일 구도 — 좌측 세로 탭/상태 레일(탭 01~03 + 배지 + 카운터) + 우측 메인 패널(상단 헤더 + 대형 주 게이지 포컬 카드 + 가로 슬롯 4개 + 우하단 강조 액션 버튼).',
  },
];

function formatContractForPrompt(styleContract) {
  if (!styleContract || typeof styleContract !== 'object') return '(none)';
  const { uiRegions: _omitRegions, variationBriefs: _omitVariations, ...clean } = styleContract;
  return JSON.stringify(clean, null, 2);
}

function buildSlotVariationBlock(slot, styleContract) {
  const customBrief = styleContract?.variationBriefs?.[slot.letter];
  const briefLines = [];
  if (customBrief && typeof customBrief === 'object') {
    if (customBrief.label) briefLines.push(`- Variation Title: ${customBrief.label}`);
    if (customBrief.keepInvariants) briefLines.push(`- Keep Invariants: ${customBrief.keepInvariants}`);
    if (customBrief.paletteShift) briefLines.push(`- Palette / Polarity Shift: ${customBrief.paletteShift}`);
    if (customBrief.geometryAndOrnament) briefLines.push(`- Geometry & Ornament Delta: ${customBrief.geometryAndOrnament}`);
    if (customBrief.surfaceAndDepth) briefLines.push(`- Surface & Depth Delta: ${customBrief.surfaceAndDepth}`);
    if (customBrief.layoutAndDensity) briefLines.push(`- Layout & Density Delta: ${customBrief.layoutAndDensity}`);
    if (customBrief.mustDifferFrom) briefLines.push(`- Mandatory Visual Separation: ${customBrief.mustDifferFrom}`);
  }

  const otherSlotsSummary = DRAFT_SLOTS.filter((s) => s.letter !== slot.letter)
    .map((s) => {
      const otherBrief = styleContract?.variationBriefs?.[s.letter];
      const tag = otherBrief?.label || s.angle.split('—')[0].trim();
      const delta = [otherBrief?.paletteShift, otherBrief?.geometryAndOrnament, otherBrief?.layoutAndDensity]
        .filter(Boolean)
        .join(' | ');
      return `- Option ${s.letter} (${tag}): ${delta || s.angle}`;
    })
    .join('\n');

  return [
    `OPTION ${slot.letter} ROLE: ${slot.angle}`,
    `KEEP INVARIANTS (SHARED STYLE FAMILY): ${slot.keepRule}`,
    `MANDATORY STRUCTURAL DIVERGENCE FOR OPTION ${slot.letter}:`,
    ...slot.divergeRules.map((r) => `- ${r}`),
    `- 640x400 Board Composition: ${slot.layoutBlueprint}`,
    ...(briefLines.length > 0
      ? ['', `STYLE-SPECIFIC VARIATION BRIEF FOR OPTION ${slot.letter} (EXPLICIT DELTAS FROM STEP 1):`, ...briefLines]
      : []),
    '',
    `CONTRAST MATRIX — OTHER 3 OPTIONS (OPTION ${slot.letter} MUST LOOK CLEARLY DISTINCT FROM ALL THREE AT THUMBNAIL SIZE):`,
    otherSlotsSummary,
  ].join('\n');
}

function buildFileRule(imageCount) {
  const fileRule = 'FILE RULE: Work in this folder with your file tools. Every path here is relative to it.';
  if (imageCount <= 0) return fileRule;
  return `${fileRule}
VISION RULE: The images listed under IMAGES above are files. Open EVERY filePath that is not already attached and directly inspect the actual UI chrome pixels in every image before writing.`;
}

/** The shape of a draft's meta.json */
function buildMetaFormat(slot, round) {
  return `{
  "id": "r${round}-${slot.idSuffix}",
  "title": "${slot.letter}. 짧은 한국어 스타일명 (시각 방향 중심)",
  "branchTag": "짧은 시각 스타일 태그",
  "rationale": "한국어 1문장 시각 스타일 설명 (다른 시안 대비 차별점 포함)",
  "borrowedTraits": ["시각 특징 1", "시각 특징 2", "시각 특징 3"],
  "fontImports": ["https://fonts.googleapis.com/css2?family=..."],
  "pillars": {
    "color": {
      "palette": {
        "canvas": "#...", "panel": "#...", "card": "#...", "border": "#...",
        "text": "#...", "secondaryText": "#...", "accent": "#...", "secondaryAccent": "#..."
      },
      "semantic": { "positive": "#...", "warning": "#...", "danger": "#..." },
      "summaryLabel": "한국어 팔레트 요약"
    },
    "typography": {
      "displayFamily": ["..."], "bodyFamily": ["..."], "monoFamily": ["..."],
      "scale": 1.0, "headingWeight": 800, "summaryLabel": "한국어 타이포 요약"
    },
    "shape": {
      "containerStyle": "solid" | "outlined" | "glass" | "beveled" | "hardShadow" | "minimal",
      "silhouette": "rect" | "rounded" | "chamfer" | "notch" | "octagon" | "skew",
      "corners": 12, "strokeWidth": 2, "innerStrokeStyle": "none" | "solid" | "dashed" | "double" | "stitch",
      "ornamentKind": "none" | "bracket" | "diamond" | "tack" | "filigree" | "rune" | "stepped" | "crosshair",
      "dividerStyle": "line" | "perforated" | "diamondRule" | "techTick" | "ornateCrest",
      "bottomLipDepth": 3, "summaryLabel": "한국어 형태 요약"
    },
    "surface": {
      "patternKind": "none" | "diagonalHatch" | "scanline" | "linen" | "noise" | "halftone" | "arcaneGrid",
      "patternOpacity": 0.05, "glassBlurPx": 0, "sheenIntensity": 0.35, "depth": 0.5, "shadowOpacity": 0.25,
      "summaryLabel": "한국어 표면 요약"
    },
    "spacing": {
      "density": "compact" | "balanced" | "airy", "spacingScale": 1.0, "summaryLabel": "한국어 간격 요약"
    }
  }
}`;
}

function buildSingleDraftPrompt(payload, slot, { styleContract = null, visualRefs = [], pinnedDrafts = [] } = {}) {
  const { prompt, feedback = '', round = 1 } = payload || {};
  const isCanonical = slot.criticMode === 'canonical';

  const imageLines = visualRefs.map(
    (img, i) => `- Image ${i + 1}: "${img.label || `UI Reference ${i + 1}`}" | filePath="${img.file}"`
  );

  const pinnedSummary = pinnedDrafts.length
    ? pinnedDrafts
        .map(
          (d) =>
            `- PINNED "${d.title}" (${d.branchTag}): ${d.rationale || ''}\n  Read these files in full: ${d.files.join(', ')}`
        )
        .join('\n\n')
    : '(none)';

  const contractHeading = isCanonical
    ? 'CANONICAL UI STYLE CONTRACT (OPTION A — 1:1 FAITHFUL ANCHOR; OBEY EVERY RECIPE):'
    : `SHARED UI STYLE DNA (CORE GAME UI FAMILY GRAMMAR — PRESERVE CRAFT QUALITY & ANTI-PATTERNS, THEN APPLY OPTION ${slot.letter}'S MANDATORY VARIATION DELTAS BELOW):`;

  return `You are a Principal Game UI Art Director & CSS Craft Specialist building Option ${slot.letter} — ONE shipped-game-quality 640x400px **Pure Game UI Component Specimen Board**.

USER BRIEF:
${prompt || '(Derive strictly from the UI Style Contract & attached UI chrome crops)'}

IMAGES (Cropped UI chrome references — inspect border layers, bevels, gloss, shadows, typography directly):
${imageLines.length ? imageLines.join('\n') : '(none)'}

${buildFileRule(visualRefs.length)}

${contractHeading}
${formatContractForPrompt(styleContract)}

ROUND: ${round}
${buildSlotVariationBlock(slot, styleContract)}

PINNED DRAFTS TO BUILD UPON:
${pinnedSummary}

USER FOLLOW-UP FEEDBACK:
${feedback || '(Initial round)'}

CRAFT & FIDELITY STANDARDS (CRITICAL):
1. **STYLE FAMILY FIDELITY + UNMISTAKABLE OPTION ${slot.letter} SEPARATION**:
   - ${
     isCanonical
       ? 'Option A is the canonical anchor: faithfully implement every border layer, palette color, gloss stop, bevel lip, corner geometry, ornament, and typography rule from the Style Contract.'
       : `Option ${slot.letter} MUST feel unmistakably like the same game's UI family (obeying its core craft grammar and ALL \`forbiddenAntiPatterns\`), YET look immediately distinguishable from Option A and the other 2 options at thumbnail size! Whenever OPTION ${slot.letter}'s Variation Contract specifies a shifted/inverted palette, lighter or heavier ornament/bevel depth, or a different 640x400 board layout, **OPTION ${slot.letter}'s VARIATION CONTRACT TAKES PRECEDENCE** over literal copying of the base palette/values.`
   }
   - Implement real multi-layer border craft (outer keyline + rim + inner highlight + recessed well via nested borders, \`box-shadow\` stacks, \`::before\`/\`::after\`, and inline SVG ornaments matched to Option ${slot.letter}'s ornament level).
   - Implement real surface materiality & typography craft (matching Google Fonts in \`fontImports\`, heading weight, tracking, tabular numbers, text-stroke/text-shadow outlines when called for).
   - **ZERO ANTI-PATTERN VIOLATIONS**: Strictly obey every entry in \`forbiddenAntiPatterns\`. Never fall back to flat 1px gray SaaS borders or generic unstyled web cards.
2. **STYLE ONLY, ZERO IP CONTENT COPYING (CONTENT LOCK) + DISTINCT BOARD COMPOSITION**:
   - NEVER invent a game scene (no fake character story, shop, workshop, or lore) and NEVER copy IP-specific names, lore, currencies, icons, motifs, or screenshot text from any referenced game or image.
   - Compose the **640x400px UI Component Specimen Board** strictly following **Option ${slot.letter}'s 640x400 Board Composition** above (fit cleanly within 640x400 with zero clipping/overflow), showcasing these reusable neutral UI parts:
     * Framed panel with styled title header ("타이틀 헤더" + close SVG button styled per contract)
     * Tab navigation ("탭 01" active, "탭 02", "탭 03") — horizontal strip, inline segmented bar, beveled tabs, or vertical rail according to Option ${slot.letter}'s layout
     * Button hierarchy (Primary "확인", Secondary "취소", Disabled/Ghost "비활성")
     * Progress / stat gauges ("게이지 A 82%", "게이지 B 58%")
     * 4 reusable slots ("슬롯 01"-"04", one selected state, using clean neutral geometric SVG symbols — NOT IP motifs)
     * Compact info card, status badge ("NEW" / "LV. 10"), toggle or slider, and neutral counter ("12,400")
3. **ACHROMATIC BACKDROP / ZERO SCENIC BACKGROUND (CRITICAL)**:
   - Keep \`html, body\` and the outermost 640x400 root wrapper strictly \`background: transparent\` — Studio places a neutral achromatic backdrop behind your UI.
   - NEVER draw game-world scenes, skies, dungeons, colored full-bleed backdrop gradients, spotlights, lens flares, vignettes, or floating background particles.
4. **FILE OUTPUT**:
   - Write full, uncompromised CSS and HTML/inline-SVG in the files below. No \`<script>\`, no external image URLs.
   - Name "title" and "branchTag" strictly after Option ${slot.letter}'s **distinct visual UI style** (e.g., "${slot.letter}. 글로시 라운드 베벨"), NOT fake game/place names, and ensure \`pillars\` Hex palette / shape / surface / spacing values accurately reflect Option ${slot.letter}'s actual CSS!

OUTPUT FILES (write these 3 files; a short closing sentence is enough as your reply):
- target/specimen.html — raw 640x400 pure UI specimen HTML + inline SVG on transparent root. Body markup only: specimen.css is applied to it
- target/specimen.css — raw high-craft CSS faithfully implementing Option ${slot.letter}'s variation contract & shared style DNA
- target/meta.json — valid JSON in this shape:
${buildMetaFormat(slot, round)}`;
}

/**
 * @param renderFile the picture of the draft, or null when it could not be rendered
 * @param problems what does not work in the files, in words for the model
 */
function buildVisualCriticPrompt({ slot, styleContract, visualRefs = [], renderFile = null, problems = [] }) {
  const isCanonical = slot.criticMode === 'canonical';
  const imageLines = [];
  visualRefs.forEach((img, i) => {
    const refTag = isCanonical
      ? 'REFERENCE UI CHROME — MATCH CLOSELY'
      : `REFERENCE UI CHROME — SHARED CRAFT DNA ONLY (DO NOT REVERT OPTION ${slot.letter}'S VARIATION BACK TO THIS)`;
    imageLines.push(
      `- Image ${i + 1} [${refTag}]: "${img.label || `Ref ${i + 1}`}" | filePath="${img.file}"`
    );
  });
  if (renderFile) {
    imageLines.push(
      `- Image ${visualRefs.length + 1} [CURRENT RENDERED DRAFT 640x400 — INSPECT & POLISH THIS]: "${slot.letter} Rendered Preview" | filePath="${renderFile}"`
    );
  }

  const rubricBlock = isCanonical
    ? `VISUAL CRITIQUE & REPAIR RUBRIC (OPTION A CANONICAL FIDELITY — COMPARE RENDERED DRAFT AGAINST REFERENCE UI CHROME + STYLE CONTRACT):
1. **Frame & Border Stack Fidelity**: Did borders collapse into generic thin 1px web lines? Restore authentic outer keyline, rim thickness, inner top highlight, recessed well depth, corner geometry (radius/chamfer/skew/pixel), and corner ornaments.
2. **Materiality, Gloss & Depth**: Does the rendered preview match the reference's gloss breaks, bevel bottom lips, hard offset shadows, metallic/parchment gradients, or glass translucency? Eliminate flat/generic SaaS feel.
3. **Component Craft Parity**: Compare header bar, active vs. inactive tabs, primary/secondary/disabled buttons, gauge track/fill/segments, and selected vs. default slots against the reference chrome.
4. **Typography, Legibility & Anti-Patterns**: Check font weight, outline/text-shadow legibility, contrast, 640x400 overflow/clipping, and eliminate ANY violation of \`forbiddenAntiPatterns\`. Keep the outermost 640x400 root \`background: transparent\` and keep all text neutral (zero IP content).`
    : `VISUAL CRITIQUE & REPAIR RUBRIC (OPTION ${slot.letter} VARIATION-PRESERVING CRAFT POLISH):
0. **ANTI-CONVERGENCE GUARDRAIL (HIGHEST PRIORITY — NEVER REVERT TO OPTION A / ORIGINAL REFERENCE)**:
   - DO NOT overwrite Option ${slot.letter}'s intended palette/lightness polarity, ornament reduction or amplification, flatter or deeper bevel weight, or 640x400 board layout back to match the original reference screenshot!
   - If the rendered preview drifted TOO CLOSE to the original reference and failed to clearly express Option ${slot.letter}'s variation deltas (e.g., D did not actually invert polarity/palette, B is still too heavy/ornate, C is not noticeably richer/more dimensional than a baseline), **AMPLIFY Option ${slot.letter}'s intended variation** while keeping authentic game UI craft!
1. **Game UI Craft Quality (Within Option ${slot.letter}'s Variation)**: Eliminate generic thin 1px gray SaaS borders, unstyled flat controls, or sloppy alignment. Ensure Option ${slot.letter}'s keylines, highlights, recessed wells, and component states look like a shipped game UI.
2. **Style Family Cohesion & Anti-Patterns**: Verify the draft still clearly belongs to the same game UI family (shared border vocabulary & typography voice) and has ZERO violations of \`forbiddenAntiPatterns\`.
3. **Typography, Contrast & 640x400 Fit**: Verify strong text contrast on Option ${slot.letter}'s surfaces, crisp tabular numbers, zero clipping/overflow inside 640x400, strictly \`background: transparent\` on the outermost root, and strictly neutral Korean UI labels (zero IP content).`;

  const problemBlock =
    problems.length > 0 ? `\nTHESE DO NOT WORK YET (FIX THEM):\n${problems.map((p) => `- ${p}`).join('\n')}\n` : '';

  return `You are a Principal Game UI Visual QA Critic performing a surgical **Render-and-Compare** polish pass on Option ${slot.letter}.

IMAGES:
${imageLines.length ? imageLines.join('\n') : '(none)'}

${buildFileRule(imageLines.length)}

${isCanonical ? 'TARGET UI STYLE CONTRACT:' : 'SHARED UI STYLE DNA (REFERENCE GRAMMAR & ANTI-PATTERNS):'}
${formatContractForPrompt(styleContract)}

${buildSlotVariationBlock(slot, styleContract)}

CURRENT HTML: target/specimen.html

CURRENT CSS: target/specimen.css

CURRENT META: target/meta.json
${problemBlock}
${rubricBlock}

OUTPUT (edit the current files in place, reading them in full first; a short closing sentence is enough as your reply):
- target/specimen.css — refine it. What you leave alone stays as it is
- target/specimen.html — OPTIONAL: change it ONLY if SVG ornaments, layout structure, or markup wrappers need adjustment
- target/meta.json — OPTIONAL: change it ONLY where it no longer describes the finished CSS`;
}

module.exports = {
  DRAFT_SLOTS,
  buildMetaFormat,
  buildSingleDraftPrompt,
  buildVisualCriticPrompt,
  formatContractForPrompt,
};
