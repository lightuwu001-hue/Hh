/**
 * @gdt/schema — Authored Design
 * Tokens and parts an AI model made from the confirmed concept draft. The parts are ordinary CSS, so nothing
 * the draft shows has to be squeezed into a fixed list of slots; values meant to change together are tokens.
 */

export interface AuthoredParts {
  /** Markup of the parts board: every part, in each state it has */
  html: string;
  css: string;
  /** Plain script that makes the parts on the board operable */
  js?: string;
  fontImports?: string[];
}

export interface AuthoredSound {
  /** What the script of the parts plays it by */
  name: string;
  /** One line that tells the user what it is */
  description: string;
  /** The WAV in the asset library */
  assetId: string;
}

export interface AuthoredSounds {
  /** What the UI is made of and sounds like, in words, so that a later run stays with it. Missing in older projects */
  identity?: string;
  /** Plain script that made the samples of all items, so that a later run can revise them */
  script: string;
  items: AuthoredSound[];
}

export interface AuthoredDesign {
  /** Concept draft this was made from */
  draftId?: string;
  /** Token path -> value, or a whole token node for a new path. Lies under `tokenOverrides`, which are the user's own edits */
  tokens: Record<string, unknown>;
  parts: AuthoredParts;
  /** Made in a step of its own after the parts; missing until then */
  sounds?: AuthoredSounds;
}
