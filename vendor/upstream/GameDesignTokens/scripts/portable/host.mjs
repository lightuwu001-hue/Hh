import {DEFAULT_REGISTRY, checkAuthoredDesign} from '@gdt/core';
import {buildAuthoredPartsDocument, buildDesignSystemCssVarsMap, findPlayedSounds, findUnknownPartVariables} from '@gdt/renderer-web';

export {findRawValues} from '@gdt/core';
export {readScreens, saveScreen, refreshScreens, screensSignature} from '@gdt/workspace';

/** What the author of a design sees of it: the parts page, the token variables, the sounds the parts play, and what would not take effect. */
export function previewAuthoredDesign(project) {
  const {ds,problems}=checkAuthoredDesign(DEFAULT_REGISTRY,project);
  if (!ds) return {problems};
  const {parts}=project.authoredDesign;
  return {
    documentHtml:buildAuthoredPartsDocument(ds,parts),
    tokensCss:':root {\n'+Object.entries(buildDesignSystemCssVarsMap(ds)).map(([k,v])=>'  '+k+': '+v+';\n').join('')+'}\n',
    tokens:Object.fromEntries(Object.values(ds.tokens).filter(t=>t.type!=='component.style')
      .map(t=>[t.path,{$type:t.type,$value:t.rawValue,$description:t.description}])),
    playedSounds:findPlayedSounds(parts.js??''),
    problems:[...problems,...findUnknownPartVariables(ds,parts).map(name=>name+' is used by the parts but no token provides it.')]
  };
}
