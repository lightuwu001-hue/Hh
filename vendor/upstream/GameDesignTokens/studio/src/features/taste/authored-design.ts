import { materializeDraftSelectionToProject } from '@gdt/core';
import {
  CORE_TOKEN_PILLARS,
  type AuthoredDesign,
  type ConceptDraft,
  type ConceptDraftSession,
  type ProjectCompositionSpec,
} from '@gdt/schema';

/**
 * The project a design is made on top of: values estimated from the draft, plus the user's own token edits.
 * Before a project has an authored design its overrides also hold values an AI wrote, so those are not kept.
 */
export function buildDesignBase(
  project: ProjectCompositionSpec,
  session: ConceptDraftSession,
  conceptStyleReference: ProjectCompositionSpec['conceptStyleReference']
): ProjectCompositionSpec & { authoredDesign: AuthoredDesign } {
  const estimated = materializeDraftSelectionToProject(project, session.drafts, session.pillarSelection);
  const kept = project.authoredDesign ? project.tokenOverrides ?? {} : {};
  // A token the last design added exists only there, so an edit to it needs the token itself
  const editedTokens = Object.entries(project.authoredDesign?.tokens ?? {}).filter(([path]) => path in kept);
  return {
    ...estimated,
    conceptStyleReference,
    tokenOverrides: kept,
    authoredDesign: {
      draftId: conceptStyleReference?.draftId,
      tokens: { ...Object.fromEntries(editedTokens), ...estimated.tokenOverrides },
      parts: { html: '', css: '' },
    },
  };
}

/** Puts a finished design on the project as it is now: the run takes minutes and the user can edit meanwhile */
export function applyAuthoredDesign(
  live: ProjectCompositionSpec,
  before: ProjectCompositionSpec,
  base: ProjectCompositionSpec,
  authoredDesign: AuthoredDesign
): ProjectCompositionSpec {
  const editedMeanwhile = Object.entries(live.tokenOverrides ?? {}).filter(
    ([path, value]) => JSON.stringify(value) !== JSON.stringify(before.tokenOverrides?.[path])
  );
  const sounds = live.authoredDesign?.sounds;
  const stillSet = Object.entries(base.tokenOverrides ?? {}).filter(([path]) => path in (live.tokenOverrides ?? {}));
  return {
    ...live,
    taste: base.taste,
    vibeMacros: base.vibeMacros,
    conceptStyleReference: base.conceptStyleReference,
    tokenOverrides: Object.fromEntries([...stillSet, ...editedMeanwhile]),
    // The new parts do not play them yet, but the script that made them would be lost with the old parts
    authoredDesign: sounds ? { ...authoredDesign, sounds } : authoredDesign,
  };
}

/** The confirmed draft first, then every other draft the user borrowed a pillar from */
export function listDesignSources(session: ConceptDraftSession, main: ConceptDraft | undefined) {
  const borrowed = session.drafts
    .map((draft) => ({
      draft,
      pillars: CORE_TOKEN_PILLARS.filter((p) => session.pillarSelection[p.id] === draft.id).map((p) => p.id),
    }))
    .filter(({ draft, pillars }) => draft.id !== main?.id && pillars.length > 0);
  return [...(main ? [{ draft: main, pillars: [] }] : []), ...borrowed].map(({ draft, pillars }) => ({
    title: draft.title,
    rationale: draft.rationale,
    previewHtml: draft.previewHtml,
    previewCss: draft.previewCss,
    fontImports: draft.fontImports,
    pillars,
  }));
}
